import market from "../../lib/market.json";
import ContactForm from "./ContactForm";
import {Head,Section,FAQ,type Props} from "./Parts";
export default function Contact({content:page}:Props){return <main id="main" className="folio contact"><Head page={page}/><ContactForm/><article>{page.sections.map(s=><Section key={s.id} s={s}/>)}</article><FAQ page={page}/><aside className="domain-note"><strong>Selected site domain</strong><p>{market.selectedDomain} · not yet connected.</p></aside></main>}
