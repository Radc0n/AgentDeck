import { useEffect } from 'react'
import { useWorkspaceStore } from '../store/workspace'

/** Claude'da `/rename` yazılınca sekmenin adını da değiştirir (arka plan projeleri dahil). */
export function useSessionTitleSync(): void {
  useEffect(() => {
    return window.agentdeck.onTerminalSessionTitle(({ terminalId, title }) => {
      const { projects, renameTerminal } = useWorkspaceStore.getState()
      const project = projects.find((item) =>
        item.terminals.some((terminal) => terminal.id === terminalId)
      )
      if (project) {
        renameTerminal(project.id, terminalId, title)
      }
    })
  }, [])
}
