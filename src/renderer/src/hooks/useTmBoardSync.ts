import { useEffect, useRef } from 'react'
import type { TmRunView } from '../../../shared/tmBoard'
import { useWorkspaceStore } from '../store/workspace'
import { endedRunIds } from '../tmAgentStrip'
import { closeRunAgentTabs, hasTmBoard } from './useTmBoardActions'

/**
 * Main'den gelen run anlık görüntülerini store'a yazar, sona eren koşunun izleme
 * terminallerini kaldırır ve bakılan ana sekmedeki "koşu bitti" izini siler.
 */
export function useTmBoardSync(): void {
  const setTmRuns = useWorkspaceStore((state) => state.setTmRuns)
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const clearTmTraces = useWorkspaceStore((state) => state.clearTmTraces)
  const visibleTerminalId = useWorkspaceStore((state) =>
    state.viewModeByProjectId[state.activeProjectId] === 'board'
      ? null
      : state.getActiveTerminalId()
  )
  const prevRunsRef = useRef<TmRunView[]>([])
  const prevVisibleRef = useRef<string | null>(null)

  useEffect(() => {
    if (!hasTmBoard()) {
      return
    }
    let disposed = false
    const unsubscribe = window.tmBoard.onRunsChanged((snapshot) => {
      if (!disposed) {
        setTmRuns(snapshot.runs)
      }
    })
    void window.tmBoard
      .getRuns()
      .then((snapshot) => {
        if (!disposed) {
          setTmRuns(snapshot.runs)
        }
      })
      .catch((error) => console.error('Board run listesi alınamadı:', error))

    return () => {
      disposed = true
      unsubscribe()
    }
  }, [setTmRuns])

  useEffect(() => {
    const ended = endedRunIds(prevRunsRef.current, tmRuns)
    prevRunsRef.current = tmRuns
    ended.forEach(closeRunAgentTabs)
  }, [tmRuns])

  // İz, sekmeye bakılıp çıkılınca silinir
  useEffect(() => {
    const left = prevVisibleRef.current
    prevVisibleRef.current = visibleTerminalId
    if (left && left !== visibleTerminalId) {
      clearTmTraces(left)
    }
  }, [visibleTerminalId, clearTmTraces])
}
