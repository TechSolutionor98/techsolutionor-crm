import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentSalespeoplePage() {
  return <ComingSoon title="Salespeople" phase={3} description="Salespeople working your pipeline, their assigned leads, and their follow-up activity." links={[{ href: '/sub-agent/leads', label: 'Open Leads' }]} />;
}
