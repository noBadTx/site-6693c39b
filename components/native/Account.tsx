'use client';
import {useState,useEffect} from 'react';
import {readAccount,plans,post,type AccountState} from '@/lib/allowances';
import {Head,FAQ,type Props} from './Parts';
const date=(s:string)=>new Date(s).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
export default function Account({content:page}:Props){
 const [state,setState]=useState<AccountState>(),[message,setMessage]=useState(''),[loading,setLoading]=useState(true);
 async function refresh(){setLoading(true);setMessage('');try{setState(await readAccount())}catch{setState(undefined);setMessage('Account details are unavailable. Your local recordings and edits are not affected.')}finally{setLoading(false)}}
 useEffect(()=>{void refresh()},[]);
 async function manage(){try{const {url}=await post<{url:string}>('/api/pay/manage',{});location.assign(url)}catch{setMessage('Subscription management is unavailable. Contact billing support for help.')}}
 return <main id="main" className="folio account"><Head page={page}/><aside><a href="/">Transcribe a recording →</a></aside><section id="usage"><h2>Remaining recording time</h2>{state&&<><h3>{plans[state.plan].name} · {state.authenticated?'Account':'Guest on this device'}</h3><p><strong>{Math.floor(state.remaining_seconds/60).toLocaleString('en-US')} minutes remaining</strong> of {plans[state.plan].monthly_minutes.toLocaleString('en-US')} this month. Resets {date(state.resets_at)} (UTC). Unused time does not roll over.</p></>}<button type="button" onClick={refresh} disabled={loading}>{loading?'Reading allowance…':'Refresh allowance'}</button><p role="status">{message}</p><a href="/pricing/">Compare plans</a></section><section id="renewal"><h2>Manage renewal</h2>{!state?<p>Renewal status unavailable.</p>:state.plan==='free'?<p>No subscription or upcoming charge. Paid plans are coming soon.</p>:<><p>{state.period==='annual'?'Annual':'Monthly'} subscription. {state.renewal==='canceled'?'Renewal stopped. Access ends':'Renews'} {state.ends_at&&date(state.ends_at)}.</p>{state.manage_available?<button type="button" onClick={manage}>Manage or cancel subscription</button>:<p>Online subscription management is unavailable.</p>}</>}<a href="/contact/">Contact billing support</a></section><FAQ page={page}/></main>
}
