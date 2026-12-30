import { clamp, easeInOutCubic, easeOutCubic, seededRandom } from '../theme'
import { createTypist } from '../typist'
import type { SceneInput } from '../types'
import { CODE_SCENARIOS, type CodeCheckSpec, type CodeScenario } from './codeData'
import {
  buildPaneView,
  createTokenCache,
  emptyPane,
  type HunkRuntime,
  type PaneView
} from './codeView'

export type { LineKind, PaneView, RenderedLine } from './codeView'

export interface CheckRunState {
  spec: CodeCheckSpec
  status: 'queued' | 'running' | 'passed'
  progress: number
}

export interface RecentCheckEntry {
  title: string
  files: string
  summary: string
}

const DRAWER_OPEN_MS = 320
const CHECKS_RUN_MS = 2630
const VERIFY_HOLD_MS = 600
const DRAWER_CLOSE_MS = 550
const CHECKS_TOTAL_MS = DRAWER_OPEN_MS + CHECKS_RUN_MS + VERIFY_HOLD_MS + DRAWER_CLOSE_MS

function shuffleItems(items: readonly number[], rand: () => number, avoidFirst?: number): number[] {
  const order = [...items]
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

export interface CodeModel {
  readonly suggestion: string
  readonly acceptance: number
  readonly scenario: CodeScenario
  readonly focusedPane: 0 | 1
  readonly activeHunkIndex: number
  readonly activeHunkLabel: string
  readonly totalHunks: number
  readonly completedHunks: number
  readonly panes: readonly [PaneView, PaneView]
  readonly verifiedFiles: ReadonlySet<string>
  readonly phase: 'editing' | 'checks'
  readonly drawerProgress: number
  readonly checks: readonly CheckRunState[]
  readonly checksAllPassed: boolean
  readonly recentRuns: readonly RecentCheckEntry[]
  readonly keyPulse: number
  readonly transitionAlpha: number
  readonly totalTypedChars: number
  input(kind: SceneInput): void
  step(dtMs: number): void
  isMoving(): boolean
}

export function createCodeModel(seed: number): CodeModel {
  const rand = seededRandom(seed ^ 0x434f4445)
  const cachedTokens = createTokenCache()
  const allIndices = CODE_SCENARIOS.map((_, idx) => idx)
  const nextHunkByScenario = CODE_SCENARIOS.map(() => 0)
  let order = shuffleItems(allIndices, rand)
  let orderCursor = 0
  let scenarioIndex = order[orderCursor]

  let scenario = CODE_SCENARIOS[scenarioIndex]
  let hunks: HunkRuntime[] = []
  let activeHunkIndex = 0
  let sessionStartHunk = 0
  let verifiedFiles = new Set<string>()
  let phase: 'editing' | 'checks' = 'editing'
  let checkElapsedMs = 0
  let swappedForCheck = false
  let drawerProgress = 0
  let checks: CheckRunState[] = []
  let keyPulse = 0
  let transitionAlpha = 0
  let totalTypedChars = 0
  let acceptance = 0

  const recentRuns: RecentCheckEntry[] = [
    { title: 'Session middleware', files: 'middleware.ts', summary: '14 passed · 0.8s' },
    { title: 'Pool healthcheck', files: 'scheduler.ts', summary: '21 passed · 1.1s' },
    { title: 'Search tokenizer', files: 'tokenizer.ts', summary: '19 passed · 0.6s' }
  ]

  const scrollLines: [number, number] = [0, 0]
  const targetLines: [number, number] = [0, 0]
  let paneViews: [PaneView, PaneView] = [emptyPane(), emptyPane()]

  const makeChecks = (sc: CodeScenario): CheckRunState[] =>
    sc.checks.map((spec) => ({ spec, status: 'queued', progress: 0 }))

  function rebuildViews(snapScroll = false): void {
    paneViews = [
      buildPaneView(scenario.files[0], 0, hunks, scrollLines[0], targetLines[0], cachedTokens),
      buildPaneView(scenario.files[1], 1, hunks, scrollLines[1], targetLines[1], cachedTokens)
    ]
    const active = hunks[activeHunkIndex]
    if (active) {
      const paneIdx = active.spec.pane
      const view = paneViews[paneIdx]
      const focusLine = view.caretLine ?? active.spec.anchorLine
      targetLines[paneIdx] = Math.max(0, focusLine - 8)
      if (snapScroll) {
        scrollLines[0] = Math.max(0, (paneViews[0].caretLine ?? 0) - 8)
        scrollLines[1] = Math.max(0, (paneViews[1].caretLine ?? 0) - 8)
        targetLines[0] = scrollLines[0]
        targetLines[1] = scrollLines[1]
      }
    }
    paneViews[0].scrollLine = scrollLines[0]
    paneViews[0].targetLine = targetLines[0]
    paneViews[1].scrollLine = scrollLines[1]
    paneViews[1].targetLine = targetLines[1]
  }

  function loadScenario(next: CodeScenario, startHunkIndex: number, snapScroll: boolean): void {
    scenario = next
    sessionStartHunk = startHunkIndex
    hunks = scenario.hunks.map((spec, idx) => {
      const typist = createTypist([spec.added])
      let typedKeys = 0
      if (idx < startHunkIndex) {
        while (!typist.complete) {
          typist.input('char')
          typedKeys += 1
        }
      }
      return {
        spec,
        typist,
        state: idx < startHunkIndex ? 'done' : idx === startHunkIndex ? 'active' : 'pending',
        typedKeys
      }
    })
    activeHunkIndex = startHunkIndex
    verifiedFiles = new Set<string>()
    checks = makeChecks(scenario)
    rebuildViews(snapScroll)
    if (!snapScroll) {
      scrollLines[0] = targetLines[0]
      scrollLines[1] = targetLines[1]
      paneViews[0].scrollLine = scrollLines[0]
      paneViews[1].scrollLine = scrollLines[1]
      transitionAlpha = 1
    }
  }

  function advanceScenario(snapScroll: boolean): void {
    const leavingIndex = scenarioIndex
    const current = hunks[activeHunkIndex]
    const completedUpTo = current?.typist.complete ? activeHunkIndex + 1 : activeHunkIndex
    nextHunkByScenario[leavingIndex] = Math.max(nextHunkByScenario[leavingIndex], completedUpTo)

    orderCursor += 1
    while (
      orderCursor < order.length &&
      nextHunkByScenario[order[orderCursor]] >= CODE_SCENARIOS[order[orderCursor]].hunks.length
    ) {
      orderCursor += 1
    }

    if (orderCursor >= order.length) {
      let remaining = allIndices.filter(
        (idx) => nextHunkByScenario[idx] < CODE_SCENARIOS[idx].hunks.length
      )
      if (remaining.length === 0) {
        nextHunkByScenario.fill(0)
        remaining = allIndices
      }
      order = shuffleItems(remaining, rand, leavingIndex)
      orderCursor = 0
    }

    scenarioIndex = order[orderCursor]
    loadScenario(CODE_SCENARIOS[scenarioIndex], nextHunkByScenario[scenarioIndex], snapScroll)
  }

  function commitVerifiedScenario(): void {
    if (swappedForCheck) return
    verifiedFiles.add(scenario.files[0].name)
    verifiedFiles.add(scenario.files[1].name)
    const testCheck = scenario.checks[1] ?? scenario.checks[0]
    const totalSec = (
      scenario.checks.reduce((sum, c) => sum + c.durationMs, 0) / 1000
    ).toFixed(1)
    recentRuns.unshift({
      title: scenario.title,
      files: `${scenario.files[0].name}, ${scenario.files[1].name}`,
      summary: `${testCheck.result} · ${totalSec}s`
    })
    if (recentRuns.length > 4) recentRuns.length = 4
  }

  function finishChecksImmediately(): void {
    if (phase !== 'checks') return
    if (!swappedForCheck) {
      commitVerifiedScenario()
      advanceScenario(false)
      swappedForCheck = true
    }
    phase = 'editing'
    checkElapsedMs = 0
    drawerProgress = 0
    checks = makeChecks(scenario)
  }

  loadScenario(scenario, 0, true)

  return {
    get suggestion() {
      const h = hunks[activeHunkIndex]
      return h ? Array.from(h.spec.added).slice(h.typist.caret).join('').split('\n')[0] : ''
    },
    get acceptance() { return acceptance },
    get scenario() { return scenario },
    get focusedPane() { return hunks[activeHunkIndex]?.spec.pane ?? 0 },
    get activeHunkIndex() { return activeHunkIndex },
    get activeHunkLabel() { return hunks[activeHunkIndex]?.spec.label ?? '' },
    get totalHunks() { return hunks.length },
    get completedHunks() { return hunks.filter((h) => h.state === 'done').length },
    get panes() { return paneViews },
    get verifiedFiles() { return verifiedFiles },
    get phase() { return phase },
    get drawerProgress() { return drawerProgress },
    get checks() { return checks },
    get checksAllPassed() { return checks.length > 0 && checks.every((c) => c.status === 'passed') },
    get recentRuns() { return recentRuns },
    get keyPulse() { return keyPulse },
    get transitionAlpha() { return transitionAlpha },
    get totalTypedChars() { return totalTypedChars },

    input(kind) {
      if (acceptance > 0) {
        acceptance = 0
        phase = 'checks'
        checkElapsedMs = 0
        swappedForCheck = false
        drawerProgress = 0.04
        checks = makeChecks(scenario)
      }
      if (kind === 'enter') {
        if (phase === 'checks') return
        const current = hunks[activeHunkIndex]
        if (current && !current.typist.complete) {
          while (!current.typist.complete) {
            current.typist.input('char')
            current.typedKeys += 1
          }
          rebuildViews(false)
          acceptance = 1
          return
        }
        phase = 'checks'
        checkElapsedMs = 0
        swappedForCheck = false
        drawerProgress = 0.04
        checks = makeChecks(scenario)
        return
      }

      if (phase === 'checks') {
        if (kind === 'backspace') {
          phase = 'editing'
          drawerProgress = 0
          checks = makeChecks(scenario)
        } else finishChecksImmediately()
      }

      let current = hunks[activeHunkIndex]
      if (!current) return

      if (kind === 'backspace') {
        if (current.typedKeys === 0 && activeHunkIndex === sessionStartHunk) return
        if (current.typedKeys === 0 && activeHunkIndex > sessionStartHunk) {
          current.state = 'pending'
          activeHunkIndex -= 1
          current = hunks[activeHunkIndex]
          current.state = 'active'
        }
        current.typist.input('backspace')
        current.typedKeys = Math.max(0, current.typedKeys - 1)
        keyPulse = 1
        rebuildViews(false)
        return
      }

      if (current.typist.complete) {
        if (activeHunkIndex + 1 < hunks.length) {
          current.state = 'done'
          activeHunkIndex += 1
          current = hunks[activeHunkIndex]
          current.state = 'active'
        } else {
          commitVerifiedScenario()
          advanceScenario(false)
          current = hunks[activeHunkIndex]
        }
      }

      current.typist.input(kind)
      current.typedKeys += 1
      totalTypedChars += 1
      keyPulse = 1

      if (current.typist.complete && activeHunkIndex + 1 < hunks.length) {
        current.state = 'done'
        activeHunkIndex += 1
        hunks[activeHunkIndex].state = 'active'
      }

      rebuildViews(false)
    },

    step(dtMs) {
      if (dtMs <= 0) return
      if (keyPulse > 0) keyPulse = Math.max(0, keyPulse - dtMs / 260)
      if (transitionAlpha > 0) transitionAlpha = Math.max(0, transitionAlpha - dtMs / 320)

      const alpha = 1 - Math.exp(-dtMs / 120)
      for (const idx of [0, 1] as const) {
        const diff = targetLines[idx] - scrollLines[idx]
        scrollLines[idx] = Math.abs(diff) < 0.02 ? targetLines[idx] : scrollLines[idx] + diff * alpha
        paneViews[idx].scrollLine = scrollLines[idx]
      }

      if (acceptance > 0) {
        acceptance = Math.max(0, acceptance - dtMs / 250)
        if (acceptance < 0.000001) {
          acceptance = 0
          phase = 'checks'
          checkElapsedMs = 0
          swappedForCheck = false
          drawerProgress = 0.04
          checks = makeChecks(scenario)
        }
        return
      }
      if (phase !== 'checks') return
      checkElapsedMs += dtMs
      if (checkElapsedMs <= DRAWER_OPEN_MS) {
        drawerProgress = easeOutCubic(checkElapsedMs / DRAWER_OPEN_MS)
      } else if (checkElapsedMs <= DRAWER_OPEN_MS + CHECKS_RUN_MS) {
        drawerProgress = 1
        const runT = checkElapsedMs - DRAWER_OPEN_MS
        const totalDur = scenario.checks.reduce((sum, c) => sum + c.durationMs, 0)
        let cursor = 0
        for (const check of checks) {
          const slice = (check.spec.durationMs / totalDur) * CHECKS_RUN_MS
          if (runT <= cursor) {
            check.status = 'queued'
            check.progress = 0
          } else if (runT < cursor + slice) {
            check.status = 'running'
            check.progress = clamp((runT - cursor) / slice)
          } else {
            check.status = 'passed'
            check.progress = 1
          }
          cursor += slice
        }
      } else if (checkElapsedMs <= DRAWER_OPEN_MS + CHECKS_RUN_MS + VERIFY_HOLD_MS) {
        drawerProgress = 1
        for (const check of checks) {
          check.status = 'passed'
          check.progress = 1
        }
        verifiedFiles.add(scenario.files[0].name)
        verifiedFiles.add(scenario.files[1].name)
      } else if (checkElapsedMs < CHECKS_TOTAL_MS) {
        if (!swappedForCheck) {
          commitVerifiedScenario()
          advanceScenario(false)
          swappedForCheck = true
        }
        const closeT =
          (checkElapsedMs - (DRAWER_OPEN_MS + CHECKS_RUN_MS + VERIFY_HOLD_MS)) / DRAWER_CLOSE_MS
        drawerProgress = 1 - easeInOutCubic(closeT)
      } else {
        if (!swappedForCheck) {
          commitVerifiedScenario()
          advanceScenario(false)
          swappedForCheck = true
        }
        phase = 'editing'
        checkElapsedMs = 0
        drawerProgress = 0
        checks = makeChecks(scenario)
      }
    },

    isMoving() {
      if (acceptance > 0 || phase === 'checks' || keyPulse > 0 || transitionAlpha > 0) return true
      return (
        Math.abs(targetLines[0] - scrollLines[0]) >= 0.02 ||
        Math.abs(targetLines[1] - scrollLines[1]) >= 0.02
      )
    }
  }
}
