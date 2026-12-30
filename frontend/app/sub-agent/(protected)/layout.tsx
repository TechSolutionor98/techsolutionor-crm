import { requirePartnerProfile } from '@/lib/partner-auth';
import { PartnerShell } from '@/components/PartnerShell';

export default async function SubAgentProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const profile = await requirePartnerProfile('sub_agent');
  return <PartnerShell profile={profile}>{children}</PartnerShell>;
}