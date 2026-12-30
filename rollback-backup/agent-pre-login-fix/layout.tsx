import { headers } from 'next/headers';
import { requirePartnerProfile } from '@/lib/partner-auth';
import { PartnerShell } from '@/components/PartnerShell';

export default async function AgentLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const h = await headers();
  const path = h.get('x-next-pathname') || '';
  // Public login route: no dashboard guard. Protected pages below still require a valid session.
  if (path === '/agent/login') return <>{children}</>;
  const profile = await requirePartnerProfile('agent');
  return <PartnerShell profile={profile}>{children}</PartnerShell>;
}