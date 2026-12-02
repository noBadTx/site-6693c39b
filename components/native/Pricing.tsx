import {Head,Section,FAQ,type Props} from "./Parts";
export default function Pricing({content:page}:Props){return <main id="main" className="folio pricing"><Head page={page}/>{page.sections.map(s=><Section key={s.id} s={s}/>)}{page.ctas.filter(c=>c.href==="/").map(c=><a key={c.label} href="/">{c.label}</a>)}<FAQ page={page}/></main>}
