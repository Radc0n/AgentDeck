import type { Token } from '../highlight'
import { clamp, easeInOutCubic, easeOutCubic, seededRandom } from '../theme'
import { createTypist, type Typist } from '../typist'
import type { SceneInput } from '../types'
import {
  QUERY_LIBRARY,
  tokenizeSql,
  type ChartKind,
  type QueryColumn,
  type QueryRow,
  type QuerySpec
} from './queryData'

export interface QueryResultView {
  queryId: string
  title: string
  chartType: ChartKind
  chartTitle: string
  chartUnit: string
  execMs: number
  columns: readonly QueryColumn[]
  rows: readonly QueryRow[]
  maxValue: number
  peakLabel: string
  peakDisplay: string
  avgDisplay: string
  avgRatio: number
}

export interface RecentQueryEntry {
  title: string
  rows: number
  execMs: number
}

export interface TokenizedSqlLine {
  text: string
  tokens: readonly Token[]
}

const PROGRESS_MS = 520
const ROW_REVEAL_START_MS = 280
const ROW_REVEAL_SPAN_MS = 780
const CHART_GROW_START_MS = 320
const CHART_GROW_SPAN_MS = 1480
const RUN_TOTAL_MS = CHART_GROW_START_MS + CHART_GROW_SPAN_MS

function shuffleOrder(count: number, rand: () => number, avoidFirst?: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = order[i]
    order[i] = order[j]
    order[j] = tmp
  }
  if (avoidFirst !== undefined && order.length > 1 && order[0] === avoidFirst) {
    const swapIdx = 1 + Math.floor(rand() * (order.length - 1))
    const tmp = order[0]
    order[0] = order[swapIdx]
    order[swapIdx] = tmp
  }
  return order
}

function formatAvg(value: number, unit: string): string {
  const formatted = value >= 100 ? Math.round(value).toLocaleString('en-US') : value.toFixed(1)
  return unit === '%' ? `${formatted}%` : unit === 'k' ? `${formatted}k` : `${formatted} ${unit}`
}

function buildResultView(spec: QuerySpec): QueryResultView {
  const columns = spec.columns
  const rows = spec.rows

  let maxVal = 0
  let peakRow = rows[0]
  let sum = 0
  for (const r of rows) {
    sum += r.value
    if (r.value > maxVal) {
      maxVal = r.value
      peakRow = r
    }
  }
  const avg = rows.length > 0 ? sum / rows.length : 0
  const execMs = spec.execMs

  return {
    queryId: spec.id,
    title: spec.title,
    chartType: spec.chartType,
    chartTitle: spec.chartTitle,
    chartUnit: spec.chartUnit,
    execMs,
    columns,
    rows,
    maxValue: maxVal > 0 ? maxVal : 1,
    peakLabel: peakRow?.label ?? '—',
    peakDisplay: peakRow?.cells[spec.metricColIndex] ?? '—',
    avgDisplay: formatAvg(avg, spec.chartUnit),
    avgRatio: maxVal > 0 ? clamp(avg / maxVal) : 0
  }
}

export interface QueryModel {
  readonly suggestion: string
  readonly acceptance: number
  readonly activeQuery: QuerySpec
  readonly editorText: string
  readonly editorLines: readonly TokenizedSqlLine[]
  readonly caretLine: number
  readonly caretCol: number
  readonly editorComplete: boolean
  readonly executedCurrent: boolean
  readonly result: QueryResultView
  readonly resultStale: boolean
  readonly dimProgress: number
  readonly running: boolean
  readonly progressBar: number
  readonly rowReveal: number
  readonly chartGrow: number
  readonly keyPulse: number
  readonly recentQueries: readonly RecentQueryEntry[]
  readonly activeTables: ReadonlySet<string>
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
}

