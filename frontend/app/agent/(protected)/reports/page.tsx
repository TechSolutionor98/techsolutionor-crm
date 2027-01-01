import { ComingSoon } from '@/components/ComingSoon';

export default function AgentReportsPage() {
  return <ComingSoon title="Reports" phase={2} description="Pipeline, conversion, and activity reports you can filter by date and export." links={[{ href: '/agent/overview', label: 'Open Overview' }]} />;
}
