import { useWorkspaceStore } from '../store/workspace'
import { activeRunBadge, type BoardViewMode } from '../tmBoardModel'

const OPTIONS: { mode: BoardViewMode; label: string }[] = [
  { mode: 'terminals', label: 'Terminaller' },
  { mode: 'board', label: 'Board' }
]

/** Etkin proje için "Terminaller | Board" segmentli anahtar. */
export function ViewSwitch(): React.JSX.Element {
  const activeProject = useWorkspaceStore((state) => state.getActiveProject())
  const viewModeByProjectId = useWorkspaceStore((state) => state.viewModeByProjectId)
  const setViewMode = useWorkspaceStore((state) => state.setViewMode)
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const projects = useWorkspaceStore((state) => state.projects)

  const mode = activeProject ? (viewModeByProjectId[activeProject.id] ?? 'terminals') : 'terminals'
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
                : option.mode === 'board'
                  ? 'terminal_manager board'
                  : 'Terminal sekmeleri'
            }
            onClick={() => {
              if (activeProject) {
                setViewMode(activeProject.id, option.mode)
              }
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
