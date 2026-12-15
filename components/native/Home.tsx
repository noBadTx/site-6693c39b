import Desk from "./Desk";
import {Head,Intro,Section,FAQ,type Props} from "./Parts";
import {uiStringsFor} from "../../lib/ui-strings";
const ui=uiStringsFor('en');
export default function Home({content:page}:Props){return <main id="main" className="folio home"><Head page={page} home/><Desk/><section aria-labelledby="about-tool"><h2 id="about-tool">{ui.aboutTool}</h2><Intro page={page}/></section>{page.sections.map(s=><Section key={s.id} s={s}/>)}<FAQ page={page}/></main>}
