'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, Check, FilePlus2, Plus, X, Copy, Download, Eye, Clock, Files, CheckCircle, XCircle, Users, MessageSquare, RefreshCw, UserRound } from 'lucide-react';
import { AdminDataTable, type Column } from './AdminDataTable';
import { adminFetch, adminList } from '@/lib/admin-client';
import { StatusPill } from './StatusPill';
import { AccessibleDialog } from './AccessibleDialog';
import { ALL_CATEGORY_OPTIONS } from '@/lib/partnership-domain/categories';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type AgentReference = { name: string; company: string; contact: string };
type AgentProfile = { city: string; stateRegion: string; businessAddress: string; occupation: string; profileUrl: string; companyName: string; businessType: string; companySize: string; representativeName: string; representativeDesignation: string; website: string; yearEstablished: string; registrationNumber: string; motivation: string; professionalBackground: string; salesExperience: string; referralExperience: string; currentIndustry: string; clientNetwork: string; previousPartnerships: string; technologySalesExperience: string; portfolioUrl: string; servicesOfInterest: string; targetIndustries: string; geographicRegions: string; expectedMonthlyReferrals: string; expectedAnnualClients: string; acquisitionMethods: string; marketingChannels: string; crmTools: string; referralModel: string; additionalBusinessPlans: string; managesSalesReps: string; representativeCount: string; hasSubAgentNetwork: string; subAgentCount: string; interestedInSubAgentNetwork: string; references: AgentReference[]; clientReferences: string };
type Application = { id: string; reference: string; applicantName: string; companyName: string; applicantType: string; email: string; phone: string; category: string; categoryLabel: string; status: string; statusLabel: string; submittedAt: string | null; country: string; website: string; address: string; businessDescription: string; partnerExperience: string; expectedVolume: string; payoutInfo?: { method: string; accountName: string; bankName: string; accountReference: string; country: string }; agreementAccepted: boolean; signatureName: string; signatureDate: string; rejectionReason: string; internalNotes: string; emailVerified?: boolean; emailVerifiedAt?: string; individualProfile?: Record<string, unknown>; companyProfile?: Record<string, unknown>; categoryData?: Record<string, unknown>; agentProfile?: AgentProfile; bankDetails?: { bankName?: string; accountHolder?: string; accountReference?: string; ibanReference?: string; swiftReference?: string; bankCountry?: string; currency?: string } };
const categories = ALL_CATEGORY_OPTIONS.map((option) => { const [value, ...label] = option.split('|'); return [value, label.join('|')] as const; });
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });


