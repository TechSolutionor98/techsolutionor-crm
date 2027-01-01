import { ComingSoon } from '@/components/ComingSoon';

export default function AgentSalespeoplePage() {
  return <ComingSoon title="Salespeople" phase={3} description="Salespeople working your pipeline, their assigned leads, and their follow-up activity." links={[{ href: '/agent/leads', label: 'Open Leads' }]} />;
}
