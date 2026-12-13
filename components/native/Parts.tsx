import {siteConfig} from '@/lib/site-config';
export function SupportEmail(){return <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>}
import type {PageContent,PageSection} from '@/lib/content';
export type Props={content:PageContent};
function inline(text?:string){return text?.split(/(\[[^\]]+\]\([^)]+\))/g).map((part,n)=>{const m=/^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);return m?<a key={n} href={m[2]}>{m[1]}</a>:part})}
export function Head({page,home=false}:{page:PageContent;home?:boolean}){const links=<><a href="/pricing/">Pricing</a><a href="/contact/">Support</a></>;return <header><a className="skip" href="#work">Skip to content</a><nav aria-label="Main">{home?<span aria-current="page">Audio to Text</span>:<a href="/">Audio to Text</a>}{home?<details className="nav-options"><summary>More options</summary><div>{links}</div></details>:links}</nav><h1 id="work">{page.h1}</h1>{!home&&<Intro page={page}/>}</header>}
export function Intro({page}:{page:PageContent}){return <p>{inline(page.heroText)}</p>}
export function Section({s,guide=false}:{s:PageSection;guide?:boolean}){
 const rows=guide ? s.items ?? s.steps : undefined;
 return <section id={s.id}><h2>{s.title}</h2><p>{inline(s.body)}</p>{rows?.length ? (
  <div className="ss-scroll">
   <table aria-label={s.title}><tbody>
    {rows.map((row,n)=><tr key={row.title}>
     <th scope="row"><h3>{s.steps && `${n+1}. `}{row.title}</h3></th>
     <td>{inline(row.body)}</td>
    </tr>)}
   </tbody></table>
  </div>
 ) : <>{s.items?.map(i=><article key={i.title}><h3>{i.title}</h3><p>{inline(i.body)}</p></article>)}{s.steps?.map((i,n)=><article key={i.title}><h3>{n+1}. {i.title}</h3><p>{inline(i.body)}</p></article>)}</>}{s.table&&<div style={{overflowX:'auto'}}><table><caption>{s.table.caption}</caption><thead><tr>{s.table.columns.map(c=><th key={c}>{inline(c)}</th>)}</tr></thead><tbody>{s.table.rows.map(r=><tr key={r.cells[0]}>{r.cells.map((c,n)=><td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>}</section>}
export function FAQ({page}:{page:PageContent}){return <>{page.faq?.map(f=><details key={f.question}><summary>{f.question}</summary><p>{inline(f.answer)}</p></details>)}<footer><a href="/contact/">Contact</a><SupportEmail/><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/refund/">Refunds</a><a href="https://shipsite.ai">Made with ShipSite.ai</a></footer></>}
