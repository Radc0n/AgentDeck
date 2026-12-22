import { describe, expect, it } from 'vitest'
import type {
  TmAgentState,
  TmAgentView,
  TmBoardFile,
  TmRunState,
  TmRunView,
  TmTurnSpan
} from '../../shared/tmBoard'
import type { Project } from './global'
import {
  AGENT_TAB_CAP,
  agentTabKey,
  agentTabName,
  buildGantt,
  buildLanes,
  buildTicks,
  currentWave,
  decideAutoOpen,
  formatDuration,
  formatRelativeTime,
  lastActionLine,
  pickRun,
  projectIdForRepo,
  runsForProject,
  stripEphemeralTerminals,
  verdictStamp
} from './tmBoardModel'

const T0 = Date.parse('2026-01-05T10:00:00Z')
const iso = (offsetSec: number): string => new Date(T0 + offsetSec * 1000).toISOString()

function agent(name: string, state: TmAgentState, extra: Partial<TmAgentView> = {}): TmAgentView {
  return {
    name,
    unitIds: [],
    state,
    lost: false,
    treeUnchanged: false,
    status:
      state === 'queued'
        ? null
        : {
            name,
            status: state === 'running' ? 'RUNNING' : 'SUCCESS',
            result: state === 'done' ? 'DONE' : '-',
            session: '-',
            ctx: null,
            secs: null,
            note: '-',
            head: 'synthetic',
            backend: 'claude',
            model: 'opus',
            turn: 1
          },
    verdict: 'none',
    verdictInfo: null,
    turns: [],
    lastAction: null,
    backend: null,
    model: null,
    ...extra
  }
}

function run(
  runId: string,
  repo: string,
  state: TmRunState,
  agents: TmAgentView[],
  extra: Partial<TmRunView> = {}
): TmRunView {
  return {
    runId,
    state,
    registry: {
      version: 1,
      run_id: runId,
      title: `Run ${runId}`,
      repo,
      run_dir: `/tmp/${runId}`,
      plan_file: null,
      started_at: iso(0),
      ended_at: state === 'finished' ? iso(600) : null,
      claude_config_dir: '/tmp/cfg'
    },
    board: null,
    agents,
    summary: null,
    stats: {
      agents: agents.length,
      byState: { queued: 0, running: 0, done: 0, partial: 0, blocked: 0, failed: 0 },
      verdictOk: 0,
      verdictReject: 0,
      turns: 0,
      agentSecs: 0,
      wallSecs: 0
    },
    lastActivityAt: null,
    ...extra
  }
}

function span(turn: number, start: number | null, end: number | null, extra: Partial<TmTurnSpan> = {}): TmTurnSpan {
  return {
    turn,
    startedAt: start === null ? null : iso(start),
    endedAt: end === null ? null : iso(end),
    lost: false,
    backend: 'claude',
    model: 'opus',
    session: '-',
    status: end === null ? null : 'SUCCESS',
    result: end === null ? null : 'DONE',
    ctx: null,
    secs: end === null || start === null ? null : end - start,
    ...extra
  }
}

const projects: Pick<Project, 'id' | 'path'>[] = [
  { id: 'root', path: '/work' },
  { id: 'app', path: '/work/app/' },
  { id: 'appx', path: '/work/appx' }
]

describe('projectIdForRepo', () => {
  it('eşit yol veya kapsayan en uzun yol kazanır', () => {
    expect(projectIdForRepo('/work/app', projects)).toBe('app')
    expect(projectIdForRepo('/work/app/sub/pkg', projects)).toBe('app')
    expect(projectIdForRepo('/work/other', projects)).toBe('root')
  })

  it('önek ama alt klasör olmayan yolu eşlemez', () => {
    expect(projectIdForRepo('/work/appx', projects)).toBe('appx')
    expect(projectIdForRepo('/workshop', projects)).toBeNull()
  })

  it('runsForProject yalnızca o projenin run’larını döndürür', () => {
    const runs = [run('a-20260105', '/work/app', 'active', []), run('b-20260105', '/work/x', 'active', [])]
    expect(runsForProject(runs, projects, 'app').map((item) => item.runId)).toEqual(['a-20260105'])
  })
})

describe('pickRun', () => {
  const older = run('old-20260104', '/work/app', 'active', [], {
    registry: { ...run('x', '/', 'active', []).registry, run_id: 'old-20260104', started_at: iso(-3600) }
  })
  const newerFinished = run('new-20260105', '/work/app', 'finished', [])

  it('en yeni aktif run’ı seçer', () => {
    expect(pickRun([newerFinished, older])?.runId).toBe('old-20260104')
  })

  it('geçerli seçim önceliklidir, geçersiz seçim yok sayılır', () => {
    expect(pickRun([newerFinished, older], 'new-20260105')?.runId).toBe('new-20260105')
    expect(pickRun([newerFinished, older], 'gone-20260101')?.runId).toBe('old-20260104')
  })

  it('aktif yoksa en yeni run, hiç yoksa null', () => {
    expect(pickRun([newerFinished])?.runId).toBe('new-20260105')
    expect(pickRun([])).toBeNull()
  })
})

