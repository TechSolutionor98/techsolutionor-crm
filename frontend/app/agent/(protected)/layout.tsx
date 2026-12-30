import { requirePartnerProfile } from '@/lib/partner-auth';
import { PartnerShell } from '@/components/PartnerShell';

export default async function AgentProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const profile = await requirePartnerProfile('agent');
  return <PartnerShell profile={profile}>{children}</PartnerShell>;
}