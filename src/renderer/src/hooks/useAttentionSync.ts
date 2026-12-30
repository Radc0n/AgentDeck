import { useEffect } from 'react'
import { unlockAttentionSound } from '../attentionSound'
import { useWorkspaceStore } from '../store/workspace'

/** Tüm terminallerin ATTENTION_CHANGED olaylarını store'a yansıtır (arka plan projeleri dahil). */
export function useAttentionSync(): void {
  const setAttention = useWorkspaceStore((state) => state.setAttention)

  useEffect(() => {
    const unlock = (): void => {
      unlockAttentionSound()
    }

    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)

    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  useEffect(() => {
    return window.agentdeck.onAttentionChanged((event) => {
      setAttention(event.terminalId, event.state)
    })
  }, [setAttention])

  // Toast'a tıklanınca ilgili projeyi ve terminal sekmesini aç.
  useEffect(() => {
    return window.agentdeck.onFocusTerminal(({ terminalId }) => {
      const { projects, setActiveProject, setActiveTerminal } = useWorkspaceStore.getState()
      const project = projects.find((item) =>
        item.terminals.some((terminal) => terminal.id === terminalId)
      )
      if (!project) {
        return
      }
      setActiveProject(project.id)
      setActiveTerminal(project.id, terminalId)
    })
  }, [])

  // "Okunmadı" işaretli projenin toast'ı: projeyi açmak işareti de kaldırır.
  useEffect(() => {
    return window.agentdeck.onFocusProject(({ projectId }) => {
      const { projects, setActiveProject } = useWorkspaceStore.getState()
      if (projects.some((project) => project.id === projectId)) {
        setActiveProject(projectId)
      }
    })
  }, [])
}
