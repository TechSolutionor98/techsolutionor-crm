import { ComingSoon } from '@/components/ComingSoon';

export default function AgentTasksPage() {
  return <ComingSoon title="Tasks" phase={2} description="A dedicated task list across all your projects and leads — due dates, priorities, and completion tracking. Until then, project tasks live inside each project, and overdue items show on the Today page." links={[{ href: '/agent/today', label: 'Open Today' }, { href: '/agent/projects', label: 'Open Projects' }]} />;
}
