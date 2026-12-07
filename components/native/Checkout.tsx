'use client';
import {useState,useEffect} from 'react';
import {plans,type Period} from '@/lib/allowances';
import {Head,Section,FAQ,type Props} from './Parts';
type Selection={plan:'interview'|'studio';period:Period};
export default function Checkout({content:page}:Props){const [order,setOrder]=useState<Selection|null>();
 useEffect(()=>{const q=new URLSearchParams(location.search),plan=q.get('plan'),period=q.get('period');if(q.size===2&&(plan==='interview'||plan==='studio')&&(period==='annual'||period==='monthly')){setOrder({plan,period})}else setOrder(null)},[]);
 const renewal=order?plans[order.plan][order.period]:0;
 return <main id="main" className="folio checkout"><Head page={page}/><aside><a href="/">Transcribe a recording →</a></aside><article>{page.sections.map(s=>s.id!=='total'?<Section key={s.id} s={s}/>:<section id={s.id} key={s.id}><h2>{s.title}</h2>{order?<><h3>{plans[order.plan].name} · {order.period==='annual'?'Annual':'Monthly'}</h3>{order.plan==='interview'&&order.period==='monthly'?<p><strong>${plans.interview.intro_monthly} for the first month on your first purchase</strong>, then ${renewal}/month. Returning subscribers pay ${renewal}/month. Prices before tax.</p>:<p><strong>${renewal} today</strong> before tax. Renewal: ${renewal}/{order.period==='annual'?'year':'month'} before tax.</p>}<p>Tax pending until calculated for your billing location. This is a price review only; no payment will be taken.</p></>:<p>{order===null?'Choose a plan and billing period to see the first charge and renewal.':'Reading your selection…'}</p>}<a href="/pricing/">Compare plans and billing periods</a></section>)}</article><FAQ page={page}/></main>
}
