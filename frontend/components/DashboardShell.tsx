'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, BriefcaseBusiness, FileText, FolderKanban, LayoutDashboard, LogOut, MailCheck, Menu, Network, PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck, Target, UserRound, Users, Wrench, X } from 'lucide-react';
import { useState } from 'react';
import type { AdminUser } from '@/lib/admin-auth';
import { NAV_PERMISSIONS, hasPermission, type PermissionMatrix } from '@/lib/rbac-contracts';
import Toast from './Toast';
import { useToast } from '@/lib/use-toast';

const groups = [
  { label: 'Overview', items: [{ href: '/admin', label: 'Dashboard', icon: LayoutDashboard }] },
  { label: 'Partnership management', items: [
    { href: '/admin/applications', label: 'Partner applications', icon: FileText },
    { href: '/admin/agents', label: 'Agents', icon: UserRound },
    { href: '/admin/sub-agents', label: 'Sub-Agents', icon: Users },
    { href: '/admin/network', label: 'Agent network', icon: Network },
  ] },
  { label: 'CRM', items: [
    { href: '/admin/leads', label: 'Leads', icon: Target },
    { href: '/admin/clients', label: 'Clients', icon: BriefcaseBusiness },
    { href: '/admin/services', label: 'Services', icon: Wrench },
    { href: '/admin/projects', label: 'Projects', icon: FolderKanban },
  ] },
  { label: 'Account management', items: [
    { href: '/admin/accounts', label: 'Partner accounts', icon: BriefcaseBusiness },
    { href: '/admin/invitations', label: 'Activation invitations', icon: MailCheck },
    { href: '/admin/roles', label: 'Roles & permissions', icon: ShieldCheck },
  ] },
  { label: 'Administration', items: [
    { href: '/admin/activity', label: 'Activity logs', icon: Activity },
    { href: '/admin/settings', label: 'Settings', icon: Settings },
  ] },
];

export function DashboardShell({ admin, permissions, children }: { admin: AdminUser; permissions: PermissionMatrix; children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false); const { toast, showToast, clearToast } = useToast(); const [collapsed, setCollapsed] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function logout() {
    setBusy(true); setError('');
    try { const response = await fetch('/api/auth/logout', { method: 'POST' }); if (!response.ok) throw new Error('Logout could not be completed. Try again.'); router.replace('/login'); router.refresh(); }
    catch (cause) { const m = cause instanceof Error ? cause.message : 'Logout could not be completed. Try again.'; setError(m); showToast(m, 'error'); }
    finally { setBusy(false); }
  }
  return <div className="min-h-screen bg-[#f5f7f5] text-slate-900"><Toast message={toast?.message} type={toast?.type} onClose={clearToast} />
    <a href="#main-content" className="focus-ring sr-only fixed left-3 top-3 z-[60] rounded-lg bg-white px-4 py-2 font-semibold text-[#1B4E2C] focus:not-sr-only">Skip to main content</a>
    {mobileOpen && <button type="button" className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />}
    <aside aria-label="Super Admin navigation" className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-white/10 bg-[#1B4E2C] text-white transition-[transform,width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-[76px]' : 'w-[264px]'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
      <div className={`flex h-16 shrink-0 items-center border-b border-white/10 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}><Link href="/admin" onClick={() => setMobileOpen(false)} className="focus-ring flex min-w-0 items-center gap-3 rounded-lg"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#41B349] text-sm font-bold">TS</span>{!collapsed && <span className="min-w-0"><span className="block truncate text-sm font-semibold">Partnership CRM</span><span className="block text-[11px] text-emerald-100/70">Super Admin workspace</span></span>}</Link><button type="button" onClick={() => setMobileOpen(false)} aria-label="Close navigation" className="focus-ring rounded-md p-2 text-emerald-100 hover:bg-white/10 lg:hidden"><X size={18} aria-hidden="true" /></button></div>
      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto scrollbar-none px-2 py-4 [&::-webkit-scrollbar]:hidden" aria-label="Primary navigation">{groups.map((group) => {
        const visibleItems = group.items.filter((item) => {
          const nav = NAV_PERMISSIONS.find((entry) => entry.href === item.href);
          if (!nav) return true;
          return hasPermission(permissions, nav.resource, nav.action);
        });
        if (!visibleItems.length) return null;
        return <section key={group.label} aria-label={group.label}><h2 className={`mb-1 px-3 text-[10px] font-bold uppercase tracking-[.14em] text-emerald-100/55 ${collapsed ? 'sr-only' : ''}`}>{group.label}</h2><ul className="space-y-0.5">{visibleItems.map(({ href, label, icon: Icon }) => {
          const active = Boolean(href && (href === '/admin' ? pathname === href : pathname.startsWith(href)));
          return <li key={label}><div title={collapsed ? label : undefined}><Link href={href!} aria-current={active ? 'page' : undefined} onClick={() => setMobileOpen(false)} className={`focus-ring flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${collapsed ? 'justify-center' : ''} ${active ? 'bg-white text-[#1B4E2C]' : 'text-emerald-50/80 hover:bg-white/10 hover:text-white'}`}><Icon size={17} aria-hidden="true" /><span className={collapsed ? 'sr-only' : 'min-w-0 flex-1'}>{label}</span>{active && !collapsed && <span className="h-1.5 w-1.5 rounded-full bg-[#41B349]" aria-hidden="true" />}</Link></div></li>;
        })}</ul></section>;
      })}</nav>
      {!collapsed && <div className="border-t border-white/10 px-4 py-3 text-xs leading-5 text-emerald-100/70">Approvals, account creation, and invitations are separate manual actions.</div>}
    </aside>
    <div className={`min-h-screen transition-[padding] duration-200 motion-reduce:transition-none ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'}`}>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6"><button type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation" aria-expanded={mobileOpen} className="focus-ring rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"><Menu size={19} aria-hidden="true" /></button><button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} className="focus-ring hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex">{collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button><span className="hidden text-sm font-medium text-slate-500 sm:inline">Partnership operations</span><div className="ml-auto flex min-w-0 items-center gap-3"><div className="hidden min-w-0 text-right sm:block"><p className="max-w-56 truncate text-sm font-semibold text-slate-900">{admin.name}</p><p className="text-[11px] text-slate-500">Super Admin</p></div><button type="button" onClick={() => void logout()} disabled={busy} className="focus-ring inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"><LogOut size={15} aria-hidden="true" /><span className="hidden xs:inline">{busy ? 'Signing outâ€¦' : 'Log out'}</span></button></div></header>
      {error && <div role="alert" className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-900 sm:mx-6">{error}</div>}
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  </div>;
}