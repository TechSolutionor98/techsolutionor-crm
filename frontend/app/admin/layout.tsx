import { redirect } from 'next/navigation';
import { getAdminFromCookies } from '@/lib/admin-auth';
import { loadAdminPermissions } from '@/lib/admin-permissions';
import { DashboardShell } from '@/components/DashboardShell';

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const admin = await getAdminFromCookies();
  if (!admin) redirect('/login');
  const permissions = await loadAdminPermissions(admin);
  return <DashboardShell admin={admin} permissions={permissions}>{children}</DashboardShell>;
}
