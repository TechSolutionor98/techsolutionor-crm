import { ComingSoon } from '@/components/ComingSoon';

export default function AgentBulkPage() {
  return <ComingSoon title="Bulk Operations" phase={2} description="Bulk assign, bulk stage changes, and bulk follow-ups for many leads at once. Bulk CSV import already works today from the Leads page." links={[{ href: '/agent/leads', label: 'Open Leads & Import CSV' }]} />;
}
