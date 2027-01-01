import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentReportsPage() {
  return <ComingSoon title="Reports" phase={2} description="Pipeline, conversion, and activity reports you can filter by date and export." links={[{ href: '/sub-agent/overview', label: 'Open Overview' }]} />;
}
