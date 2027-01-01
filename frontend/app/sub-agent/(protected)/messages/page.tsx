import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentMessagesPage() {
  return <ComingSoon title="Messages" phase={2} description="Messages with clients and your team, kept next to the lead or project they belong to." links={[{ href: '/sub-agent/leads', label: 'Open Leads' }]} />;
}
