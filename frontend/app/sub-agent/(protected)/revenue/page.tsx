import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentRevenuePage() {
  return <ComingSoon title="Revenue" phase={2} description="Revenue from your converted clients and projects, with your commission position. No figures are shown until the revenue records behind this page exist." links={[{ href: '/sub-agent/clients', label: 'Open Clients' }, { href: '/sub-agent/overview', label: 'Open Overview' }]} />;
}
