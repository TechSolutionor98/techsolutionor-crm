import { Suspense } from 'react';
import { PartnerApplications } from '@/components/PartnerApplications';

export default function SubAgentApplicationsPage() { return <Suspense fallback={null}><PartnerApplications /></Suspense>; }
