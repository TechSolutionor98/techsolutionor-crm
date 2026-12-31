'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AdminDataTable, type Column } from '@/components/AdminDataTable';
import { StatusPill } from '@/components/StatusPill';
import { partnerFetch, partnerQuery } from '@/lib/partner-api';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Application = { id: string; reference: string; applicantName: string; companyName: string; categoryLabel: string; statusLabel: string; submittedAt: string | null };
type Payload = { items: Application[]; page: number; pages: number; total: number };
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function PartnerApplications() {
  const params = useSearchParams();
  const [items, setItems] = useState<Application[]>([]); const [page, setPage] = useState(1); const { toast, showToast, clearToast } = useToast(); const [pages, setPages] = useState(1); const [total, setTotal] = useState(0); const [query, setQuery] = useState(''); const [status, setStatus] = useState(params.get('status') || ''); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await partnerFetch<Payload>(`/applications${partnerQuery({ page, limit: 20, q: query, status })}`);
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) { const m = cause instanceof Error ? cause.message : 'Applications could not be loaded.'; setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [page, query, status]);
  useEffect(() => { const timer = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(timer); }, [load, query]);
  const columns: Column<Application>[] = [
    { key: 'applicant', label: 'Applicant', render: (item) => <div className="min-w-0"><p className="truncate font-semibold text-slate-900">{item.applicantName}</p><p className="truncate text-xs text-slate-500">{item.companyName || 'Individual applicant'}</p></div> },
    { key: 'reference', label: 'Reference', render: (item) => <span className="font-mono text-xs text-[#1B4E2C]">{item.reference}</span> },
    { key: 'category', label: 'Category', render: (item) => <span className="text-slate-700">{item.categoryLabel}</span> },
    { key: 'status', label: 'Status', render: (item) => <StatusPill status={item.statusLabel} /> },
    { key: 'submitted', label: 'Submitted', render: (item) => <time className="whitespace-nowrap text-slate-600">{item.submittedAt ? date.format(new Date(item.submittedAt)) : '—'}</time> },
  ];
  return <div className="space-y-5"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} /><div><p className="text-sm font-medium text-[#1B4E2C]">Partnership</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Applications</h1><p className="mt-1 text-sm text-slate-600">Applications linked to your authorized partner accounts.</p></div><label className="block max-w-xs text-sm font-medium text-slate-700">Status<select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className="focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3"><option value="">All statuses</option><option value="pending_review">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label><AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={(value) => { setPage(1); setQuery(value); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No applications found" emptyDescription="Linked applications will appear here." onRetry={() => void load()} rowKey={(item) => item.id} /></div>;
}