describe('buildLanes / currentWave', () => {
  const board: TmBoardFile = {
    version: 1,
    title: 'Sentetik',
    goal: 'test',
    waves: [
      { id: 'W0', label: 'Dalga 0', units: ['U0', 'U1'] },
      { id: 'W1', label: 'Son', units: ['U2', 'U3'] }
    ],
    units: [
      { id: 'U0', agent: 'scout', title: 'Tara' },
      { id: 'U1', agent: 'scout', title: 'Haritala' },
      { id: 'U2', agent: 'api', title: 'API' },
      { id: 'U3', agent: 'ui', title: 'UI' },
      { id: 'U4', agent: 'docs', title: 'Belgeler' }
    ]
  }

  it('dalga başına şerit, ajan başına tek kart; plansız birim ve ek ajan sona', () => {
    const lanes = buildLanes(
      run('r-20260105', '/work/app', 'active', [
        agent('scout', 'done'),
        agent('api', 'running'),
        agent('ui', 'queued'),
        agent('docs', 'queued'),
        agent('gate', 'done')
      ], { board })
    )
    expect(lanes.map((lane) => [lane.id, lane.label, lane.kind])).toEqual([
      ['W0', 'Dalga 0', 'wave'],
      ['W1', 'Son', 'wave'],
      ['-', 'Planlanmamış', 'wave'],
      ['+', 'Ek ajanlar', 'extra']
    ])
    expect(lanes[0].cards).toHaveLength(1)
    expect(lanes[0].cards[0].units.map((unit) => unit.id)).toEqual(['U0', 'U1'])
    expect(lanes[1].cards.map((card) => card.agent.name)).toEqual(['api', 'ui'])
    expect(lanes[3].cards.map((card) => card.agent.name)).toEqual(['gate'])
  })

  it('board yoksa tüm ajanlar tek "Ajanlar" dalgasında', () => {
    const lanes = buildLanes(run('r-20260105', '/w', 'active', [agent('a', 'running')]))
    expect(lanes).toHaveLength(1)
    expect(lanes[0]).toMatchObject({ label: 'Ajanlar', kind: 'wave' })
  })

  it('güncel dalga: bitmemiş ajanı olan ilk dalga; ek şerit sayılmaz', () => {
    const agents = [agent('scout', 'done'), agent('api', 'running'), agent('ui', 'queued'), agent('docs', 'done'), agent('gate', 'running')]
    const lanes = buildLanes(run('r-20260105', '/w', 'active', agents, { board }))
    expect(currentWave(lanes)).toEqual({ index: 2, total: 3 })
  })

  it('hepsi bittiyse son dalga', () => {
    const agents = ['scout', 'api', 'ui', 'docs'].map((name) => agent(name, 'failed'))
    const lanes = buildLanes(run('r-20260105', '/w', 'finished', agents, { board }))
    expect(currentWave(lanes)).toEqual({ index: 3, total: 3 })
  })
})

describe('verdictStamp / lastActionLine', () => {
  it('ok, reject, kontrol bekliyor', () => {
    expect(verdictStamp(agent('a', 'done', { verdict: 'ok' }))).toBe('ok')
    expect(verdictStamp(agent('a', 'failed', { verdict: 'reject' }))).toBe('reject')
    expect(verdictStamp(agent('a', 'partial'))).toBe('pending')
    expect(verdictStamp(agent('a', 'done'))).toBe('pending')
    expect(verdictStamp(agent('a', 'running'))).toBeNull()
    expect(verdictStamp(agent('a', 'failed'))).toBeNull()
  })

  it('son eylem satırı veya "-"', () => {
    const withAction = agent('a', 'running', {
      lastAction: { kind: 'tool', tool: 'Edit', text: 'Edit src/x.ts', at: iso(0), source: 'claude-transcript' }
    })
    expect(lastActionLine(withAction, T0 + 12_000)).toBe('Edit src/x.ts · 12 sn önce')
    expect(lastActionLine(agent('a', 'running'), T0)).toBe('-')
  })
})

