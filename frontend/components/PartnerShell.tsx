'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Activity, BarChart3, BriefcaseBusiness, CalendarCheck2, ChevronDown, Columns3, FileText,
  FolderKanban, Handshake, Layers, LayoutDashboard, Link2, LogOut, Mail, Menu, MessageSquare,
  Network, PanelLeftClose, PanelLeftOpen, ReceiptText, Search, Settings, Target, TicketCheck,
  TrendingUp, UserCog, UserRound, Users, Wallet, Wrench, X,
} from 'lucide-react';
import type { PartnerProfile } from '../../shared/partner.js';
import { hasPermission, type PermissionMatrix, type PermissionResource } from '@/lib/rbac-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

type NavItem = {
  /** Path suffix under the role base ('' = dashboard home). */
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
  resource: PermissionResource;
  /** Hidden for sub-agent accounts even if a permission would show it. */
  agentOnly?: boolean;
};
type NavGroup = { label: string; items: NavItem[] };

// Phase 1 sidebar (iMerchant-style sections, adapted for a software house).
// Items map onto the existing permission resources so role/override rules keep
// deciding visibility; team-management and bulk items are agent-only.
const NAV_GROUPS: NavGroup[] = [
  { label: 'Dashboard', items: [
    { path: '', label: 'Dashboard', icon: LayoutDashboard, resource: 'dashboard' },
  ] },
  { label: 'Sales', items: [
    { path: '/overview', label: 'Overview', icon: BarChart3, resource: 'dashboard' },
    { path: '/today', label: 'Today', icon: CalendarCheck2, resource: 'dashboard' },
    { path: '/referral', label: 'Referral Link', icon: Link2, resource: 'dashboard' },
    { path: '/leads', label: 'Leads', icon: Target, resource: 'leads' },
    { path: '/soft-leads', label: 'Soft Leads', icon: Handshake, resource: 'leads' },
    { path: '/pipeline', label: 'Pipeline', icon: Columns3, resource: 'leads' },
    { path: '/tasks', label: 'Tasks', icon: TicketCheck, resource: 'projects' },
    { path: '/applications', label: 'Applications', icon: FileText, resource: 'applications' },
    { path: '/projects', label: 'Projects', icon: FolderKanban, resource: 'projects' },
    { path: '/bulk', label: 'Bulk Operations', icon: Layers, resource: 'leads', agentOnly: true },
  ] },
  { label: 'Clients', items: [
    { path: '/clients', label: 'Clients', icon: BriefcaseBusiness, resource: 'clients' },
    { path: '/services', label: 'Services', icon: Wrench, resource: 'services' },
    { path: '/revenue', label: 'Revenue', icon: Wallet, resource: 'clients' },
    { path: '/network', label: 'My Network', icon: Network, resource: 'network', agentOnly: true },
  ] },
  { label: 'Team', items: [
    { path: '/sub-agents', label: 'Sub-Agents', icon: Users, resource: 'sub_agents', agentOnly: true },
    { path: '/affiliates', label: 'Affiliates', icon: TrendingUp, resource: 'sub_agents', agentOnly: true },
    { path: '/team', label: 'Team', icon: UserCog, resource: 'sub_agents', agentOnly: true },
    { path: '/salespeople', label: 'Salespeople', icon: UserRound, resource: 'sub_agents', agentOnly: true },
  ] },
  { label: 'Support & Reports', items: [
    { path: '/messages', label: 'Messages', icon: MessageSquare, resource: 'dashboard' },
    { path: '/tickets', label: 'Support Tickets', icon: ReceiptText, resource: 'dashboard' },
    { path: '/reports', label: 'Reports', icon: BarChart3, resource: 'activity' },
    { path: '/email-logs', label: 'Email Logs', icon: Mail, resource: 'activity' },
    { path: '/activity', label: 'Activity', icon: Activity, resource: 'activity' },
  ] },
  { label: 'Account', items: [
    { path: '/profile', label: 'Profile', icon: UserRound, resource: 'settings' },
    { path: '/account', label: 'My Account', icon: Settings, resource: 'settings' },
  ] },
];

