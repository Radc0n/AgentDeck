import type { TmRunView } from '../../../shared/tmBoard'
import type { Project } from '../global'
import { hasTmBoard, openAgentTab, openNewRunTerminal } from '../hooks/useTmBoardActions'
import { useTmBoardNow } from '../hooks/useTmBoardNow'
import { useWorkspaceStore } from '../store/workspace'
import {
  AGENT_STATE_LABELS,
  AGENT_STATE_ORDER,
  RUN_STATE_LABELS,
  buildLanes,
  countByState,
  currentWave,
  formatDuration,
  formatRelativeTime,
  pickRun,
  runsForProject
} from '../tmBoardModel'
import { BoardAgentCard } from './BoardAgentCard'
import { BoardGantt } from './BoardGantt'

interface BoardViewProps {
  project: Project
}

/** Etkin projenin terminal_manager run'ı için salt-okunur board. */
export function BoardView({ project }: BoardViewProps): React.JSX.Element {
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const projects = useWorkspaceStore((state) => state.projects)
  const selectedRunId = useWorkspaceStore((state) => state.tmSelectedRunByProjectId[project.id])
  const setTmSelectedRun = useWorkspaceStore((state) => state.setTmSelectedRun)

  const runs = runsForProject(tmRuns, projects, project.id)
  const run = pickRun(runs, selectedRunId)
  const nowMs = useTmBoardNow(run?.state === 'active')

  if (!run) {
    return (
      <section className="board board--empty" aria-label="Board">
        <div className="board__empty">
          <p className="board__empty-title">Bu projede run yok</p>
          <p className="board__empty-copy">
            Claude’da /terminal_manager ile bir ajan ekibi çalıştırdığınızda dalgalar, ajanlar ve
            zaman çizelgesi burada canlı görünür. Board yalnızca izler; yönetim Claude’da kalır.
          </p>
          <button
            type="button"
            className="btn"
            disabled={!hasTmBoard()}
            onClick={() => void openNewRunTerminal(project.id)}
          >
            Yeni run
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className={`board board--${run.state}`} aria-label="Board">
      <BoardHeader
        run={run}
        runs={runs}
        nowMs={nowMs}
        onSelectRun={(runId) => setTmSelectedRun(project.id, runId)}
        onNewRun={() => void openNewRunTerminal(project.id)}
      />

      {run.state === 'finished' ? <BoardSummary run={run} /> : null}

      <BoardLanes run={run} project={project} nowMs={nowMs} />

      <BoardGantt run={run} nowMs={nowMs} />
    </section>
  )
}

interface BoardHeaderProps {
  run: TmRunView
  runs: TmRunView[]
  nowMs: number
  onSelectRun: (runId: string) => void
  onNewRun: () => void
}

function BoardHeader({ run, runs, nowMs, onSelectRun, onNewRun }: BoardHeaderProps): React.JSX.Element {
  const lanes = buildLanes(run)
  const wave = currentWave(lanes)
  const counts = countByState(run.agents)
  const title = run.board?.title || run.registry.title || run.runId
  const activity = formatRelativeTime(run.lastActivityAt, nowMs)

  return (
    <header className="board__header">
      <div className="board__heading">
        <div className="board__title-row">
          <h2 className="board__title" title={run.board?.goal || title}>
            {title}
          </h2>
          <span className={`board-pill board-pill--${run.state}`}>
            {run.state === 'active' ? <span className="board-pill__pulse" aria-hidden="true" /> : null}
            {RUN_STATE_LABELS[run.state]}
          </span>
          {wave.total > 0 ? (
            <span className="board__wave">
              Dalga {wave.index} / {wave.total}
            </span>
          ) : null}
        </div>
        <div className="board__meta">
          {AGENT_STATE_ORDER.filter((state) => counts[state] > 0).map((state) => (
            <span key={state} className="board-count">
              <span className={`board-dot board-dot--${state}`} aria-hidden="true" />
              {counts[state]} {AGENT_STATE_LABELS[state].toLocaleLowerCase('tr')}
            </span>
          ))}
          {run.agents.length === 0 ? <span className="board-count">Henüz ajan yok</span> : null}
          {activity ? <span className="board__activity">Son etkinlik {activity}</span> : null}
        </div>
      </div>

      <div className="board__controls">
        {runs.length > 1 ? (
          <select
            className="board__select"
            aria-label="Run seç"
            value={run.runId}
            onChange={(event) => onSelectRun(event.target.value)}
          >
            {runs.map((item) => (
              <option key={item.runId} value={item.runId}>
                {(item.board?.title || item.registry.title || item.runId) +
                  ` · ${RUN_STATE_LABELS[item.state]}`}
              </option>
            ))}
          </select>
        ) : null}
        <button type="button" className="btn" onClick={onNewRun}>
          Yeni run
        </button>
      </div>
    </header>
  )
}

function BoardSummary({ run }: { run: TmRunView }): React.JSX.Element {
  const { stats, summary } = run
  const gate =
    summary?.gate === 'pass' ? 'geçti' : summary?.gate === 'fail' ? 'kaldı' : 'belirtilmedi'

  return (
    <section className="board-summary" aria-label="Run özeti">
      <dl className="board-summary__stats">
        <div className="board-summary__stat">
          <dt>Süre</dt>
          <dd>{formatDuration(stats.wallSecs)}</dd>
        </div>
        <div className="board-summary__stat">
          <dt>Ajan</dt>
          <dd>{stats.agents}</dd>
        </div>
        <div className="board-summary__stat">
          <dt>Doğrulandı</dt>
          <dd className="board-summary__value--ok">{stats.verdictOk}</dd>
        </div>
        <div className="board-summary__stat">
          <dt>Reddedildi</dt>
          <dd className={stats.verdictReject > 0 ? 'board-summary__value--reject' : undefined}>
            {stats.verdictReject}
          </dd>
        </div>
        <div className="board-summary__stat">
          <dt>Kapı</dt>
          <dd
            className={
              summary?.gate === 'pass'
                ? 'board-summary__value--ok'
                : summary?.gate === 'fail'
                  ? 'board-summary__value--reject'
                  : undefined
            }
          >
            {gate}
          </dd>
        </div>
      </dl>
      {summary?.review ? (
        <p className="board-summary__text">
          <span className="board-summary__label">İnceleme</span>
          {summary.review}
        </p>
      ) : null}
      {summary?.note ? (
        <p className="board-summary__text">
          <span className="board-summary__label">Not</span>
          {summary.note}
        </p>
      ) : null}
    </section>
  )
}

interface BoardLanesProps {
  run: TmRunView
  project: Project
  nowMs: number
}

function BoardLanes({ run, project, nowMs }: BoardLanesProps): React.JSX.Element {
  const setViewMode = useWorkspaceStore((state) => state.setViewMode)
  const lanes = buildLanes(run)
  const wave = currentWave(lanes)
  let waveNumber = 0

  return (
    <section className="board-lanes" aria-label="Dalgalar">
      {lanes.map((lane) => {
        if (lane.kind === 'wave') {
          waveNumber += 1
        }
        const isCurrent =
          run.state === 'active' && lane.kind === 'wave' && waveNumber === wave.index
        return (
          <div
            key={lane.id}
            className={`board-lane${isCurrent ? ' board-lane--current' : ''}`}
          >
            <div className="board-lane__label">
              <span className="board-lane__name">{lane.label}</span>
              <span className="board-lane__count">{lane.cards.length} ajan</span>
            </div>
            <div className="board-lane__cards">
              {lane.cards.length === 0 ? (
                <span className="board-lane__empty">Bu dalgada ajan yok</span>
              ) : (
                lane.cards.map((card) => (
                  <BoardAgentCard
                    key={card.agent.name}
                    agent={card.agent}
                    units={card.units}
                    nowMs={nowMs}
                    onOpen={() => {
                      void openAgentTab(project.id, run, card.agent, true).then((terminalId) => {
                        if (terminalId) {
                          setViewMode(project.id, 'terminals')
                        }
                      })
                    }}
                  />
                ))
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}
