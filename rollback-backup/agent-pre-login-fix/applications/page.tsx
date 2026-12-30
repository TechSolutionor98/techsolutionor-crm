import { Suspense } from 'react';
import { PartnerApplications } from '@/components/PartnerApplications';

export default function AgentApplicationsPage() { return <Suspense fallback={null}><PartnerApplications /></Suspense>; }
