const pathPattern = /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/i;
const names = new Set(['page_view','task_start','task_complete','export','edit','offer_view','checkout']);
const choices = {tool:['transcribe'], format:['txt','srt','zip','clipboard'], plan:['free','interview','studio'], period:['monthly','annual']};
const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});

export async function events(req,env) {
  if(req.method !== 'POST') return json({error:'method_not_allowed'},405);
  if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type') || '')) return json({error:'unsupported_media_type'},415);
  // Bound the streamed body even when no Content-Length was supplied.
  const reader = req.body?.getReader();
  if(!reader) return json({error:'invalid_event'},400);
  let text='', size=0;
  const decoder=new TextDecoder();
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>4096){await reader.cancel();return json({error:'body_too_large'},413);}
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
  } catch {return json({error:'invalid_event'},400);}
  let event;
  try {event=JSON.parse(text);} catch {return json({error:'invalid_event'},400);}
  if(!event || !names.has(event.name) || typeof event.path!=='string' || event.path.length>200 || !pathPattern.test(event.path)) return json({error:'invalid_event'},400);
  const props={};
  for(const [key,values] of Object.entries(choices)) if(values.includes(event.props?.[key])) props[key]=event.props[key];
  if(event.name==='page_view' && event.props?.entrance===true) props.entrance=true;
  const now=new Date();
  const minute=Math.floor(now.getTime()/60000);
  const source=(env.SHIPSITE_ENVIRONMENT==='preview' && req.headers.get('x-shipsite-qa-visit')) || req.headers.get('CF-Connecting-IP') || 'unknown';
  const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  const bucket=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${minute}:${source}`))));
  const id='evt_'+hex(crypto.getRandomValues(new Uint8Array(8)));
  if(!env.DB) return json({error:'events_unavailable'},503);
  try {
    const [rate]=await env.DB.batch([
      env.DB.prepare(`INSERT INTO shipsite_event_limits(bucket,minute,hits) VALUES (?,?,1)
        ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<120`).bind(bucket,minute),
      env.DB.prepare(`INSERT INTO shipsite_events(id,name,path,props,occurred_at)
        SELECT ?,?,?,?,? WHERE changes()=1`).bind(id,event.name,event.path,JSON.stringify(props),now.toISOString()),
      env.DB.prepare('DELETE FROM shipsite_event_limits WHERE minute<?').bind(minute-1),
      env.DB.prepare('DELETE FROM shipsite_events WHERE occurred_at<?').bind(new Date(now.getTime()-90*86400000).toISOString()),
    ]);
    if(!rate.meta.changes) return json({error:'rate_limited'},429);
    return json({ok:true,id});
  } catch {return json({error:'events_unavailable'},503);}
}
