import { ApplicationsManager } from '@/components/ApplicationsManager';

export default function ApplicationsPage() {
  const localIntake = process.env.NODE_ENV === 'development'
    && process.env.PARTNERSHIP_DB_NAME === 'techsolutionor_partnership_dev'
    && process.env.PARTNERSHIP_CRM_INTEGRATION_ENABLED === 'true'
    && /^[a-f\d]{64}$/i.test(process.env.PARTNERSHIP_CRM_INTEGRATION_SECRET || '');
  return <ApplicationsManager localIntake={localIntake} />;
}
