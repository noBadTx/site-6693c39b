import plans from './plans.json' with {type:'json'};
import {identity} from './auth.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const err=(error,status)=>json({error},status);
const iso=seconds=>new Date(seconds*1000).toISOString();
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const usedSQL='SELECT COALESCE(SUM(CASE WHEN charged IS NOT NULL THEN charged WHEN expires>unixepoch() THEN reserved ELSE 0 END),0) AS used FROM usage_jobs WHERE subject=? AND cycle=?';
// Clamp short months independently so a January 31 anchor returns to March 31.
function cycle(anchor,now){const n=new Date(now*1000), a=new Date(anchor*1000);const at=offset=>{const d=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth()+offset+1,0,a.getUTCHours(),a.getUTCMinutes(),a.getUTCSeconds()));d.setUTCDate(Math.min(d.getUTCDate(),a.getUTCDate()));return +d/1000};const i=now<at(0)?-1:0;return [at(i),at(i+1)]}
export async function entitlementRoute(r,e,u){
 const path=u.pathname, method=r.method, now=Math.floor(Date.now()/1000);
 const user=await identity(r,e), id=user?.id;
 const sub=id?await e.DB.prepare('SELECT * FROM subscriptions WHERE subject=?').bind(id).first():null;
 const active=sub&&!sub.revoked&&sub.anchor<=now&&sub.valid_until>now;
 const plan=active?sub.plan:'free', limits=plans[plan];const [start,end]=cycle(active?sub.anchor:0,now);
 const used=active?(await e.DB.prepare(usedSQL).bind(id,start).first()).used:0;
 const manage=active&&typeof sub.management_url==='string'&&/^https:\/\//.test(sub.management_url);
 const info={plan,limits,plans,authenticated:!!id,used:{seconds:used},remaining_seconds:Math.max(0,limits.monthly_minutes*60-used),resets_at:iso(end),file_limit_seconds:limits.recording_minutes*60,batch_limit:limits.batch_limit,quota_source:active?'account':'device',first_purchase_eligible:!!id&&!sub,period:active?sub.period:null,renewal:active?(sub.cancel_at_end?'canceled':'renewing'):'none',ends_at:active?iso(sub.valid_until):null,manage_available:!!manage};
 if(method==='GET'&&['/api/pay/plan','/api/usage'].includes(path))return json(info);
 if(!id)return err('unauthenticated',401);
 if(method!=='POST')return err('method_not_allowed',405);
 if(r.headers.get('Origin')!==u.origin)return err('invalid_origin',403);
 if(path==='/api/pay/manage')return manage?json({url:sub.management_url}):err('management_unavailable',409);
 const b=await r.json().catch(()=>null);if(!b||typeof b!=='object'||Array.isArray(b))return err('invalid_request',400);
 if(path==='/api/usage/bundle'){
  if(!active||!limits.grouped_export)return err('studio_required',403);
  if(Object.keys(b).length!==1||!Array.isArray(b.jobs)||!b.jobs.length||b.jobs.length>limits.batch_limit||!b.jobs.every(uuid))return err('invalid_jobs',400);
  for(const job of new Set(b.jobs)){const owned=await e.DB.prepare('SELECT 1 FROM usage_jobs WHERE subject=? AND job_id=? AND charged>0').bind(id,job).first();if(!owned)return err('unknown_job',403)}
  return json({authorized:true,scope:'grouped_export',jobs:b.jobs,expires_at:iso(now+60)});
 }
 if(!uuid(b.job_id))return err('invalid_job',400);
 const find=()=>e.DB.prepare('SELECT * FROM usage_jobs WHERE subject=? AND job_id=?').bind(id,b.job_id).first();
 if(path==='/api/usage/settle'){
  const row=await find();if(!row||row.token!==b.authorization)return err('invalid_authorization',403);
  const n=b.processed_seconds;if(!Number.isSafeInteger(n)||n<0||n>row.reserved)return err('invalid_duration',400);
  if(row.charged===null&&row.expires<=now)return err('reservation_expired',410);
  await e.DB.prepare('UPDATE usage_jobs SET charged=? WHERE subject=? AND job_id=? AND charged IS NULL AND expires>unixepoch()').bind(n,id,b.job_id).run();
  if((await find()).charged!==n)return err('idempotency_conflict',409);
  return json({job_id:b.job_id,charged_seconds:n,released_seconds:row.reserved-n});
 }
 if(path!=='/api/usage/reserve')return err('not_found',404);
 if(!active)return err('paid_plan_required',403);
 const a=b.file_seconds;if(Object.keys(b).length!==2||!Array.isArray(a)||!a.length||!a.every(x=>Number.isSafeInteger(x)&&x>0))return err('invalid_duration',400);
 if(a.length>limits.batch_limit)return err('batch_limit',409);if(Math.max(...a)>info.file_limit_seconds)return err('file_limit',409);
 const total=a.reduce((x,y)=>x+y,0), digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a)))),x=>x.toString(16).padStart(2,'0')).join('');
 await e.DB.prepare(`INSERT OR IGNORE INTO usage_jobs(subject,job_id,cycle,digest,reserved,expires,token) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM subscriptions WHERE subject=? AND plan=? AND anchor=? AND revoked=0 AND valid_until>unixepoch()) AND (${usedSQL})+?<=?`).bind(id,b.job_id,start,digest,total,Math.min(now+86400,sub.valid_until),crypto.randomUUID(),id,plan,sub.anchor,id,start,total,limits.monthly_minutes*60).run();
 const row=await find();if(!row)return err('quota_exceeded',409);if(row.digest!==digest||row.charged!==null)return err('idempotency_conflict',409);if(row.expires<=now)return err('reservation_expired',410);
 return json({job_id:b.job_id,reserved_seconds:total,expires_at:iso(row.expires),authorization:row.token,scope:'transcribe',file_limit_seconds:info.file_limit_seconds});
}
