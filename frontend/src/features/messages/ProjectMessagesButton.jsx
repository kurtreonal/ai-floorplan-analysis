import { MessagesSquare } from 'lucide-react'
import { Button } from '../../components/ui/button.jsx'
import { useProjectMessages } from './projectMessagesContext.js'
import './projectMessages.css'

export function ProjectMessagesButton({ project, compact = false }) {
  const { projects, open } = useProjectMessages()
  const unread = projects.find(item => item.project_id === project.id)?.unread || 0
  return <Button type="button" variant="outline" className="project-messages-trigger" onClick={() => open({ id: project.id, name: project.name })}>{!compact && <MessagesSquare size={16} aria-hidden="true"/>}{compact ? 'Messages' : 'Project messages'}{unread > 0 && <span className="project-messages-count" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}</Button>
}
