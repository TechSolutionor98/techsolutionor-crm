import { ComingSoon } from '@/components/ComingSoon';

export default function AgentTicketsPage() {
  return <ComingSoon title="Support Tickets" phase={2} description="Support tickets for client projects — raise, track, and resolve issues without leaving the CRM." links={[{ href: '/agent/projects', label: 'Open Projects' }]} />;
}
