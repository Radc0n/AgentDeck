import type { TmAgentView, TmBoardUnit } from '../../../shared/tmBoard'
import { AGENT_STATE_LABELS, lastActionLine, verdictStamp } from '../tmBoardModel'

interface BoardAgentCardProps {
  agent: TmAgentView
  units: TmBoardUnit[]
  nowMs: number
  onOpen: () => void
}

/** Şerit kartı: durum, birim, rozetler, son eylem ve doğrulama damgası. */
export function BoardAgentCard({ agent, units, nowMs, onOpen }: BoardAgentCardProps): React.JSX.Element {
  const unit = units[0]
  const model = agent.model ?? unit?.model ?? null
  const unitTitle = units
    .map((item) => item.title ?? item.id)
    .filter(Boolean)
    .join(' · ')
  const stamp = verdictStamp(agent)
  const action = lastActionLine(agent, nowMs)
  const reason = agent.verdictInfo?.reason?.trim()

  const className = [
    'board-card',
    `board-card--${agent.state}`,
    agent.lost ? 'board-card--lost' : '',
    stamp === 'pending' ? 'board-card--pending' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={className}
      onClick={onOpen}
      title={`${agent.name} sekmesini aç`}
    >
      <span className="board-card__head">
        <span className={`board-dot board-dot--${agent.state}`} aria-hidden="true" />
        <span className="board-card__name">{agent.name}</span>
        <span className="board-card__state">
          {agent.lost ? 'Kayıp' : AGENT_STATE_LABELS[agent.state]}
        </span>
      </span>

      {unitTitle ? <span className="board-card__unit">{unitTitle}</span> : null}

      <span className="board-card__badges">
        {model ? <span className="board-badge board-badge--model">{model}</span> : null}
        {unit?.effort ? <span className="board-badge">{unit.effort}</span> : null}
        {unit?.mode ? (
          <span className={`board-badge${unit.mode === 'ro' ? ' board-badge--ro' : ''}`}>
            {unit.mode}
          </span>
        ) : null}
        {unit?.isolation === 'worktree' ? (
          <span className="board-badge board-badge--worktree">worktree</span>
        ) : null}
        {agent.lost ? (
          <span
            className="board-badge board-badge--lost"
            title="Durum RUNNING ama runner artık çalışmıyor"
          >
            runner kapandı
          </span>
        ) : null}
        {agent.treeUnchanged ? (
          <span
            className="board-badge board-badge--warn"
            title="Çalışma ağacı değişmedi; DONE büyük olasılıkla yanlış"
          >
            ağaç değişmedi
          </span>
        ) : null}
      </span>

      <span className="board-card__action" title={action === '-' ? undefined : action}>
        {action}
      </span>

      {stamp === 'ok' ? (
        <span className="board-stamp board-stamp--ok" title={reason || undefined}>
          DOĞRULANDI
        </span>
      ) : null}
      {stamp === 'reject' ? (
        <span className="board-stamp board-stamp--reject" title={reason || 'Gerekçe yok'}>
          REDDEDİLDİ
        </span>
      ) : null}
      {stamp === 'pending' ? (
        <span className="board-stamp board-stamp--pending">KONTROL BEKLİYOR</span>
      ) : null}
    </button>
  )
}
