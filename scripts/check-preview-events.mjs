// Exercise the real Worker route and additive migration using isolated SQLite.
// This proves the repository contract, not a remote Cloudflare binding.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker.mjs';

const database=new DatabaseSync(':memory:');
const migration=readFileSync('migrations/0004_shipsite_events.sql','utf8');
database.exec('CREATE TABLE existing_data(value TEXT); INSERT INTO existing_data VALUES (\'keep\')');
database.exec(migration);
database.exec(migration);
assert.equal(database.prepare('SELECT value FROM existing_data').get().value,'keep');
const DB={
  prepare(sql){return {bind(...params){return {sql,params}}}},
  async batch(statements){
    database.exec('BEGIN');
    try {
      const results=statements.map(({sql,params})=>({meta:{changes:Number(database.prepare(sql).run(...params).changes)}}));
      database.exec('COMMIT');return results;
    }catch(error){database.exec('ROLLBACK');throw error}
  },
};
const url='http://localhost/api/_site/events';
function request(name,props={},source='valid'){
  return new Request(url,{method:'POST',headers:{'content-type':'application/json','x-shipsite-qa-visit':source},body:JSON.stringify({name,path:'/',props})});
}
try {
  const env={DB,SHIPSITE_ENVIRONMENT:'preview'};
  for(const name of ['page_view','task_start','task_complete','edit','export']){
    const response=await worker.fetch(request(name,{tool:'transcribe',format:'srt',privateText:'must not store'}),env);
    assert.equal(response.status,200,name);assert.equal((await response.json()).ok,true);
  }
  assert.equal(database.prepare('SELECT count(*) AS n FROM shipsite_events').get().n,5);
  assert.ok(database.prepare('SELECT props FROM shipsite_events').all().every(row=>!row.props.includes('privateText')));
  assert.equal(JSON.parse(database.prepare("SELECT props FROM shipsite_events WHERE name='export'").get().props).format,'srt');
  assert.equal((await worker.fetch(request('task_complete'),{SHIPSITE_ENVIRONMENT:'preview'})).status,503,'Missing DB must stay visible');
  assert.equal((await worker.fetch(request('not_an_event'),env)).status,400);
  assert.equal((await worker.fetch(new Request(url,{method:'GET'}),env)).status,405);
  for(let i=0;i<120;i++)assert.equal((await worker.fetch(request('page_view',{},'rate-limit'),env)).status,200);
  assert.equal((await worker.fetch(request('page_view',{},'rate-limit'),env)).status,429);
  assert.equal(database.prepare("SELECT count(*) AS n FROM shipsite_events").get().n,125);
  console.log('PASS: additive/idempotent migration, real Worker events route, payload filtering, missing binding, validation and rate limit (local SQLite; remote DB unverified).');
}finally{database.close()}
