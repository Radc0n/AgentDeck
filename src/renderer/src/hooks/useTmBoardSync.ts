import { useEffect } from 'react'
import { useWorkspaceStore } from '../store/workspace'
import { decideAutoOpen } from '../tmBoardModel'
import { hasTmBoard, openAgentTab } from './useTmBoardActions'

/**
 * Main'den gelen run anlık görüntülerini store'a yazar ve aktif run'ların durum dosyası olan
 * ajanları için salt-okunur sekmeleri bir kez otomatik açar.
 */
export function useTmBoardSync(): void {
  const setTmRuns = useWorkspaceStore((state) => state.setTmRuns)
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const projects = useWorkspaceStore((state) => state.projects)
  const tmOpenedAgentKeys = useWorkspaceStore((state) => state.tmOpenedAgentKeys)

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
    const candidates = decideAutoOpen(tmRuns, projects, new Set(Object.keys(tmOpenedAgentKeys)))
    for (const candidate of candidates) {
      const run = tmRuns.find((item) => item.runId === candidate.runId)
      const agent = run?.agents.find((item) => item.name === candidate.agent)
      if (run && agent) {
        void openAgentTab(candidate.projectId, run, agent, false)
      }
    }
  }, [tmRuns, projects, tmOpenedAgentKeys])
}
