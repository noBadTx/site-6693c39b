import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {createPinnedAssetsFetch} from './media-runtime/pinned-assets-fetch.mjs';

const raw=Buffer.from('verified model bytes, including real line endings\n');
const packed=gzipSync(raw), hash=b=>createHash('sha256').update(b).digest('hex');
const path='/__shipsite/media/models/config.json';
const entry={path,bytes:raw.length,sha256:hash(raw),compressed:{path:path+'.gz',bytes:packed.length,sha256:hash(packed)}};
const response=()=>new Response(packed);
const options={origin:'https://preview.example',retryDelayMs:0,idleTimeoutMs:1000};
let calls=0;
let fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{if(++calls===1)throw new TypeError('connection closed');return response();}});
assert.equal(await (await fetch(path)).text(),raw.toString());assert.equal(calls,2);

calls=0;const offsets=[];
fetch=createPinnedAssetsFetch([entry],{...options,onAssetRead:(_n,_path,offset)=>offsets.push(offset),fetchImpl:async()=>{
  calls++;if(calls>1)return response();
  return new Response(new ReadableStream({start(controller){controller.enqueue(packed.subarray(0,6));setTimeout(()=>controller.error(new TypeError('body connection closed')),5);}}));
}});
assert.equal(await (await fetch(path)).text(),raw.toString());assert.equal(calls,2);
assert.ok(offsets.includes(6));assert.equal(Math.max(...offsets),packed.length);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{calls++;return calls===1?new Response(null,{status:503}):response();}});
assert.equal(await (await fetch(path)).text(),raw.toString());assert.equal(calls,2);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{calls++;return new Response(null,{status:404});}});
await assert.rejects(fetch(path),/unavailable/);assert.equal(calls,1);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{calls++;throw new TypeError('network unavailable');}});
await assert.rejects(fetch(path),/network unavailable/);assert.equal(calls,3);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{calls++;return new Response(Buffer.alloc(packed.length));}});
await assert.rejects(fetch(path),/integrity mismatch/);assert.equal(calls,1);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async()=>{calls++;return new Response(Buffer.alloc(packed.length+1));}});
await assert.rejects(fetch(path),/oversized/);assert.equal(calls,1);

calls=0;
fetch=createPinnedAssetsFetch([{...entry,sha256:'0'.repeat(64)}],{...options,fetchImpl:async()=>{calls++;return response();}});
await assert.rejects(fetch(path),/integrity mismatch/);assert.equal(calls,1);

calls=0;
fetch=createPinnedAssetsFetch([entry],{...options,idleTimeoutMs:15,fetchImpl:async(_url,{signal})=>{
  calls++;if(calls>1)return response();
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
}});
assert.equal(await (await fetch(path)).text(),raw.toString());assert.equal(calls,2);

calls=0;const controller=new AbortController();
fetch=createPinnedAssetsFetch([entry],{...options,fetchImpl:async(_url,{signal})=>{
  calls++;return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
}});
const pending=fetch(path,{signal:controller.signal});controller.abort(new DOMException('Stopped','AbortError'));
await assert.rejects(pending,{name:'AbortError'});assert.equal(calls,1);
console.log('Media download retry checks passed: transient recovery, finite attempts, permanent failures, integrity, idle timeout and cancellation.');
