import { useSceneStore } from '../store/scene'
import { useWorkspaceStore } from '../store/workspace'
import { activeRunBadge, type BoardViewMode } from '../tmBoardModel'

type ViewOption = BoardViewMode | 'scene'

const OPTIONS: { mode: ViewOption; label: string; title: string }[] = [
  { mode: 'terminals', label: 'Terminaller', title: 'Terminal sekmeleri' },
  { mode: 'board', label: 'Board', title: 'terminal_manager board' },
  { mode: 'scene', label: 'Sahne', title: 'Büyük gösteri, köşede küçük terminal' }
]

/** "Terminaller | Board | Sahne" anahtarı. Board projeye, Sahne bütün pencereye aittir. */
export function ViewSwitch(): React.JSX.Element {
  const activeProject = useWorkspaceStore((state) => state.getActiveProject())
  const viewModeByProjectId = useWorkspaceStore((state) => state.viewModeByProjectId)
  const setViewMode = useWorkspaceStore((state) => state.setViewMode)
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const projects = useWorkspaceStore((state) => state.projects)
  const sceneEnabled = useSceneStore((state) => state.enabled)
  const setSceneEnabled = useSceneStore((state) => state.setEnabled)

  const isBoard = activeProject ? viewModeByProjectId[activeProject.id] === 'board' : false
  const mode: ViewOption = isBoard ? 'board' : sceneEnabled ? 'scene' : 'terminals'
  const badge = activeProject ? activeRunBadge(tmRuns, projects, activeProject.id) : null

  return (
    <div className="view-switch" role="radiogroup" aria-label="Görünüm">
      {OPTIONS.map((option) => {
        const isActive = option.mode === mode
        const showBadge = option.mode === 'board' && badge !== null
        return (
          <button
            key={option.mode}
            type="button"
            role="radio"
            aria-checked={isActive}
            className={`view-switch__option${isActive ? ' view-switch__option--active' : ''}`}
            disabled={!activeProject}
            title={
              showBadge
                ? `Aktif run · ${badge.running} ajan çalışıyor`
                : option.title
            }
            onClick={() => {
              if (!activeProject) {
                return
              }
              if (option.mode === 'board') {
                setViewMode(activeProject.id, 'board')
                return
              }
              setViewMode(activeProject.id, 'terminals')
              setSceneEnabled(option.mode === 'scene')
            }}
          >
            {option.label}
            {showBadge ? (
              <span className="view-switch__live" aria-label={`${badge.running} ajan çalışıyor`}>
                <span className="view-switch__live-dot" aria-hidden="true" />
                {badge.running}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
