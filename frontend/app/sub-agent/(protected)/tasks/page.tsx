import { ComingSoon } from '@/components/ComingSoon';

export default function SubAgentTasksPage() {
  return <ComingSoon title="Tasks" phase={2} description="A dedicated task list across all your projects and leads — due dates, priorities, and completion tracking. Until then, project tasks live inside each project, and overdue items show on the Today page." links={[{ href: '/sub-agent/today', label: 'Open Today' }, { href: '/sub-agent/projects', label: 'Open Projects' }]} />;
}
