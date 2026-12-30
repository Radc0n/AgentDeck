import type { AttentionState, Project } from './global'

export function projectHasUnreadAttention(
  project: Project,
  attentionByTerminalId: Record<string, AttentionState>
): boolean {
  return (
    project.markedUnread === true ||
    project.terminals.some((terminal) => attentionByTerminalId[terminal.id] === 'needsAttention')
  )
}
