import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentTeamPage() {
  return <ComingSoon title="Team" phase={3} description="Your whole selling team in one place — sub-agents, salespeople, and their pipeline activity." links={[{ href: '/sub-agent/leads', label: 'Open Leads' }]} />;
}
