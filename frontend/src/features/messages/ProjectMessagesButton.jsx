import { MenuCount } from '../../components/MenuCount.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { getMessagesHref } from '../../routes/projectRoutes.js'
import { useProjectMessages } from './projectMessagesContext.js'

/** Opens this project's conversation on the Messages page. */
export function ProjectMessagesButton({ project, compact = false }) {
  const { projects } = useProjectMessages()
  const unread = projects.find(item => item.project_id === project.id)?.unread
  return <Button asChild variant="outline" size={compact ? 'sm' : 'default'}><a href={getMessagesHref({ kind: 'project', id: project.id })}>{!compact && <Icon name="message"/>}Messages<MenuCount value={unread}/></a></Button>
}
