'use client';

import { useCallback, useEffect, useState } from 'react';
import { StatusPill } from '@/components/StatusPill';
import { DataTable, EmptyState, ErrorState, LoadingCards, PageHead, SearchBox, StatCards, Tabs, tdCls } from '@/components/Phase2Shared';
import { crmFetch, crmQuery } from '@/lib/crm-api';
import { formatDate } from '@/lib/crm-phase1';
import { errMsg, statusLabel, type NetworkData } from '@/lib/crm-phase2';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type Tab = 'all' | 'clients' | 'sub_agents' | 'affiliates';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'clients', label: 'Clients' },
  { id: 'sub_agents', label: 'Sub-Agents' }, { id: 'affiliates', label: 'Affiliates' },
];

export function NetworkView() {
  const { toast, showToast, clearToast } = useToast();
  const [data, setData] = useState<NetworkData | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await crmFetch<NetworkData>(`/network${crmQuery({ search: query, tab })}`)); }
    catch (cause) { const m = errMsg(cause, 'Your network could not be loaded.'); setError(m); showToast(m, 'error'); }
    finally { setLoading(false); }
  }, [query, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => void load(), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  return <div className="space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <PageHead eyebrow="Clients" title="My Network" sub="Everyone connected to you — clients, sub-agents, and affiliates." />
    <div className="flex flex-wrap items-center gap-3">
      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Network type" />
      <SearchBox value={query} onChange={setQuery} placeholder="Search name or email…" />
    </div>
    {loading && !data ? <LoadingCards />
      : error && !data ? <ErrorState title="Network unavailable" message={error} onRetry={() => void load()} />
      : data && <>
        <StatCards cards={[
          { label: 'Total in Network', value: data.cards?.total ?? 0 },
          { label: 'Clients', value: data.cards?.clients ?? 0 },
          { label: 'Sub-Agents', value: data.cards?.subAgents ?? 0 },
          { label: 'Affiliates', value: data.cards?.affiliates ?? 0 },
        ]} />
        {data.items?.length
          ? <DataTable head={['Name', 'Type', 'Contact', 'Detail', 'Status', 'Joined']}>
              {data.items.map((item) => <tr key={`${item.kind}-${item.id}`} className="hover:bg-slate-50">
                <td className={`${tdCls} font-semibold text-slate-900`}>{item.name}</td>
                <td className={tdCls}>{statusLabel(item.kind)}</td>
                <td className={tdCls}>{item.email || '—'}</td>
                <td className={tdCls}>{item.detail || '—'}</td>
                <td className={tdCls}><StatusPill status={item.status} /></td>
                <td className={tdCls}>{formatDate(item.createdAt)}</td>
              </tr>)}
            </DataTable>
          : <EmptyState title={query || tab !== 'all' ? 'No matches' : 'Your network is empty'}
              description={query || tab !== 'all' ? 'Try a different search or tab.' : 'Clients, sub-agents, and affiliates connected to you will appear here.'} />}
      </>}
  </div>;
}
