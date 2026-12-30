import { useRef } from 'react'
import { BoardView } from './components/BoardView'
import { NotesPanel } from './components/NotesPanel'
import { SavedCommandsBar } from './components/SavedCommandsBar'
import { DOCK_HEIGHT, SceneView } from './components/SceneView'
import { StatusBar } from './components/StatusBar'
import { TerminalWorkspace } from './components/TerminalWorkspace'
import { TopBar } from './components/TopBar'
import { useAttentionSync } from './hooks/useAttentionSync'
import { useDockPeek } from './hooks/useDockPeek'
import { useSessionTitleSync } from './hooks/useSessionTitleSync'
import { useSceneKeys } from './hooks/useSceneKeys'
import { useTmBoardSync } from './hooks/useTmBoardSync'
import { useSceneStore } from './store/scene'
import { useWorkspaceStore } from './store/workspace'
import { mainTerminals } from './tmAgentStrip'

const DOCK_WIDTH = 460

function App(): React.JSX.Element {
  useAttentionSync()
  useTmBoardSync()
  useSceneKeys()
  useSessionTitleSync()

  const getActiveProject = useWorkspaceStore((state) => state.getActiveProject)
  const isNotesPanelOpen = useWorkspaceStore((state) => state.isNotesPanelOpen)
  const getActiveTerminalId = useWorkspaceStore((state) => state.getActiveTerminalId)
  const viewModeByProjectId = useWorkspaceStore((state) => state.viewModeByProjectId)

  const sceneEnabled = useSceneStore((state) => state.enabled)
  const sceneKind = useSceneStore((state) => state.kind)
  const dockSide = useSceneStore((state) => state.side)
  const dockEnlarged = useSceneStore((state) => state.enlarged)

  const dockRef = useRef<HTMLDivElement>(null)
  useDockPeek(dockRef, sceneEnabled && !dockEnlarged)

  const activeProject = getActiveProject()
  const terminalCount = mainTerminals(activeProject?.terminals ?? []).length
  const activeTerminalId = getActiveTerminalId()
  const activeTerminalName =
    activeProject?.terminals.find((terminal) => terminal.id === activeTerminalId)?.name ?? null
  const showBoard =
    activeProject !== undefined && viewModeByProjectId[activeProject.id] === 'board'
  const showScene = sceneEnabled && !showBoard
  // Board'a geçince yerleşim değişmesin: boyut oynarsa her terminal boşuna yeniden çizilir
  const terminalsClass = [
    'app__terminals',
    showBoard ? 'app__terminals--hidden' : '',
    sceneEnabled ? `app__terminals--docked app__terminals--${dockSide}` : '',
    sceneEnabled && dockEnlarged ? 'app__terminals--enlarged' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="app">
      <TopBar />

      <main className="app__main">
        <div className="app__workspace">
          {isNotesPanelOpen && <NotesPanel />}

          <div className="app__content">
            {showScene ? (
              <SceneView kind={sceneKind} side={dockSide} dockWidth={DOCK_WIDTH} />
            ) : null}
            {/* Board açıkken terminaller yalnızca gizlenir; PTY ve xterm'ler mount kalır */}
            <div
              ref={dockRef}
              className={terminalsClass}
              style={sceneEnabled ? { width: DOCK_WIDTH, height: DOCK_HEIGHT } : undefined}
              aria-hidden={showBoard}
            >
              <TerminalWorkspace />
            </div>
            {showBoard && activeProject ? <BoardView project={activeProject} /> : null}
          </div>
        </div>
      </main>

      <SavedCommandsBar />

      <StatusBar terminalCount={terminalCount} activeTerminalName={activeTerminalName} />
    </div>
  )
}

export default App