export function createQueryModel(seed: number): QueryModel {
  const rand = seededRandom(seed ^ 0x51554552)
  let order = shuffleOrder(QUERY_LIBRARY.length, rand)
  let cursor = 0

  const tokenCache = new Map<string, readonly Token[]>()
  const cachedSqlTokens = (line: string): readonly Token[] => {
    const hit = tokenCache.get(line)
    if (hit) return hit
    if (tokenCache.size > 600) tokenCache.clear()
    const tokens = tokenizeSql(line)
    tokenCache.set(line, tokens)
    return tokens
  }

  let activeQuery = QUERY_LIBRARY[order[cursor]]
  let typist: Typist = createTypist([activeQuery.sql])
  let activeTables = new Set<string>(activeQuery.tables)
  let executedCurrent = false

  // İlk açılışta ekran boş kalmasın diye önceki sorgunun soluk sonucu hazır durur.
  const initialPrevSpec = QUERY_LIBRARY[order[order.length - 1]]
  let result: QueryResultView = buildResultView(initialPrevSpec)
  let resultStale = true
  let dimProgress = 1

  let acceptance = 0
  let running = false
  let runElapsedMs = 0
  let progressBar = 0
  let rowReveal = 1
  let chartGrow = 1
  let keyPulse = 0

  const recentQueries: RecentQueryEntry[] = [
    {
      title: initialPrevSpec.title,
      rows: initialPrevSpec.rows.length,
      execMs: initialPrevSpec.execMs
    },
    {
      title: QUERY_LIBRARY[order[Math.max(0, order.length - 2)]].title,
      rows: QUERY_LIBRARY[order[Math.max(0, order.length - 2)]].rows.length,
      execMs: QUERY_LIBRARY[order[Math.max(0, order.length - 2)]].execMs
    },
    {
      title: QUERY_LIBRARY[order[Math.max(0, order.length - 3)]].title,
      rows: QUERY_LIBRARY[order[Math.max(0, order.length - 3)]].rows.length,
      execMs: QUERY_LIBRARY[order[Math.max(0, order.length - 3)]].execMs
    }
  ]

  let editorLines: TokenizedSqlLine[] = []
  let caretLine = 0
  let caretCol = 0

  function rebuildEditor(): void {
    const raw = typist.text
    const split = raw.split('\n')
    editorLines = split.map((line) => ({ text: line, tokens: cachedSqlTokens(line) }))
    const before = Array.from(raw).slice(0, typist.caret).join('')
    const beforeLines = before.split('\n')
    caretLine = Math.max(0, beforeLines.length - 1)
    caretCol = Array.from(beforeLines[caretLine] ?? '').length
  }

  function loadNextQuery(): void {
    const prevIdx = order[cursor]
    cursor += 1
    if (cursor >= order.length) {
      order = shuffleOrder(QUERY_LIBRARY.length, rand, prevIdx)
      cursor = 0
    }
    activeQuery = QUERY_LIBRARY[order[cursor]]
    typist = createTypist([activeQuery.sql])
    activeTables = new Set<string>(activeQuery.tables)
    executedCurrent = false
    rebuildEditor()
  }

  function runQuery(): void {
    result = buildResultView(activeQuery)
    resultStale = false
    executedCurrent = true
    running = true
    runElapsedMs = 0
    progressBar = 0.05
    rowReveal = 0
    chartGrow = 0
    recentQueries.unshift({ title: result.title, rows: result.rows.length, execMs: result.execMs })
    if (recentQueries.length > 4) recentQueries.length = 4
  }

  rebuildEditor()

  return {
    get suggestion() { return Array.from(activeQuery.sql).slice(typist.caret).join('').split('\n')[0] },
    get acceptance() { return acceptance },
    get activeQuery() { return activeQuery },
    get editorText() { return typist.text },
    get editorLines() { return editorLines },
    get caretLine() { return caretLine },
    get caretCol() { return caretCol },
    get editorComplete() { return typist.complete },
    get executedCurrent() { return executedCurrent },
    get result() { return result },
    get resultStale() { return resultStale },
    get dimProgress() { return dimProgress },
    get running() { return running },
    get progressBar() { return progressBar },
    get rowReveal() { return rowReveal },
    get chartGrow() { return chartGrow },
    get keyPulse() { return keyPulse },
    get recentQueries() { return recentQueries },
    get activeTables() { return activeTables },

    input(kind) {
      if (acceptance > 0) {
        acceptance = 0
        runQuery()
      }
      if (kind === 'enter') {
        if (executedCurrent || running) return
        if (!typist.complete) {
          while (!typist.complete) typist.input('char')
          rebuildEditor()
          acceptance = 1
        } else runQuery()
        return
      }

      if (kind === 'backspace') {
        running = false
        progressBar = 0
        rowReveal = 1
        chartGrow = 1
        if (executedCurrent) {
          executedCurrent = false
          resultStale = true
        }
        typist.input('backspace')
        keyPulse = 1
        rebuildEditor()
        return
      }

      // Önceki sorgu çalıştırıldıysa veya tamamen bittiyse sıradaki sorguya geç;
      // mevcut sonuç soluk halde ekranda kalır.
      if (executedCurrent || typist.complete) {
        if (running) {
          running = false
          progressBar = 0
          rowReveal = 1
          chartGrow = 1
        }
        resultStale = true
        loadNextQuery()
      }

      typist.input(kind)
      keyPulse = 1
      rebuildEditor()
    },

    step(dtMs) {
      if (dtMs <= 0) return

      if (keyPulse > 0) {
        keyPulse = Math.max(0, keyPulse - dtMs / 260)
      }

      if (acceptance > 0) {
        acceptance = Math.max(0, acceptance - dtMs / 250)
        if (acceptance < 0.000001) {
          acceptance = 0
          runQuery()
        }
        return
      }
      const targetDim = resultStale ? 1 : 0
      if (dimProgress !== targetDim) {
        const delta = dtMs / 300
        if (dimProgress < targetDim) dimProgress = Math.min(targetDim, dimProgress + delta)
        else dimProgress = Math.max(targetDim, dimProgress - delta)
      }

      if (running) {
        runElapsedMs += dtMs
        if (runElapsedMs <= PROGRESS_MS) {
          progressBar = easeInOutCubic(runElapsedMs / PROGRESS_MS)
        } else {
          progressBar = 0
        }

        if (runElapsedMs >= ROW_REVEAL_START_MS) {
          rowReveal = easeOutCubic((runElapsedMs - ROW_REVEAL_START_MS) / ROW_REVEAL_SPAN_MS)
        }
        if (runElapsedMs >= CHART_GROW_START_MS) {
          chartGrow = easeOutCubic((runElapsedMs - CHART_GROW_START_MS) / CHART_GROW_SPAN_MS)
        }

        if (runElapsedMs >= RUN_TOTAL_MS) {
          running = false
          runElapsedMs = RUN_TOTAL_MS
          progressBar = 0
          rowReveal = 1
          chartGrow = 1
        }
      }
    },

    isMoving() {
      if (acceptance > 0 || running || keyPulse > 0) return true
      const targetDim = resultStale ? 1 : 0
      if (dimProgress !== targetDim) return true
      return false
    }
  }
}
