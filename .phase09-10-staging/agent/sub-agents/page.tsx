import { AgentSubAgents } from '@/components/AgentSubAgents';
import { requirePartnerProfile } from '@/lib/partner-auth';

export default async function AgentSubAgentsPage() {
  const profile = await requirePartnerProfile('agent');
  return <AgentSubAgents agentPermissions={profile.permissions} />;
}
