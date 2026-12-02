import Desk from "./Desk";
import {Head,Section,FAQ,type Props} from "./Parts";
export default function Home({content:page}:Props){return <main id="main" className="folio home"><Head page={page}/><Desk/>{page.sections.map(s=><Section key={s.id} s={s}/>)}<aside className="language-note"><strong>English speech comes first.</strong> Additional spoken languages are our next priority; the editor currently recognizes English only.</aside><FAQ page={page}/></main>}
