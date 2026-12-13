import ContactForm from "./ContactForm";
import {SupportEmail,Head,Section,FAQ,type Props} from "./Parts";
export default function Contact({content:page}:Props){return <main id="main" className="folio contact"><Head page={page}/><p>Email <SupportEmail/> or use the form below.</p><ContactForm/><article>{page.sections.map(s=><Section key={s.id} s={s}/>)}</article><FAQ page={page}/></main>}
