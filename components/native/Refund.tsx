import {Head,Section,FAQ,type Props} from "./Parts";
export default function Refund({content:page}:Props){return <main id="main" className="folio refund"><Head page={page}/><nav aria-label="On this page">{page.sections.map(s=><a key={s.id} href={"#"+s.id}>{s.title}</a>)}</nav><article>{page.sections.map(s=><Section key={s.id} s={s}/>)}</article><FAQ page={page}/></main>}
