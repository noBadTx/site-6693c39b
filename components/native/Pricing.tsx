'use client';
import {useState} from 'react';
import {reportSiteEvent} from '@/lib/site-events';
import {plans,type Period,type Tier} from '@/lib/allowances';
import {Head,Section,FAQ,type Props} from './Parts';

const workloads:Record<Tier,{fit:string; features:string[]}> = {
  free:{fit:'Occasional recordings',features:['Replay a passage and correct the words','Download the edited transcript as TXT']},
  interview:{fit:'Recommended for weekly interviews',features:['Keep a long conversation in one file','Queue several interviews in one batch']},
  studio:{fit:'For a season of interviews',features:['Work through a larger recording backlog','Download edited transcripts together']}
};

function PlanCard({tier,period}:{tier:Tier;period:Period}) {
  const plan=plans[tier], annual=period==='annual', paid=tier!=='free';
  return <article className={'plan-card tier-'+tier}>
    <div className="tier-heading"><h3>{plan.name}</h3><span>{paid?'Coming soon':'Available now'}</span></div>
    <p className="tier-fit">{workloads[tier].fit}</p>
    <div className="tier-terms">{paid && annual ? <>
      <strong>${(plan.annual/12).toFixed(2)}</strong> / month equivalent
      <p><b>${plan.annual} / year</b> billed annually. Save {Math.round(100*(1-plan.annual/(plan.monthly*12)))}% over regular monthly billing.</p>
    </> : tier==='interview' ? <p><strong>${plans.interview.intro_monthly}</strong> for the first month on your first purchase, then ${plan.monthly}/month. Returning subscribers pay ${plan.monthly}/month.</p> : <><strong>${plan.monthly}</strong>{paid?' / month':''}</>}</div>
    <ul>{workloads[tier].features.map(item=><li key={item}>{item}</li>)}</ul>
    {paid?<details onToggle={e=>{if(e.currentTarget.open)reportSiteEvent('offer_view',{plan:tier,period})}}><summary>About {plan.name}</summary><p>Coming soon. You can transcribe for free on this device without an account.</p></details>:<a href="/">Try Free</a>}
  </article>;
}

export default function Pricing({content:page}:Props){
  const [period,setPeriod]=useState<Period>('monthly');
  return <main id="main" className="folio pricing"><Head page={page}/>
    {page.sections.map(s=>s.id!=='plans'?<Section key={s.id} s={s}/>:<section id={s.id} key={s.id}>
      <div className="plan-picker"><h2>{s.title}</h2><div role="group" aria-label="Billing period" className="period-switch">{(['monthly','annual'] as const).map(p=><button key={p} type="button" aria-pressed={period===p} onClick={()=>setPeriod(p)}>{p==='monthly'?'Monthly':'Annual'}</button>)}</div></div>
      <div className="plan-cards">{(['free','interview','studio'] as const).map(tier=><PlanCard key={tier} tier={tier} period={period}/>)}</div>
    </section>)}
    <h2>Billing questions</h2><FAQ page={page}/>
  </main>;
}
