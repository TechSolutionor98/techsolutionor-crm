import type { Metadata } from 'next';
import { PublicReferralForm } from '@/components/PublicReferralForm';

export const metadata: Metadata = {
  title: 'Start your project | Tech Solutionor',
  description: 'Tell Tech Solutionor about your web, mobile, design, or marketing project.',
};

export default async function ReferralPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <PublicReferralForm code={code} kind="client" />;
}
