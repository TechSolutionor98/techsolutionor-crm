import type { Metadata } from 'next';
import { PublicReferralForm } from '@/components/PublicReferralForm';

export const metadata: Metadata = {
  title: 'Join as a sub-agent | Tech Solutionor',
  description: 'Apply to join a Tech Solutionor agent team as a sub-agent.',
};

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <PublicReferralForm code={code} kind="sub-agent" />;
}
