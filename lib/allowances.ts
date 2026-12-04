import plans from '../backend/plans.json';
export {plans};
export type Tier=keyof typeof plans;
export type Period='monthly'|'annual';
export type AccountState={plan:Tier;authenticated:boolean;remaining_seconds:number;resets_at:string;ends_at:string|null;renewal:string;period:Period|null;manage_available:boolean;first_purchase_eligible:boolean;file_limit_seconds:number;batch_limit:number};
export const readAccount=async ():Promise<AccountState>=>{const r=await fetch('/api/pay/plan',{cache:'no-store'});if(!r.ok)throw Error('Account details unavailable.');const a=await r.json();if(!Object.hasOwn(plans,a.plan))throw Error('Account details unavailable.');if(a.plan==='free')a.remaining_seconds=Math.max(0,a.remaining_seconds-deviceUsage());return a};
const key=()=>`transcribed:${new Date().toISOString().slice(0,7)}`;
export function deviceUsage(){const n=Number(localStorage.getItem(key()));return Number.isFinite(n)&&n>0?n:0}
export function chargeDevice(seconds:number){localStorage.setItem(key(),String(deviceUsage()+seconds))}
export async function post<T>(path:string,body:unknown):Promise<T>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(String(data.error||'Request unavailable').replaceAll('_',' '));return data}
