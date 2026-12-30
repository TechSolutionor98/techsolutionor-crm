import { SubAgentManager } from '@/components/SubAgentManager';
import { requirePartnerProfile } from '@/lib/partner-auth';

export default async function AgentSubAgentsPage() {
  const profile = await requirePartnerProfile('agent');
  return <SubAgentManager agentPermissions={profile.permissions} />;
}
