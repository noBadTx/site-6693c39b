'use client';
import { useRef, useState, type FormEvent } from 'react';

export default function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const prior = useRef({ body: '', key: '' });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = JSON.stringify({ email: fields.get('email'), message: fields.get('message') });
    if (prior.current.body !== body) prior.current = { body, key: crypto.randomUUID() };
    setBusy(true);
    setStatus('Sending…');
    try {
      const response = await fetch('/api/_site/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': prior.current.key },
        body,
      });
      if (response.status === 429) {
        setStatus('Too many messages. Please try again later.');
      } else if (response.status === 400) {
        setStatus('Check your reply email and enter a message before sending.');
      } else if (response.ok && (await response.json()).ok === true) {
        form.reset();
        prior.current = { body: '', key: '' };
        setStatus('Your message was received.');
      } else {
        setStatus('Delivery was not confirmed. Please try again.');
      }
    } catch {
      setStatus('Delivery was not confirmed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <form data-shipsite-contact="" method="post" onSubmit={submit}>
    <label>Reply email<input type="email" name="email" autoComplete="email" required maxLength={254} disabled={busy}/></label>
    <label>Message<textarea name="message" rows={5} required maxLength={4000} disabled={busy}/></label>
    <button type="submit" disabled={busy}>Send message</button>
    <p data-shipsite-status="" role="status" aria-live="polite">{status}</p>
  </form>;
}
