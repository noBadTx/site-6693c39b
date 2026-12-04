import {Head,Section,FAQ,type Props} from "./Parts";
export default function Privacy({content:page}:Props){return <main id="main" className="folio privacy"><Head page={page}/><nav aria-label="On this page">{page.sections.map(s=><a key={s.id} href={"#"+s.id}>{s.title}</a>)}</nav>{page.sections.map(s=><Section key={s.id} s={s}/>)}<FAQ page={page}/></main>}