export function PartnerShell({ profile, children }: { profile: PartnerProfile; children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false); const { toast, showToast, clearToast } = useToast();
  const [collapsed, setCollapsed] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [menuQuery, setMenuQuery] = useState('');
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const isSubAgent = profile.role === 'sub_agent';
  const base = isSubAgent ? '/sub-agent' : '/agent';
  const permissions: PermissionMatrix = profile.permissions;

  const groups = useMemo(() => {
    const needle = menuQuery.trim().toLowerCase();
    return NAV_GROUPS.map((group) => ({
      label: group.label,
      items: group.items.filter((item) =>
        !(item.agentOnly && isSubAgent)
        && hasPermission(permissions, item.resource, 'view')
        && (!needle || item.label.toLowerCase().includes(needle) || group.label.toLowerCase().includes(needle))),
    })).filter((group) => group.items.length > 0);
  }, [menuQuery, permissions, isSubAgent]);

  async function logout() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      if (!response.ok) throw new Error('Logout could not be completed. Try again.');
      router.replace(`${base}/login`); router.refresh();
    } catch (cause) {
      const m = cause instanceof Error ? cause.message : 'Logout could not be completed. Try again.';
      setError(m); showToast(m, 'error');
    } finally { setBusy(false); }
  }

  const workspaceLabel = isSubAgent ? 'Sub-Agent workspace' : 'Agent workspace';
  const searching = menuQuery.trim().length > 0;
  return <div className="min-h-screen bg-[#f5f7f5] text-slate-900"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <a href="#main-content" className="focus-ring sr-only fixed left-3 top-3 z-[60] rounded-lg bg-white px-4 py-2 font-semibold text-[#1B4E2C] focus:not-sr-only">Skip to main content</a>
    {mobileOpen && <button type="button" className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />}
    <aside aria-label={`${workspaceLabel} navigation`} className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/10 bg-[#1B4E2C] text-white transition-[transform,width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-[76px]' : 'w-[264px] max-w-[85vw]'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
      <div className={`flex h-16 shrink-0 items-center border-b border-white/10 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}><Link href={base} onClick={() => setMobileOpen(false)} className="focus-ring flex min-w-0 items-center gap-3 rounded-lg"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#41B349] text-sm font-bold">TS</span>{!collapsed && <span className="min-w-0"><span className="block truncate text-sm font-semibold">Partnership CRM</span><span className="block text-[11px] text-emerald-100/70">{workspaceLabel}</span></span>}</Link><button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="focus-ring rounded-md p-2 text-emerald-100 hover:bg-white/10 lg:hidden"><X size={18} aria-hidden="true" /></button></div>
      {!collapsed && <div className="shrink-0 px-3 pt-3"><label className="relative block"><span className="sr-only">Search menu</span><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-emerald-100/60" /><input value={menuQuery} onChange={(event) => setMenuQuery(event.target.value)} type="search" autoComplete="off" placeholder="Search menu…" className="focus-ring min-h-9 w-full rounded-lg border border-white/15 bg-white/10 pl-9 pr-3 text-sm text-white placeholder:text-emerald-100/50" /></label></div>}
      <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto scrollbar-none px-2 py-4 [&::-webkit-scrollbar]:hidden" aria-label="Primary navigation">
        {groups.length === 0 && !collapsed && <p className="px-3 text-sm text-emerald-100/70">No menu items match “{menuQuery}”.</p>}
        {groups.map((group) => {
          const open = searching || !closedGroups[group.label];
          return <section key={group.label} aria-label={group.label}>
            {collapsed
              ? <h2 className="sr-only">{group.label}</h2>
              : <button type="button" aria-expanded={open} onClick={() => setClosedGroups((current) => ({ ...current, [group.label]: open }))} className="focus-ring mb-1 flex w-full items-center justify-between rounded px-3 py-0.5 text-[10px] font-bold uppercase tracking-[.14em] text-emerald-100/55 hover:text-emerald-100"><span>{group.label}</span><ChevronDown size={13} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} /></button>}
            {(open || collapsed) && <ul className="space-y-0.5">{group.items.map(({ path, label, icon: Icon }) => {
              const href = `${base}${path}`;
              const active = path === '' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
              return <li key={href}><div title={collapsed ? label : undefined}><Link href={href} aria-current={active ? 'page' : undefined} onClick={() => setMobileOpen(false)} className={`focus-ring flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${collapsed ? 'justify-center' : ''} ${active ? 'bg-white text-[#1B4E2C]' : 'text-emerald-50/80 hover:bg-white/10 hover:text-white'}`}><Icon size={17} aria-hidden="true" className="shrink-0" /><span className={collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>{active && !collapsed && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#41B349]" aria-hidden="true" />}</Link></div></li>;
            })}</ul>}
          </section>;
        })}
      </nav>
      {!collapsed && <div className="shrink-0 border-t border-white/10 px-4 py-3 text-xs leading-5 text-emerald-100/70">{isSubAgent ? 'Access is limited to your authorized data.' : 'Sub-Agent accounts are activated only through manual invitations.'}</div>}
    </aside>
    <div className={`min-h-screen transition-[padding] duration-200 motion-reduce:transition-none ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'}`}>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6"><button type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen} className="focus-ring rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Menu size={19} aria-hidden="true" /></button><button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} className="focus-ring hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex">{collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button><span className="hidden text-sm font-medium text-slate-500 sm:inline">{isSubAgent ? 'Sub-Agent operations' : 'Partnership operations'}</span><div className="ml-auto flex min-w-0 items-center gap-3"><div className="hidden min-w-0 text-right sm:block"><p className="max-w-56 truncate text-sm font-semibold text-slate-900">{profile.name}</p><p className="text-[11px] text-slate-500">{profile.accountReference || profile.email}</p></div><button type="button" onClick={() => void logout()} disabled={busy} className="focus-ring inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><LogOut size={15} aria-hidden="true" /><span className="hidden min-[420px]:inline">{busy ? 'Signing out…' : 'Log out'}</span></button></div></header>
      {error && <div role="alert" className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900 sm:mx-6">{error}</div>}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  </div>;
}
