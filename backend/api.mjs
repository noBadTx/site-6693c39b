const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
export async function api(req,env,url){
 const p=url.pathname,m=req.method;
 if(m==='POST' && req.headers.get('Origin') && req.headers.get('Origin')!==url.origin)return fail('invalid_origin',403);
 if(p==='/api/auth/config'&&m==='GET')return json({google_connected:false});
 if(p==='/api/auth/me'&&m==='GET')return json({user:null});
 if(p==='/api/auth/logout'&&m==='POST')return json({ok:true});
 if(p.startsWith('/api/auth/google/'))return fail('google_not_connected',503);
 if(p.startsWith('/api/pay/'))return fail('payments_not_connected',503);
 if(p==='/api/usage'&&m==='GET')return json({plan:'free',remaining_seconds:null,resets_at:null,file_limit_seconds:1800,batch_limit:1,quota_source:'device'});
 if(['/api/usage','/api/usage/reserve','/api/usage/settle'].includes(p))return fail('unauthenticated',401);
 if(p!=='/api/_site/contact')return fail('not_found',404);
 if(m!=='POST')return fail('method_not_allowed',405);
 if(req.headers.get('Origin')!==url.origin)return fail('invalid_origin',403);
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return fail('unsupported_media_type',415);
 const key=req.headers.get('Idempotency-Key');if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key||''))return fail('invalid_message',400);
 const raw=await req.arrayBuffer();if(raw.byteLength>20480)return fail('body_too_large',413);
 let b;try{b=JSON.parse(new TextDecoder().decode(raw))}catch{return fail('invalid_message',400)}
 if(!b||Object.keys(b).length!==2||typeof b.email!=='string'||typeof b.message!=='string')return fail('invalid_message',400);
 const email=b.email.trim(),message=b.message.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!message||message.length>4000)return fail('invalid_message',400);
 const source=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(req.headers.get('CF-Connecting-IP')||'local')))).join('-'),now=Math.floor(Date.now()/1000);
 await env.DB.prepare('INSERT OR IGNORE INTO contact_messages SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM contact_messages WHERE source_hash=? AND created_at>?)<3 AND (SELECT count(*) FROM contact_messages WHERE source_hash=? AND created_at>?)<10').bind(key,email,message,source,now,source,now-600,source,now-86400).run();
 const row=await env.DB.prepare('SELECT email,message FROM contact_messages WHERE id=?').bind(key).first();return !row?fail('rate_limited',429):row.email===email&&row.message===message?json({ok:true}):fail('idempotency_conflict',409);
}
