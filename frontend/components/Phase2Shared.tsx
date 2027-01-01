'use client';

import Link from 'next/link';
import { Lock, Search } from 'lucide-react';

export const inputCls = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
export const filterCls = 'focus-ring min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm';
export const primaryBtn = 'focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-4 text-sm font-semibold text-white hover:bg-[#143a21] disabled:opacity-60';
export const ghostBtn = 'focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60';
export const smallBtn = 'focus-ring rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-60';

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm font-medium">{label}{children}</label>;
}

export function PageHead({ eyebrow, title, sub, action }: { eyebrow: string; title: string; sub: string; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-3">
    <div>
      <p className="text-sm font-medium text-[#1B4E2C]">{eyebrow}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{sub}</p>
    </div>
    {action}
  </div>;
}

export function StatCards({ cards }: { cards: Array<{ label: string; value: React.ReactNode; sub?: string }> }) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {cards.map((card) => <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-600">{card.label}</p>
      <p className="mt-2 break-words text-2xl font-bold tabular-nums text-slate-950">{card.value}</p>
      {card.sub && <p className="mt-1 text-xs text-slate-500">{card.sub}</p>}
    </div>)}
  </div>;
}

export function LoadingCards() {
  return <div className="space-y-4" aria-busy="true">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />)}</div>
    <div className="h-56 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />
  </div>;
}

export function ErrorState({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return <section className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert">
    <h2 className="font-semibold text-rose-950">{title}</h2>
    <p className="mt-1 text-sm text-rose-800">{message}</p>
    <button type="button" onClick={onRetry} className="focus-ring mt-4 rounded-lg bg-[#1B4E2C] px-3 py-2 text-sm font-semibold text-white">Try again</button>
  </section>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <p className="font-semibold text-slate-900">{title}</p>
    <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{description}</p>
    {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
  </div>;
}

/** Honest restricted note for agent-only modules opened from the sub-agent portal. */
export function RestrictedNote({ title, base }: { title: string; base: string }) {
  return <div className="space-y-5">
    <PageHead eyebrow="Team" title={title} sub="This module is managed by your agent." />
    <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <Lock className="mx-auto text-[#41B349]" size={28} aria-hidden="true" />
      <p className="mt-4 font-semibold text-slate-900">{title} is not available on sub-agent accounts</p>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-600">Your agent manages this area. Your own leads, clients, tasks, and revenue are available from your portal.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href={`${base}/leads`} className={ghostBtn}>Open Leads</Link>
        <Link href={`${base}/revenue`} className={ghostBtn}>Open Revenue</Link>
      </div>
    </section>
  </div>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="relative block min-w-0 flex-1 sm:max-w-sm">
    <span className="sr-only">{placeholder}</span>
    <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
    <input value={value} onChange={(e) => onChange(e.target.value)} type="search" autoComplete="off" placeholder={placeholder} className="focus-ring min-h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm placeholder:text-slate-400" />
  </label>;
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: Array<{ id: T; label: string }>; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={label}>
    {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={value === tab.id} onClick={() => onChange(tab.id)}
      className={`focus-ring min-h-9 rounded-lg px-3 text-sm font-semibold ${value === tab.id ? 'bg-[#1B4E2C] text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{tab.label}</button>)}
  </div>;
}

/** Scrollable table shell (existing pattern: horizontal scroll on small screens, never squeezed). */
export function DataTable({ head, children, minWidth = 'min-w-[720px]' }: { head: string[]; children: React.ReactNode; minWidth?: string }) {
  return <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <div className="overflow-x-auto">
      <table className={`w-full ${minWidth} border-collapse text-left`}>
        <thead><tr className="border-b border-slate-200 bg-slate-50">{head.map((h) => <th key={h} scope="col" className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  </section>;
}

export const tdCls = 'px-4 py-3 align-middle text-sm';
