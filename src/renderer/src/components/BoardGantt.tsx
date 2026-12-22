import type { TmRunView } from '../../../shared/tmBoard'
import { buildGantt } from '../tmBoardModel'

const NOW_LABEL_GAP_PCT = 8
const EDGE_PCT = 4

function tickEdgeClass(pct: number): string {
  if (pct <= EDGE_PCT) {
    return ' board-gantt__tick--start'
  }
  if (pct >= 100 - EDGE_PCT) {
    return ' board-gantt__tick--end'
  }
  return ''
}

interface BoardGanttProps {
  run: TmRunView
  nowMs: number
}

/** Ajan başına bir satır, tur başına bir çubuk; yüzde genişlikli düz div'ler. */
export function BoardGantt({ run, nowMs }: BoardGanttProps): React.JSX.Element {
  const model = buildGantt(run, nowMs)
  const hasBars = model.rows.some((row) => row.bars.length > 0)
  // "şimdi" etiketiyle çakışan saat etiketi gösterilmez
  const axisTicks =
    model.nowPct === null
      ? model.ticks
      : model.ticks.filter((tick) => Math.abs(tick.pct - (model.nowPct ?? 0)) >= NOW_LABEL_GAP_PCT)

  return (
    <section className="board-gantt" aria-label="Zaman çizelgesi">
      <header className="board-section__head">
        <h3 className="board-section__title">Zaman çizelgesi</h3>
      </header>

      {!hasBars ? (
        <p className="board-gantt__empty">Henüz tur kaydı yok.</p>
      ) : (
        <div className="board-gantt__grid">
          {model.rows.map((row) => (
            <div key={row.agent} className="board-gantt__row">
              <span className="board-gantt__label" title={row.agent}>
                <span className={`board-dot board-dot--${row.state}`} aria-hidden="true" />
                {row.agent}
              </span>
              <div className="board-gantt__track">
                {model.ticks.map((tick) => (
                  <span
                    key={tick.pct}
                    className="board-gantt__gridline"
                    style={{ left: `${tick.pct}%` }}
                    aria-hidden="true"
                  />
                ))}
                {row.bars.map((bar) => (
                  <span
                    key={bar.turn}
                    className={`board-gantt__bar board-gantt__bar--${bar.tone}`}
                    style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
                    title={bar.title}
                  />
                ))}
                {model.nowPct !== null ? (
                  <span
                    className="board-gantt__now"
                    style={{ left: `${model.nowPct}%` }}
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            </div>
          ))}

          <div className="board-gantt__row board-gantt__row--axis" aria-hidden="true">
            <span className="board-gantt__label" />
            <div className="board-gantt__axis">
              {axisTicks.map((tick) => (
                <span
                  key={tick.pct}
                  className={`board-gantt__tick${tickEdgeClass(tick.pct)}`}
                  style={{ left: `${tick.pct}%` }}
                >
                  {tick.label}
                </span>
              ))}
              {model.nowPct !== null ? (
                <span
                  className={`board-gantt__tick board-gantt__tick--now${tickEdgeClass(model.nowPct)}`}
                  style={{ left: `${model.nowPct}%` }}
                >
                  şimdi
                </span>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