type ReviewAction = 'approve' | 'reject' | 'information';
type AccountSummary = { id: string; applicationId?: string | null; applicationReference?: string; accountReference?: string; status?: string };
type Stats = { total: number; pending: number; approved: number; rejected: number; more: number };
const control = 'focus-ring min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700';
function formatDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}
function csvCell(value: unknown) {
  const text = String(value ?? '');
  // Prevent spreadsheet formula injection from user-controlled fields.
  const escaped = /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + escaped.replace(/"/g, '""') + '"';
}
function Action({ label, children, onClick, tone = 'neutral', disabled = false }: { label: string; children: ReactNode; onClick: () => void; tone?: 'neutral' | 'green' | 'red'; disabled?: boolean }) {
  const color = tone === 'green' ? 'text-[#1B4E2C] hover:bg-emerald-50' : tone === 'red' ? 'text-rose-700 hover:bg-rose-50' : 'text-slate-600 hover:bg-slate-100';
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={`focus-ring inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white transition-colors disabled:opacity-40 ${color}`}>{children}</button>;
}

function reviewRow(label: string, value: unknown) {
  const text = typeof value === 'string' ? value.trim() : '';
  return <div key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-words whitespace-pre-wrap text-sm leading-6 text-slate-900">{text || 'Not provided'}</p></div>;
}

function reviewList(label: string, value: unknown) {
  const items = typeof value === 'string' ? value.split(',').map((item) => item.trim()).filter(Boolean) : [];
  return <div key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>{items.length ? <ul className="mt-1 flex flex-wrap gap-1.5">{items.map((item) => <li key={item} className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-[#1B4E2C]">{item}</li>)}</ul> : <p className="mt-1 text-sm text-slate-900">Not provided</p>}</div>;
}

function reviewSection(title: string, children: ReactNode) {
  return <section className="border-t border-slate-200 pt-4"><h4 className="text-sm font-semibold text-slate-900">{title}</h4><div className="mt-3 grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div></section>;
}

function AgentApplicationReview({ application }: { application: Application }) {
  const profile = application.agentProfile;
  if (!profile) return null;
  const bank = application.bankDetails;
  return <div className="space-y-5">
    {reviewSection('Applicant profile', <>
      {reviewRow('Applicant type', application.applicantType === 'company' ? 'Company' : 'Individual')}
      {reviewRow('Full name', application.applicantName)}
      {reviewRow('Email', application.email)}
      {reviewRow('Email verified', application.emailVerified ? 'Verified' : 'Not verified')}
      {reviewRow('Phone', application.phone)}
      {reviewRow('Country', application.country)}
      {reviewRow('City', profile.city)}
      {reviewRow('State / region', profile.stateRegion)}
      {reviewRow('Business address', profile.businessAddress)}
      {reviewRow('Occupation / business activity', profile.occupation)}
      {reviewRow('LinkedIn or profile URL', profile.profileUrl)}
      {application.applicantType === 'company' && <>
        {reviewRow('Company name', profile.companyName || application.companyName)}
        {reviewRow('Business type', profile.businessType)}
        {reviewRow('Company size', profile.companySize)}
        {reviewRow('Representative', profile.representativeName)}
        {reviewRow('Designation', profile.representativeDesignation)}
        {reviewRow('Website', profile.website || application.website)}
        {reviewRow('Year established', profile.yearEstablished)}
        {reviewRow('Registration number', profile.registrationNumber)}
      </>}
    </>)}
    {reviewSection('Professional experience', <>
      {reviewRow('Why partner with Tech Solutionor', profile.motivation)}
      {reviewRow('Professional background', profile.professionalBackground)}
      {reviewRow('Sales / business development experience', profile.salesExperience)}
      {reviewRow('Previous referral experience', profile.referralExperience)}
      {reviewRow('Current industry', profile.currentIndustry)}
      {reviewRow('Existing client network', profile.clientNetwork)}
      {reviewRow('Previous business partnerships', profile.previousPartnerships)}
      {reviewRow('Experience selling technology services', profile.technologySalesExperience)}
      {reviewRow('Portfolio URL', profile.portfolioUrl)}
    </>)}
    {reviewSection('Sales capabilities', <>
      {reviewRow('Expected qualified monthly referrals', profile.expectedMonthlyReferrals)}
      {reviewRow('Expected annual client acquisition', profile.expectedAnnualClients)}
      {reviewList('Client acquisition methods', profile.acquisitionMethods)}
      {reviewList('Marketing and distribution channels', profile.marketingChannels)}
      {reviewRow('Existing CRM tools', profile.crmTools)}
      {reviewRow('Preferred referral collaboration model', profile.referralModel)}
    </>)}
    {reviewSection('Selected services and markets', <>
      {reviewList('Services interested in promoting', profile.servicesOfInterest)}
      {reviewList('Target industries', profile.targetIndustries)}
      {reviewList('Geographic sales regions', profile.geographicRegions)}
    </>)}
    {reviewSection('Referral opportunities', <>
      {reviewRow('Additional business plans', profile.additionalBusinessPlans)}
    </>)}
    {reviewSection('Agent network', <>
      {reviewRow('Manages sales representatives', profile.managesSalesReps)}
      {reviewRow('Number of representatives', profile.representativeCount)}
      {reviewRow('Existing Sub-Agent network', profile.hasSubAgentNetwork)}
      {reviewRow('Number of Sub-Agents', profile.subAgentCount)}
      {reviewRow('Interested in building a Sub-Agent network', profile.interestedInSubAgentNetwork)}
    </>)}
    {reviewSection('References', <>
      {profile.references.length ? profile.references.map((reference, index) => <div key={index} className="sm:col-span-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Professional reference {index + 1}</p><p className="mt-1 break-words text-sm leading-6 text-slate-900">{[reference.name, reference.company, reference.contact].filter(Boolean).join(' · ') || 'Not provided'}</p></div>) : reviewRow('Professional references', '')}
      {reviewRow('Previous client or project references', profile.clientReferences)}
    </>)}
    {reviewSection('Verification and agreement', <>
      {reviewRow('Email verification', application.emailVerified ? `Verified ${application.emailVerifiedAt ? `on ${application.emailVerifiedAt}` : ''}`.trim() : 'Not verified')}
      {reviewRow('Agreement', application.agreementAccepted ? `Accepted${application.signatureName ? ` by ${application.signatureName}` : ''}${application.signatureDate ? ` on ${application.signatureDate}` : ''}` : 'Agreement details were not supplied.')}
      {reviewRow('Payout bank', bank?.bankName || application.payoutInfo?.bankName || '')}
      {reviewRow('Payout account holder', bank?.accountHolder || application.payoutInfo?.accountName || '')}
      {reviewRow('Payout account reference', bank?.accountReference || application.payoutInfo?.accountReference || '')}
      {reviewRow('Payout country', bank?.bankCountry || application.payoutInfo?.country || '')}
      {reviewRow('Payout currency', bank?.currency || '')}
    </>)}
  </div>;
}

export function ApplicationsManager({ localIntake }: { localIntake: boolean }) {
  const { toast, showToast, clearToast } = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState<Application[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState(params.get('q') || '');
  const [status, setStatus] = useState(params.get('status') || '');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('createdAt:desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsError, setStatsError] = useState('');
  const [linkedAccounts, setLinkedAccounts] = useState<Map<string, AccountSummary>>(new Map());
  const [accountLookup, setAccountLookup] = useState<'loading' | 'ready' | 'unknown'>('loading');
  const [selected, setSelected] = useState<Application | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [dialog, setDialog] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const listSequence = useRef(0);
  const detailSequence = useRef(0);

  const filters = useCallback((pageNumber: number, limit = 20) => {
    const [sortField, direction] = sort.split(':');
    const search = new URLSearchParams({ page: String(pageNumber), limit: String(limit), sort: sortField, direction });
    if (query.trim()) search.set('q', query.trim());
    if (status) search.set('status', status);
    if (type) search.set('type', type);
    if (category) search.set('category', category);
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    return search;
  }, [query, status, type, category, from, to, sort]);

  const load = useCallback(async () => {
    const sequence = ++listSequence.current;
    if (from && to && from > to) {
      const message = 'The end date must be on or after the start date.';
      setError(message); showToast(message, 'error');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await adminList<Application>(`/api/admin/applications?${filters(page)}`);
      if (sequence !== listSequence.current) return;
      if (page > data.pages) { setPage(Math.max(1, data.pages)); return; }
      setItems(data.items); setPages(data.pages); setTotal(data.total);
    } catch (cause) {
      if (sequence === listSequence.current) { const message = cause instanceof Error ? cause.message : 'Could not load applications.'; setError(message); showToast(message, 'error'); }
    } finally {
      if (sequence === listSequence.current) setLoading(false);
    }
  }, [filters, page, from, to]);

  const loadStats = useCallback(async () => {
    setStatsError('');
    try {
      const results = await Promise.all(['', 'pending_review', 'approved', 'rejected', 'more_information'].map(value => {
        const search = new URLSearchParams({ page: '1', limit: '1' });
        if (value) search.set('status', value);
        return adminList<Application>(`/api/admin/applications?${search}`);
      }));
      const [total, pending, approved, rejected, more] = results.map(result => result.total);
      setStats({ total, pending, approved, rejected, more });
    } catch {
      setStats(null);
      setStatsError('Application totals are unavailable. Refresh to try again.');
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setAccountLookup('loading');
    setLinkedAccounts(new Map());
    try {
      const links = new Map<string, AccountSummary>();
      const seen = new Set<string>();
      let complete = true;
      let accountPage = 1;
      let accountPages = 1;
      do {
        const data = await adminList<AccountSummary>(`/api/admin/accounts?page=${accountPage}&limit=100`);
        accountPages = data.pages;
        // An absent relationship field cannot establish that an application has no account.
        if (!Number.isSafeInteger(accountPages) || accountPages < 1 || accountPages > 20) complete = false;
        for (const account of data.items) {
          if (seen.has(account.id)) complete = false;
          seen.add(account.id);
          if (!Object.prototype.hasOwnProperty.call(account, 'applicationId')) {
            // The existing account-list mapper always returns applicationReference,
            // even for direct accounts where applicationId is intentionally omitted.
            if (account.applicationReference !== '') complete = false;
            continue;
          }
          if (account.applicationId === null || account.applicationId === '') continue;
          if (typeof account.applicationId !== 'string' || !/^[a-f\d]{24}$/i.test(account.applicationId)) { complete = false; continue; }
          const key = account.applicationId.toLowerCase();
          if (links.has(key)) complete = false;
          links.set(key, account);
        }
        accountPage++;
      } while (accountPage <= accountPages && accountPage <= 20);
      setLinkedAccounts(links);
      setAccountLookup(complete && accountPage > accountPages ? 'ready' : 'unknown');
    } catch {
      setAccountLookup('unknown');
    }
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([load(), loadStats(), loadAccounts()]);
  }, [load, loadStats, loadAccounts]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), query ? 250 : 0);
    return () => { clearTimeout(timer); listSequence.current++; };
  }, [load, query]);
  useEffect(() => { void loadStats(); void loadAccounts(); }, [loadStats, loadAccounts]);
  useEffect(() => {
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  function clearFilters() {
    setPage(1); setQuery(''); setStatus(''); setType(''); setCategory(''); setFrom(''); setTo(''); setSort('createdAt:desc');
  }
  function closeDetails() {
    detailSequence.current++;
    setSelected(null); setDrawerLoading(false); setDialog(null); setReason('');
  }
  async function openItem(id: string, action?: ReviewAction) {
    const sequence = ++detailSequence.current;
    setDrawerLoading(true); setSelected(null); setNotice(''); setDialog(null); setReason('');
    try {
      const data = await adminFetch<{ item: Application }>(`/api/admin/applications/${id}`);
      if (sequence !== detailSequence.current) return;
      setSelected(data.item);
      if (action) {
        if (data.item.status === 'pending_review') setDialog(action);
        else setNotice('This application is no longer pending review.');
      }
    } catch (cause) {
      if (sequence === detailSequence.current) { const message = cause instanceof Error ? cause.message : 'Application unavailable.'; setNotice(message); showToast(message, 'error'); }
    } finally {
      if (sequence === detailSequence.current) setDrawerLoading(false);
    }
  }
  async function changeStatus() {
    if (!selected || !dialog || busy) return;
    setBusy(true); setNotice('');
    try {
      const next = dialog === 'approve' ? 'approved' : dialog === 'reject' ? 'rejected' : 'more_information';
      const data = await adminFetch<{ item: Application }>(`/api/admin/applications/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status: next, rejectionReason: reason }) });
      setSelected(data.item); setDialog(null); setReason('');
      const message = next === 'approved' ? 'Application approved. No CRM account or invitation was created.' : next === 'rejected' ? 'Application rejected.' : 'Additional information requested.';
      setNotice(message); showToast(message, 'success');
      await refresh();
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Status could not be changed.'; setNotice(message); showToast(message, 'error'); }
    finally { setBusy(false); }
  }

  function goToAccount(item: Application) {
    const linked = linkedAccounts.get(item.id.toLowerCase());
    closeDetails();
    if (linked) {
      // Account list is the verified existing destination; the search value is a convenience.
      router.push(`/admin/accounts?q=${encodeURIComponent(linked.accountReference || item.email)}`);
    } else if (item.status === 'approved' && accountLookup === 'ready') {
      router.push(`/admin/accounts?applicationId=${encodeURIComponent(item.id)}&create=1`);
    } else if (item.status === 'approved') {
      router.push(`/admin/accounts?q=${encodeURIComponent(item.email)}`);
    }
  }
  async function copyReference(reference: string) {
    try { await navigator.clipboard.writeText(reference); setNotice('Application reference copied.'); showToast('Application reference copied.', 'success'); }
    catch { setNotice('Could not copy the reference. Open the application to copy it manually.'); showToast('Could not copy the reference. Open the application to copy it manually.', 'error'); }
  }
  async function exportCsv() {
    if (exporting || (from && to && from > to)) return;
    setExporting(true); setNotice('');
    try {
      const rows: Application[] = [];
      const seen = new Set<string>();
      let numberOfPages = 1;
      for (let number = 1; number <= numberOfPages; number++) {
        const data = await adminList<Application>(`/api/admin/applications?${filters(number, 100)}`);
        if (data.total > 5000) throw new Error('More than 5,000 matching applications. Narrow your filters before exporting.');
        numberOfPages = data.pages;
        if (!Number.isSafeInteger(numberOfPages) || numberOfPages < 1 || numberOfPages > 50) throw new Error('The export is too large. Narrow your filters.');
        for (const item of data.items) {
          if (!seen.has(item.id)) { seen.add(item.id); rows.push(item); }
        }
      }
      // Explicit allowlist: no contact details, bank data, notes, signatures or token fields.
      const records = [
        ['Application reference', 'Applicant', 'Company', 'Applicant type', 'Partnership', 'Submitted', 'Status'],
        ...rows.map(item => [item.reference, item.applicantName, item.companyName, item.applicantType, item.categoryLabel, item.submittedAt || '', item.statusLabel])
      ].map(row => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob(['\uFEFF', records], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'partner-applications.csv';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const message = `Exported ${rows.length} matching applications.`;
      setNotice(message); showToast(message, 'success');
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'Export failed.'; setNotice(message); showToast(message, 'error'); }
    finally { setExporting(false); }
  }

  const columns: Column<Application>[] = [
    { key: 'applicant', label: 'Applicant', render: item => <button type="button" onClick={() => void openItem(item.id)} className="focus-ring block min-w-40 max-w-56 rounded text-left"><span className="block font-semibold text-slate-900">{item.applicantName || 'Unknown applicant'}</span>{item.companyName && <span className="mt-0.5 block truncate text-xs text-slate-600" title={item.companyName}>{item.companyName}</span>}<span className="mt-0.5 block break-all text-xs text-slate-500">{item.email || 'No email'}</span>{item.phone && <span className="mt-0.5 block text-xs text-slate-500">{item.phone}</span>}</button> },
    { key: 'reference', label: 'Reference', render: item => <div className="flex items-center gap-1 whitespace-nowrap"><span title={item.reference} className="font-mono text-xs font-semibold text-[#1B4E2C]">{item.reference.length > 18 ? `${item.reference.slice(0, 8)}…${item.reference.slice(-6)}` : item.reference}</span><Action label={`Copy reference ${item.reference}`} onClick={() => void copyReference(item.reference)}><Copy size={14} aria-hidden="true"/></Action></div> },
    { key: 'type', label: 'Type', render: item => <span className="whitespace-nowrap text-xs font-medium capitalize text-slate-700">{item.applicantType || '—'}</span> },
    { key: 'category', label: 'Partnership', render: item => <span className="block min-w-28 max-w-44 text-sm leading-5 text-slate-700" title={item.categoryLabel}>{item.categoryLabel || '—'}</span> },
    { key: 'submitted', label: 'Submitted', render: item => <span className="whitespace-nowrap text-sm text-slate-600">{formatDate(item.submittedAt)}</span> },
    { key: 'status', label: 'Status', render: item => <StatusPill status={item.statusLabel}/> },
    { key: 'account', label: 'Account', render: item => {
      const account = linkedAccounts.get(item.id.toLowerCase());
      if (account) return <div className="min-w-24"><StatusPill status={account.status?.replace(/_/g, ' ') || 'Linked'}/>{account.accountReference && <span className="mt-1 block text-xs font-medium text-slate-500">{account.accountReference}</span>}</div>;
      return <span className="whitespace-nowrap text-xs text-slate-500">{accountLookup === 'loading' ? 'Checking…' : accountLookup === 'ready' ? 'Not created' : 'Not verified'}</span>;
    } },
    { key: 'actions', label: 'Actions', className: 'text-right', render: item => <div className="flex min-w-max items-center justify-end gap-1">
      <Action label="View application" onClick={() => void openItem(item.id)} disabled={drawerLoading}><Eye size={16} aria-hidden="true"/></Action>
      {item.status === 'pending_review' && <>
        <Action label="Approve application" tone="green" onClick={() => void openItem(item.id, 'approve')} disabled={drawerLoading}><Check size={16} aria-hidden="true"/></Action>
        <Action label="Reject application" tone="red" onClick={() => void openItem(item.id, 'reject')} disabled={drawerLoading}><X size={16} aria-hidden="true"/></Action>
        <Action label="Request more information" onClick={() => void openItem(item.id, 'information')} disabled={drawerLoading}><MessageSquare size={16} aria-hidden="true"/></Action>
      </>}
      {linkedAccounts.has(item.id.toLowerCase()) ? <Action label="View linked account" tone="green" onClick={() => goToAccount(item)}><UserRound size={16} aria-hidden="true"/></Action> : item.status === 'approved' && <Action label={accountLookup === 'ready' ? 'Create partner account' : 'Review partner account'} tone="green" onClick={() => goToAccount(item)} disabled={accountLookup === 'loading'}><FilePlus2 size={16} aria-hidden="true"/></Action>}
    </div> },
  ];
  const cards = [
    { label: 'Total applications', value: stats?.total, icon: Files, style: 'bg-slate-100 text-slate-600', filter: '' },
    { label: 'Pending review', value: stats?.pending, icon: Clock, style: 'bg-amber-50 text-amber-700', filter: 'pending_review' },
    { label: 'Approved', value: stats?.approved, icon: CheckCircle, style: 'bg-emerald-50 text-emerald-700', filter: 'approved' },
    { label: 'Rejected', value: stats?.rejected, icon: XCircle, style: 'bg-rose-50 text-rose-700', filter: 'rejected' },
    { label: 'Linked accounts', value: accountLookup === 'ready' ? linkedAccounts.size : undefined, icon: Users, style: 'bg-blue-50 text-blue-700', filter: null },
  ];
  return <div className="min-w-0 space-y-5">
    <Toast message={toast?.message} type={toast?.type} onClose={clearToast}/>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight text-slate-900">Partner applications</h1><p className="mt-1 text-sm text-slate-600">Review applications and manage partner onboarding.</p></div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => void refresh()} disabled={loading} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw size={16} aria-hidden="true"/>Refresh</button>
        <button type="button" onClick={() => void exportCsv()} disabled={exporting || loading || Boolean(error) || total === 0} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 text-sm font-semibold text-white hover:bg-[#153f24] disabled:opacity-50"><Download size={16} aria-hidden="true"/>{exporting ? 'Exporting…' : 'Export CSV'}</button>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {cards.map(({label, value, icon: Icon, style, filter}) => {
        const content = <><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-slate-600">{label}</span><span className={`rounded-lg p-2 ${style}`}><Icon size={17} aria-hidden="true"/></span></div><p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value === undefined ? '—' : value.toLocaleString()}</p></>;
        return filter === null ? <div key={label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">{content}</div> : <button key={label} type="button" aria-pressed={status === filter} onClick={() => { setPage(1); setStatus(filter); }} className={`focus-ring rounded-xl border bg-white p-3 text-left shadow-sm transition-colors hover:border-[#1B4E2C] ${status === filter ? 'border-[#1B4E2C]' : 'border-slate-200'}`}>{content}</button>;
      })}
    </div>
    {statsError && <p role="status" className="text-sm text-amber-800">{statsError}</p>}
    {accountLookup === 'unknown' && <p role="status" className="text-xs text-slate-600">Linked account data could not be fully verified. Open Partner accounts to check the relationship before creating an account.</p>}
    {localIntake && <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"><p>Local application testing</p><a className="focus-ring inline-flex items-center gap-2 font-semibold" href="http://localhost:3000/agent-partnership#partner-inquiries" target="_blank" rel="noopener noreferrer">Open local form <ArrowUpRight size={15} aria-hidden="true"/></a></aside>}
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <label className="space-y-1 text-xs font-medium text-slate-600">Status<select value={status} onChange={event => { setPage(1); setStatus(event.target.value); }} className={control}><option value="">All statuses</option><option value="pending_review">Pending review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="more_information">More information</option></select></label>
        <label className="space-y-1 text-xs font-medium text-slate-600">Applicant type<select value={type} onChange={event => { setPage(1); setType(event.target.value); }} className={control}><option value="">All types</option><option value="individual">Individual</option><option value="company">Company</option></select></label>
        <label className="space-y-1 text-xs font-medium text-slate-600">Category<select value={category} onChange={event => { setPage(1); setCategory(event.target.value); }} className={control}><option value="">All categories</option>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="space-y-1 text-xs font-medium text-slate-600">From<input type="date" value={from} onChange={event => { setPage(1); setFrom(event.target.value); }} className={control}/></label>
        <label className="space-y-1 text-xs font-medium text-slate-600">To<input type="date" value={to} onChange={event => { setPage(1); setTo(event.target.value); }} className={control}/></label>
        <label className="space-y-1 text-xs font-medium text-slate-600">Sort by<select value={sort} onChange={event => { setPage(1); setSort(event.target.value); }} className={control}><option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option><option value="updatedAt:desc">Recently updated</option><option value="status:asc">Status</option></select></label>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2"><span className="text-xs text-slate-500">Date filters use UTC.</span><button type="button" onClick={clearFilters} className="focus-ring rounded px-2 py-1 text-xs font-semibold text-[#1B4E2C] hover:bg-emerald-50">Clear filters</button></div>
    </div>
    {notice && <div role="status" aria-live="polite" className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800">{notice}</div>}
    <div className="min-w-0 overflow-x-auto"><AdminDataTable columns={columns} rows={items} loading={loading} error={error} query={query} onQuery={value => { setPage(1); setQuery(value); }} page={page} pages={pages} total={total} onPage={setPage} emptyTitle="No applications match" emptyDescription="Try changing or clearing the filters." onRetry={() => void refresh()} rowKey={item => item.id}/></div>
    <AccessibleDialog open={drawerLoading || Boolean(selected)} onClose={closeDetails} title={selected ? `Application ${selected.reference}` : 'Loading application…'} wide>{drawerLoading ? <div aria-busy="true" className="h-64 animate-pulse rounded bg-slate-100" /> : selected && <div className="space-y-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-xl font-semibold">{selected.applicantName}</h3><p className="mt-1 text-sm text-slate-600">{selected.companyName || 'Individual'} · {selected.email || 'No email provided'}</p></div><StatusPill status={selected.statusLabel} /></div><div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{[['Applicant type', selected.applicantType], ['Category', selected.categoryLabel], ['Phone', selected.phone], ['Country', selected.country], ['Website', selected.website], ['Address', selected.address], ['Application date', selected.submittedAt ? formatDate(selected.submittedAt) : 'Not available'], ['Expected volume', selected.expectedVolume]].map(([label, value]) => <div key={label}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-words text-sm text-slate-900">{value || 'Not provided'}</p></div>)}</div><div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2"><div><h4 className="text-sm font-semibold">Partnership information</h4><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{selected.businessDescription || 'No business description provided.'}</p>{selected.partnerExperience && <p className="mt-3 text-sm text-slate-700">Experience: {selected.partnerExperience}</p>}</div><div><h4 className="text-sm font-semibold">Payout information</h4><p className="mt-2 text-sm text-slate-700">{selected.payoutInfo ? [selected.payoutInfo.method, selected.payoutInfo.accountName, selected.payoutInfo.bankName, selected.payoutInfo.accountReference && `Account ending ${selected.payoutInfo.accountReference.slice(-4)}`, selected.payoutInfo.country].filter(Boolean).join(' · ') : 'No payout information provided.'}</p><h4 className="mt-4 text-sm font-semibold">Agreement</h4><p className="mt-2 text-sm text-slate-700">{selected.agreementAccepted ? `Accepted${selected.signatureName ? ` by ${selected.signatureName}` : ''}${selected.signatureDate ? ` on ${selected.signatureDate}` : ''}` : 'Agreement details were not supplied.'}</p></div></div><AgentApplicationReview application={selected} /><ApplicationNotes applicationId={selected.id} /><div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">{selected.status === 'pending_review' && <><button type="button" onClick={() => setDialog('information')} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">Request information</button><button type="button" onClick={() => setDialog('reject')} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300 px-3 text-sm font-semibold text-rose-800 hover:bg-rose-50"><X size={15} aria-hidden="true" />Reject</button><button type="button" onClick={() => setDialog('approve')} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 text-sm font-semibold text-white hover:bg-[#153f24]"><Check size={15} aria-hidden="true" />Approve application</button></>}{linkedAccounts.get(selected.id.toLowerCase()) && <button type="button" onClick={() => goToAccount(selected)} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-300 px-3 text-sm font-semibold text-[#1B4E2C]"><UserRound size={15} aria-hidden="true" />View partner account</button>}{selected.status === 'approved' && !linkedAccounts.get(selected.id.toLowerCase()) && <button type="button" onClick={() => { goToAccount(selected); }} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1B4E2C] px-3 text-sm font-semibold text-white hover:bg-[#153f24]"><FilePlus2 size={15} aria-hidden="true" />{accountLookup === 'ready' ? 'Create CRM account' : 'Manage CRM account'}</button>}<button type="button" onClick={closeDetails} className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50"><ArrowLeft size={15} aria-hidden="true" />Close details</button></div></div>}</AccessibleDialog>
    <AccessibleDialog open={Boolean(dialog)} onClose={() => { if (!busy) { setDialog(null); setReason(''); } }} title={dialog === 'approve' ? 'Approve this application?' : dialog === 'reject' ? 'Reject this application?' : 'Request more information?'}>{dialog === 'reject' && <label className="block text-sm font-medium">Rejection reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={4} maxLength={1000} className="focus-ring mt-2 block w-full rounded-lg border border-slate-300 p-3" required /></label>}<p className="text-sm leading-6 text-slate-600">{dialog === 'approve' ? 'This records approval only. A CRM account and activation invitation will not be created.' : dialog === 'reject' ? 'The applicant will be marked as rejected with the reason recorded for administrators.' : 'This changes the review status only; applicant contact remains a manual operation.'}</p><div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => { setDialog(null); setReason(''); }} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold">Cancel</button><button type="button" disabled={busy || (dialog === 'reject' && !reason.trim())} onClick={() => void changeStatus()} className="focus-ring min-h-10 rounded-lg bg-[#1B4E2C] px-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : dialog === 'approve' ? 'Approve only' : dialog === 'reject' ? 'Confirm rejection' : 'Request information'}</button></div></AccessibleDialog>
  </div>;
}

function ApplicationNotes({ applicationId }: { applicationId: string }) {
  const { toast, showToast, clearToast } = useToast();
  const [notes, setNotes] = useState<Array<{ id: string; text: string; createdAt: string; actorName: string }> >([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { let active = true; adminFetch<{ notes: Array<{ id: string; text: string; createdAt: string; actorName: string }> }>(`/api/admin/applications/${applicationId}`).then((d) => { if (active && d.notes) setNotes(d.notes); }).catch(() => undefined); return () => { active = false; }; }, [applicationId]);
  async function addNote() { if (!text.trim()) return; setBusy(true); setError(''); try { const d = await adminFetch<{ item: { id: string; text: string; createdAt: string; actorName: string } }>('/api/admin/notes', { method: 'POST', body: JSON.stringify({ targetType: 'application', targetId: applicationId, text }) }); setNotes((current) => [d.item, ...current]); setText(''); showToast('Internal note added.', 'success'); } catch (cause) { const message = cause instanceof Error ? cause.message : 'Note could not be saved.'; setError(message); showToast(message, 'error'); } finally { setBusy(false); } }
  return <section className="border-t border-slate-200 pt-4"><Toast message={toast?.message} type={toast?.type} onClose={clearToast}/><h4 className="text-sm font-semibold">Internal notes</h4><div className="mt-2 flex flex-col gap-2 sm:flex-row"><label className="sr-only" htmlFor="application-note">Add an internal note</label><input id="application-note" value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} placeholder="Add an internal note…" autoComplete="off" className="focus-ring min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm" /><button type="button" disabled={!text.trim() || busy} onClick={() => void addNote()} className="focus-ring min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50"><Plus size={15} className="mr-1 inline" aria-hidden="true" />Add note</button></div>{error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}<ul className="mt-3 space-y-2">{notes.map((note) => <li key={note.id} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="whitespace-pre-wrap text-slate-800">{note.text}</p><p className="mt-1 text-xs text-slate-500">{note.actorName} · {dateFormat.format(new Date(note.createdAt))}</p></li>)}</ul></section>;
}
