import { redirect } from 'next/navigation';
import { requirePartnerProfile } from '@/lib/partner-auth';
import { PartnerShell } from '@/components/PartnerShell';

export default async function SubAgentLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const profile = await requirePartnerProfile('sub_agent');
  return <PartnerShell profile={profile}>{children}</PartnerShell>;
}
