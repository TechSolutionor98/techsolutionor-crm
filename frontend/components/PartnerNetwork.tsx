'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Network, UserRound } from 'lucide-react';
import { StatusPill } from '@/components/StatusPill';
import { partnerFetch } from '@/lib/partner-api';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type NetworkSubAgent = { id: string; reference: string; name: string; email: string; status: string; createdAt?: string | null };
type NetworkItem = { id: string; reference: string | undefined; name: string; email: string; status: string; subAgents: NetworkSubAgent[] };
type Payload = { items: NetworkItem[] };

export function PartnerNetwork() {
  const [items, setItems] = useState<NetworkItem[]>([]); const [loading, setLoading] = useState(true); const { toast, showToast, clearToast } = useToast(); const [error, setError] = useState(''); const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    partnerFetch<Payload>('/network').then((data) => setItems(data.items)).catch((cause) => setError(cause instanceof Error ? cause.message : 'Network could not be loaded.')).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="h-56 animate-pulse rounded-xl bg-white ring-1 ring-slate-200" />;
  if (error) return <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>;
  return <div className="space-y-5"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div><p className="text-sm font-medium text-[#1B4E2C]">Partnership</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Network</h1><p className="mt-1 text-sm text-slate-600">Your authorized partner hierarchy.</p></div>{!items.length ? <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center"><Network className="mx-auto text-slate-400" size={25} aria-hidden="true" /><p className="mt-3 font-semibold">No network records</p><p className="mt-1 text-sm text-slate-600">Your assigned network will appear here.</p></div> : <div className="space-y-3">{items.map((agent) => <div key={agent.id} className="rounded-xl border border-slate-200 bg-white"><button type="button" onClick={() => setExpanded((current) => ({ ...current, [agent.id]: !current[agent.id] }))} className="focus-ring flex w-full items-center gap-3 p-4 text-left"><span className="text-slate-400">{expanded[agent.id] ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}</span><span className="rounded-lg bg-emerald-50 p-2 text-[#1B4E2C]"><UserRound size={17} aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{agent.name}</span><span className="block truncate text-xs text-slate-500">{agent.reference} · {agent.subAgents.length} Sub-Agent{agent.subAgents.length === 1 ? '' : 's'}</span></span><StatusPill status={agent.status} /></button>{expanded[agent.id] && <div className="border-t border-slate-100 bg-slate-50/70 px-12 py-3">{agent.subAgents.length ? <ul className="space-y-2">{agent.subAgents.map((child) => <li key={child.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2"><div className="min-w-0"><p className="truncate text-sm font-medium">{child.name}</p><p className="truncate text-xs text-slate-500">{child.reference} · {child.email}</p></div><StatusPill status={child.status} /></li>)}</ul> : <p className="text-sm text-slate-500">No Sub-Agents assigned.</p>}</div>}</div>)}</div>}</div>;
}
