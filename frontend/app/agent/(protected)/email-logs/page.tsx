import { ComingSoon } from '@/components/ComingSoon';

export default function AgentEmailLogsPage() {
  return <ComingSoon title="Email Logs" phase={2} description="A log of emails sent from the CRM — invitations, follow-ups, and notifications — with delivery status." links={[{ href: '/agent/activity', label: 'Open Activity' }]} />;
}
