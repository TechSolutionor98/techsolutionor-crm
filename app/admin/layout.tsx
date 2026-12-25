import { redirect } from 'next/navigation';
import { getAdminFromCookies } from '@/lib/admin-auth';
import { DashboardShell } from '@/components/DashboardShell';

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const admin = await getAdminFromCookies();
  if (!admin) redirect('/login');
  return <DashboardShell admin={admin}>{children}</DashboardShell>;
}