describe('formatRelativeTime / formatDuration', () => {
  it('Türkçe göreli zaman', () => {
    expect(formatRelativeTime(T0, T0 + 2_000)).toBe('az önce')
    expect(formatRelativeTime(T0, T0 - 5_000)).toBe('az önce')
    expect(formatRelativeTime(iso(0), T0 + 12_000)).toBe('12 sn önce')
    expect(formatRelativeTime(T0, T0 + 3 * 60_000 + 59_000)).toBe('3 dk önce')
    expect(formatRelativeTime(T0, T0 + 2 * 3_600_000)).toBe('2 sa önce')
    expect(formatRelativeTime(T0, T0 + 50 * 3_600_000)).toBe('2 gün önce')
    expect(formatRelativeTime(null, T0)).toBeNull()
    expect(formatRelativeTime('bozuk', T0)).toBeNull()
  })

  it('süre metni', () => {
    expect(formatDuration(45)).toBe('45 sn')
    expect(formatDuration(425)).toBe('7 dk 5 sn')
    expect(formatDuration(25 * 60 + 3)).toBe('25 dk')
    expect(formatDuration(3600 + 240)).toBe('1 sa 4 dk')
    expect(formatDuration(7200)).toBe('2 sa')
  })
})

describe('buildGantt', () => {
  it('bitmiş run: ölçek run başı → bitiş, çubuklar % konumda', () => {
    const r = run('g-20260105', '/w', 'finished', [
      agent('a', 'done', { turns: [span(1, 0, 300)] }),
      agent('b', 'done', { turns: [span(1, 300, 600)] })
    ])
    const model = buildGantt(r, T0 + 10_000_000)
    expect(model.startMs).toBe(T0)
    expect(model.endMs).toBe(T0 + 600_000)
    expect(model.nowPct).toBeNull()
    expect(model.rows[0].bars[0]).toMatchObject({ leftPct: 0, widthPct: 50, tone: 'done' })
    expect(model.rows[1].bars[0]).toMatchObject({ leftPct: 50, widthPct: 50, tone: 'done' })
  })

  it('aktif run: açık tur şimdiye uzar, şimdi çizgisi sonda', () => {
    const r = run('g-20260105', '/w', 'active', [
      agent('a', 'running', { turns: [span(1, 100, null)] })
    ])
    const model = buildGantt(r, T0 + 400_000)
    expect(model.endMs).toBe(T0 + 400_000)
    expect(model.nowPct).toBe(100)
    const bar = model.rows[0].bars[0]
    expect(bar.tone).toBe('running')
    expect(bar.leftPct).toBeCloseTo(25)
    expect(bar.widthPct).toBeCloseTo(75)
  })

  it('kayıp tur taranır ve sonraki tur başlangıcında biter', () => {
    const r = run('g-20260105', '/w', 'active', [
      agent('a', 'done', {
        turns: [span(1, 0, null, { lost: true }), span(2, 200, 400)]
      })
    ])
    const model = buildGantt(r, T0 + 400_000)
    const [lost, second] = model.rows[0].bars
    expect(lost.tone).toBe('lost')
    expect(lost.widthPct).toBeCloseTo(50)
    expect(second.tone).toBe('done')
  })

  it('başlangıcı bilinmeyen tur çizilmez; başarısız tur kırmızı tonda', () => {
    const r = run('g-20260105', '/w', 'finished', [
      agent('a', 'failed', {
        turns: [span(1, null, 100), span(2, 100, 200, { status: 'TIMEOUT', result: '-' })]
      })
    ])
    const bars = buildGantt(r, T0).rows[0].bars
    expect(bars).toHaveLength(1)
    expect(bars[0]).toMatchObject({ turn: 2, tone: 'failed' })
  })

  it('çok kısa aralık en az 1 dakikaya genişler', () => {
    const r = run('g-20260105', '/w', 'finished', [agent('a', 'done', { turns: [span(1, 0, 5)] })], {
      registry: { ...run('x', '/', 'finished', []).registry, ended_at: iso(5) }
    })
    const model = buildGantt(r, T0)
    expect(model.endMs - model.startMs).toBe(60_000)
  })

  it('çok uzun aralıkta (90 gün) da 3–5 etiket, sırasıyla ve 0–100 arası', () => {
    const ticks = buildTicks(T0, T0 + 90 * 86_400_000)
    expect(ticks.length).toBeGreaterThanOrEqual(3)
    expect(ticks.length).toBeLessThanOrEqual(5)
    for (let index = 1; index < ticks.length; index++) {
      expect(ticks[index].pct).toBeGreaterThan(ticks[index - 1].pct)
    }
    expect(ticks[0].pct).toBeGreaterThanOrEqual(0)
    expect(ticks[ticks.length - 1].pct).toBeLessThanOrEqual(100)
  })

  it('normal aralıklarda adım adım üretimle aynı etiketler', () => {
    const steps = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800].map(
      (seconds) => seconds * 1000
    )
    const reference = (startMs: number, endMs: number): number[] | null => {
      const offsetMs = -new Date(startMs).getTimezoneOffset() * 60_000
      for (const step of steps) {
        const first = Math.ceil((startMs + offsetMs) / step) * step - offsetMs
        const times: number[] = []
        for (let t = first; t <= endMs && times.length <= 6; t += step) {
          times.push(t)
        }
        if (times.length >= 3 && times.length <= 5) {
          return times
        }
      }
      return null
    }
    for (const [startSec, minutes] of [[0, 1], [17, 4], [33, 10], [125, 37], [0, 90], [61, 300], [7, 1440]]) {
      const startMs = T0 + startSec * 1000
      const endMs = startMs + minutes * 60_000
      const expected = reference(startMs, endMs)
      const ticks = buildTicks(startMs, endMs)
      expect(expected).not.toBeNull()
      expect(ticks.map((tick) => tick.pct)).toEqual(
        (expected ?? []).map((t) => ((t - startMs) / (endMs - startMs)) * 100)
      )
    }
  })

  it('eksen 3–5 etiket üretir, yüzdeler 0–100 arası', () => {
    for (const minutes of [1, 4, 10, 37, 90, 300, 1440, 90 * 1440]) {
      const ticks = buildTicks(T0, T0 + minutes * 60_000)
      expect(ticks.length).toBeGreaterThanOrEqual(3)
      expect(ticks.length).toBeLessThanOrEqual(5)
      for (const tick of ticks) {
        expect(tick.pct).toBeGreaterThanOrEqual(0)
        expect(tick.pct).toBeLessThanOrEqual(100)
      }
    }
  })
})

