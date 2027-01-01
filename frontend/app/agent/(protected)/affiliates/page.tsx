import { ComingSoon } from '@/components/ComingSoon';

export default function AgentAffiliatesPage() {
  return <ComingSoon title="Affiliates" phase={3} description="Affiliate partners who promote Tech Solutionor services, their links, and the leads they generate." links={[{ href: '/agent/referral', label: 'Open Referral Link' }]} />;
}
