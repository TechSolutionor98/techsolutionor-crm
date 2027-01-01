'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { COUNTRIES, SERVICE_INTERESTS } from '@/lib/crm-phase1';

const inputCls = 'focus-ring mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

async function postPublic(path: string, payload: Record<string, unknown>): Promise<void> {
  const response = await fetch(`/api/public${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => null)) as
    | { ok: true; data: unknown }
    | { ok: false; error: { code: string; message: string } }
    | null;
  if (!response.ok || (body && !body.ok)) {
    throw new Error(body && !body.ok ? body.error.message : 'Your submission could not be sent. Please try again.');
  }
}

export function PublicReferralForm({ code, kind }: { code: string; kind: 'client' | 'sub-agent' }) {
  const isClient = kind === 'client';
  const [form, setForm] = useState({
    firstName: '', lastName: '', name: '', businessName: '', email: '', phone: '',
    website: '', country: '', estimatedBudget: '', notes: '',
  });
  const [services, setServices] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!form.firstName.trim() || !form.lastName.trim()) { setError('Please enter your first and last name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { setError('Please enter a valid email address.'); return; }
    if (form.estimatedBudget.trim() !== '' && Number.isNaN(Number(form.estimatedBudget))) { setError('Estimated budget must be a number.'); return; }
    setBusy(true);
    try {
      if (isClient) {
        await postPublic(`/referral/${encodeURIComponent(code)}/lead`, {
          firstName: form.firstName.trim(), lastName: form.lastName.trim(),
          businessName: form.businessName.trim(), email: form.email.trim(), phone: form.phone.trim(),
          website: form.website.trim(), country: form.country, serviceInterest: services,
          estimatedBudget: form.estimatedBudget.trim() === '' ? undefined : Number(form.estimatedBudget),
          notes: form.notes,
        });
      } else {
        await postPublic(`/referral/${encodeURIComponent(code)}/sub-agent`, {
          firstName: form.firstName.trim(), lastName: form.lastName.trim(),
          email: form.email.trim(), phone: form.phone.trim(),
          businessName: form.businessName.trim(), notes: form.notes,
        });
      }
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your submission could not be sent. Please try again.');
    } finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-[#f5f7f5] px-4 py-10 sm:py-14">
    <div className="mx-auto w-full max-w-2xl">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1B4E2C] text-base font-bold text-white">TS</span>
        <div>
          <p className="font-semibold text-slate-950">Tech Solutionor</p>
          <p className="text-xs text-slate-500">{isClient ? 'Tell us about your project' : 'Join as a sub-agent'}</p>
        </div>
      </div>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {done ? <div className="py-8 text-center" role="status">
          <CheckCircle2 className="mx-auto text-[#41B349]" size={44} aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold text-slate-950">{isClient ? 'Thank you — we have your enquiry' : 'Application received'}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
            {isClient
              ? 'Your details have been passed to the agent who shared this link. They will be in touch about your project shortly.'
              : 'Your details have been passed to the agent who shared this link. They will contact you about joining their team.'}
          </p>
        </div> : <>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
            {isClient ? 'Start your project with Tech Solutionor' : 'Sell with Tech Solutionor'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {isClient
              ? 'Websites, mobile apps, UI/UX design, digital marketing, SEO, and branding — tell us what you need and we will come back with next steps.'
              : 'Join an agent’s team as a sub-agent and earn from the software projects you bring in. Leave your details and the agent will contact you.'}
          </p>
          {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900">{error}</p>}
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate={false}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">First Name *<input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoComplete="given-name" className={inputCls} /></label>
              <label className="block text-sm font-medium">Last Name *<input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoComplete="family-name" className={inputCls} /></label>
              <label className="block text-sm font-medium">Business Name<input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} autoComplete="organization" className={inputCls} /></label>
              <label className="block text-sm font-medium">Email *<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" className={inputCls} /></label>
              <label className="block text-sm font-medium">Phone<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" className={inputCls} /></label>
              {isClient && <>
                <label className="block text-sm font-medium">Website<input type="text" inputMode="url" placeholder="https://…" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className={inputCls} /></label>
                <label className="block text-sm font-medium">Country<select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inputCls}><option value="">Select country</option>{COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                <label className="block text-sm font-medium">Estimated Budget<input type="number" min="0" step="any" value={form.estimatedBudget} onChange={(e) => setForm({ ...form, estimatedBudget: e.target.value })} className={inputCls} /></label>
              </>}
            </div>
            {isClient && <fieldset>
              <legend className="text-sm font-medium">What do you need?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {SERVICE_INTERESTS.map((service) => {
                  const checked = services.includes(service);
                  return <label key={service} className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${checked ? 'border-[#1B4E2C] bg-emerald-50 font-semibold text-[#1B4E2C]' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                    <input type="checkbox" checked={checked} onChange={(e) => setServices(e.target.checked ? [...services, service] : services.filter((item) => item !== service))} className="h-4 w-4 accent-[#1B4E2C]" />
                    {service}
                  </label>;
                })}
              </div>
            </fieldset>}
            <label className="block text-sm font-medium">{isClient ? 'Tell us about your project' : 'Anything we should know?'}
              <textarea rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
            </label>
            <button disabled={busy} className="focus-ring min-h-11 w-full rounded-lg bg-[#1B4E2C] px-4 font-semibold text-white disabled:opacity-60">
              {busy ? 'Sending…' : isClient ? 'Send my enquiry' : 'Apply to join'}
            </button>
            <p className="text-center text-xs text-slate-400">Referral code: <span className="font-mono">{code}</span></p>
          </form>
        </>}
      </section>
      <p className="mt-4 text-center text-xs text-slate-400">Tech Solutionor — software house for web, mobile, design, and marketing.</p>
    </div>
  </main>;
}
