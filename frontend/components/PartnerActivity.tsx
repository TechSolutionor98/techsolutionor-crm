'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { partnerFetch, partnerQuery } from '@/lib/partner-api';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Event = { id: string; action: string; target: string; details?: Record<string, unknown>; createdAt: string | null };
type Payload = { items: Event[]; page: number; pages: number; total: number };
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function PartnerActivity() {
  const [items, setItems] = useState<Event[]>([]); const [query, setQuery] = useState(''); const { toast, showToast, clearToast } = useToast(); const [page, setPage] = useState(1); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await partnerFetch<Payload>(`/activity${partnerQuery({ page, limit: 30, q: query })}`); setItems(data.items); setPages(data.pages); setTotal(data.total); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Activity could not be loaded.'); }
    finally { setLoading(false); }
  }, [page, query]);
  useEffect(() => { const timer = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(timer); }, [load, query]);
  const columns: Column<Event>[] = [
    { key: 'action', label: 'Action', render: (item) => <span className="font-semibold capitalize text-slate-900">{item.action.replaceAll('_', ' ')}</span> },
    { key: 'target', label: 'Target', render: (item) => <span className="font-mono text-xs text-slate-600">{item.target}</span> },
    { key: 'created', label: 'Timestamp', render: (item) => <time className="whitespace-nowrap text-slate-600">{item.createdAt ? date.format(new Date(item.createdAt)) : '—'}</time> },
  ];
  return <div className="space-y-5"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div><p className="text-sm font-medium text-[#1B4E2C]">Account</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Activity</h1><p className="mt-1 text-sm text-slate-600">Your audited partnership actions.</p></div><AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(value) => { setPage(1); setQuery(value); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No activity recorded" emptyDescription="Your actions will appear here." onRetry={() => void load()} rowKey={(item) => item.id} /></div>;
}
