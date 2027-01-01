import Link from 'next/link';
import { Construction } from 'lucide-react';

/**
 * Honest placeholder for Phase 2/3 modules. No fake data, no dead controls —
 * it states what is coming and links to what already works today.
 */
export function ComingSoon({ title, phase, description, links = [] }: {
  title: string;
  phase: 2 | 3;
  description: string;
  links?: Array<{ href: string; label: string }>;
}) {
  return <div className="space-y-5">
    <div>
      <p className="text-sm font-medium text-[#1B4E2C]">Coming in Phase {phase}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{title}</h1>
    </div>
    <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <Construction className="mx-auto text-[#41B349]" size={30} aria-hidden="true" />
      <p className="mt-4 font-semibold text-slate-900">{title} is planned for Phase {phase}</p>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">{description}</p>
      <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">Not built yet — nothing here is live data</p>
      {links.length > 0 && <div className="mt-6 flex flex-wrap justify-center gap-2">
        {links.map((link) => <Link key={link.href} href={link.href} className="focus-ring inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-[#1B4E2C] hover:bg-emerald-50">{link.label}</Link>)}
      </div>}
    </section>
  </div>;
}
