import { useCallback, useState } from 'react'
import type { Terminal, TerminalProfile } from '../global'
import { useWorkspaceStore } from '../store/workspace'
import { mainTerminals, nextTerminalOrder } from '../tmAgentStrip'

export type SelectableProfile = Exclude<TerminalProfile, 'custom'>

export const PROFILE_OPTIONS: { profile: SelectableProfile; label: string }[] = [
  { profile: 'claude', label: 'Claude' },
  { profile: 'codex', label: 'Codex' },
  { profile: 'antigravity', label: 'Antigravity' },
  { profile: 'opencode', label: 'OpenCode' },
  { profile: 'grok', label: 'Grok' },
  { profile: 'cursor', label: 'Cursor' },
  { profile: 'shell', label: 'Terminal' }
]

function nextTerminalName(profile: TerminalProfile, existing: Terminal[]): string {
  const labels: Record<TerminalProfile, string> = {
    grok: 'Grok',
    shell: 'Terminal',
    claude: 'Claude',
    cursor: 'Cursor',
    codex: 'Codex',
    antigravity: 'Antigravity',
    opencode: 'OpenCode',
    custom: 'Özel'
  }
  const count = existing.filter((terminal) => terminal.profile === profile).length + 1
  return `${labels[profile]} ${count}`
}

interface UseAddTerminalResult {
  canAdd: boolean
  isAdding: boolean
  addTerminalWithProfile: (profile: TerminalProfile) => Promise<void>
}

export function useAddTerminal(): UseAddTerminalResult {
  const activeProject = useWorkspaceStore((state) => state.getActiveProject())
  const addTerminal = useWorkspaceStore((state) => state.addTerminal)
  const [isAdding, setIsAdding] = useState(false)

  const addTerminalWithProfile = useCallback(
    async (profile: TerminalProfile): Promise<void> => {
      if (!activeProject || isAdding) {
        return
      }

      setIsAdding(true)

      try {
        const id = crypto.randomUUID()
        const name = nextTerminalName(profile, mainTerminals(activeProject.terminals))
        const terminal: Terminal = {
          id,
          name,
          profile,
          cwd: activeProject.path,
          order: nextTerminalOrder(activeProject.terminals)
        }

        await window.agentdeck.createTerminal({
          id,
          profile,
          cwd: activeProject.path,
          label: name,
          projectName: activeProject.name
        })

        addTerminal(activeProject.id, terminal)
      } catch (error) {
        console.error('Terminal oluşturulamadı:', error)
      } finally {
        setIsAdding(false)
      }
    },
    [activeProject, addTerminal, isAdding]
  )

  return {
    canAdd: activeProject !== undefined,
    isAdding,
    addTerminalWithProfile
  }
}