describe('ajan sekmeleri', () => {
  it('sekme adı model, yoksa birim modeli, yoksa backend', () => {
    expect(agentTabName(agent('api', 'running', { model: 'opus' }))).toBe('api · opus')
    expect(agentTabName(agent('api', 'queued'), [{ id: 'U', agent: 'api', model: 'sonnet' }])).toBe(
      'api · sonnet'
    )
    expect(agentTabName(agent('api', 'running', { backend: 'codex' }))).toBe('api · codex')
    expect(agentTabName(agent('api', 'queued'))).toBe('api')
  })

  it('aktif run’da durumu olan ajanları açar; sırada olanı ve açılmışı atlar', () => {
    const runs = [
      run('r-20260105', '/work/app', 'active', [
        agent('a', 'running'),
        agent('b', 'done'),
        agent('c', 'queued')
      ])
    ]
    const opened = new Set([agentTabKey('r-20260105', 'b')])
    expect(decideAutoOpen(runs, projects, opened)).toEqual([
      { runId: 'r-20260105', agent: 'a', projectId: 'app' }
    ])
  })

  it('bitmiş/bayat ya da projesiz run için açmaz', () => {
    const runs = [
      run('f-20260105', '/work/app', 'finished', [agent('a', 'done')]),
      run('s-20260105', '/work/app', 'stale', [agent('a', 'done')]),
      run('n-20260105', '/elsewhere', 'active', [agent('a', 'running')])
    ]
    expect(decideAutoOpen(runs, projects, new Set())).toEqual([])
  })

  it('run başına sınır: daha önce açılanlar (kapatılanlar dahil) sayılır', () => {
    const agents = Array.from({ length: 12 }, (_, index) => agent(`a${index}`, 'running'))
    const runs = [run('r-20260105', '/work/app', 'active', agents)]
    expect(decideAutoOpen(runs, projects, new Set())).toHaveLength(AGENT_TAB_CAP)
    const opened = new Set(['a0', 'a1', 'a2'].map((name) => agentTabKey('r-20260105', name)))
    const next = decideAutoOpen(runs, projects, opened)
    expect(next).toHaveLength(AGENT_TAB_CAP - 3)
    expect(next[0].agent).toBe('a3')
  })
})

describe('stripEphemeralTerminals', () => {
  it('geçici sekmeleri ayıklar, diğer projeleri aynen bırakır', () => {
    const base = { name: 'p', savedCommands: [], path: '/p' }
    const plain = { id: 'p1', ...base, terminals: [{ id: 't1', name: 'Shell', profile: 'shell' as const, cwd: '/p', order: 0 }] }
    const mixed = {
      id: 'p2',
      ...base,
      terminals: [
        { id: 't2', name: 'Claude', profile: 'claude' as const, cwd: '/p', order: 0 },
        { id: 't3', name: 'api · opus', profile: 'shell' as const, cwd: '/p', order: 1, ephemeral: true }
      ]
    }
    const result = stripEphemeralTerminals([plain, mixed])
    expect(result[0]).toBe(plain)
    expect(result[1].terminals.map((terminal) => terminal.id)).toEqual(['t2'])
    expect(mixed.terminals).toHaveLength(2)
  })
})
