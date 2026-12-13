import Desk from "./Desk";
import {Head,Intro,Section,FAQ,type Props} from "./Parts";
export default function Home({content:page}:Props){return <main id="main" className="folio home"><Head page={page} home/><Desk/><Intro page={page}/>{page.sections.map(s=><Section guide key={s.id} s={s}/>)}<FAQ page={page}/></main>}
