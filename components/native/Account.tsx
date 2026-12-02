import {Head,Section,FAQ,type Props} from "./Parts";
export default function Account({content:page}:Props){return <main id="main" className="folio account"><Head page={page}/><aside><strong>Free access · No account required</strong><p>Paid plans are coming soon.</p><a href="/">Transcribe a recording →</a></aside>{page.sections.map(s=><Section key={s.id} s={s}/>)}<FAQ page={page}/></main>}
