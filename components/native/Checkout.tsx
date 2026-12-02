import {Head,Section,FAQ,type Props} from "./Parts";
export default function Checkout({content:page}:Props){return <main id="main" className="folio checkout"><Head page={page}/><aside><a href="/">Transcribe a recording →</a></aside><article>{page.sections.map(s=><Section key={s.id} s={s}/>)}</article><FAQ page={page}/></main>}
