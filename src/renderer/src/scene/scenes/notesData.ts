import { seededRandom } from '../theme'

export interface NoteCluster {
  readonly id: number
  readonly name: string
  readonly folder: string
  readonly dot: string
  readonly hub: string
  readonly tagBg: string
  readonly tagText: string
  readonly cx: number
  readonly cy: number
}

export interface NoteSeed {
  readonly id: number
  readonly title: string
  readonly cluster: number
  readonly tags: readonly string[]
  readonly summary: string
  readonly hub: boolean
}

/** 6 küme: düşük doygunluklu, koyu arka planla uyumlu tonlar. */
export const NOTE_CLUSTERS: readonly NoteCluster[] = [
  { id: 0, name: 'Systems', folder: 'systems', dot: '#617eb0', hub: '#7aa7ff', tagBg: 'rgba(122, 167, 255, 0.12)', tagText: '#8eb5ff', cx: -445, cy: -250 },
  { id: 1, name: 'Storage', folder: 'storage', dot: '#537e62', hub: '#7cc98f', tagBg: 'rgba(124, 201, 143, 0.12)', tagText: '#8fd1a0', cx: 405, cy: -245 },
  { id: 2, name: 'Protocol', folder: 'protocol', dot: '#766494', hub: '#b59ae6', tagBg: 'rgba(196, 155, 255, 0.12)', tagText: '#bfa2f2', cx: -460, cy: 135 },
  { id: 3, name: 'Runtime', folder: 'runtime', dot: '#947849', hub: '#d4ab62', tagBg: 'rgba(224, 179, 92, 0.12)', tagText: '#e0bc77', cx: 10, cy: -95 },
  { id: 4, name: 'Interface', folder: 'interface', dot: '#5d7a8a', hub: '#89b0c7', tagBg: 'rgba(137, 176, 199, 0.12)', tagText: '#9bc1d6', cx: 435, cy: 120 },
  { id: 5, name: 'Ops', folder: 'ops', dot: '#73777c', hub: '#a4a9b0', tagBg: 'rgba(169, 171, 172, 0.12)', tagText: '#b5b8ba', cx: -25, cy: 220 }
]

interface ClusterCatalog {
  readonly cluster: number
  readonly defaultTags: readonly string[]
  readonly hubs: readonly string[]
  readonly regular: readonly string[]
  readonly leaves: readonly string[]
}

const CATALOG: readonly ClusterCatalog[] = [
  {
    cluster: 0,
    defaultTags: ['#systems', '#kernel'],
    hubs: ['Event Loop', 'Task Scheduler', 'Memory Arena', 'IPC Bus'],
    regular: [
      'Work Stealing', 'Lock-Free Queue', 'Backpressure', 'Signal Mask',
      'Thread Pool', 'Ring Buffer', 'Timer Wheel', 'Process Tree',
      'Zero-Copy Pipe', 'Watchdog'
    ],
    leaves: [
      'Affinity Pin', 'Epoch Guard', 'Wake Coalesce', 'Futex Wait',
      'Stack Guard', 'Slab Alloc', 'Pipe Buffer', 'IO Uring',
      'Poll Batch', 'Tick Drift', 'Core Dump'
    ]
  },
  {
    cluster: 1,
    defaultTags: ['#storage', '#durability'],
    hubs: ['Write-Ahead Log', 'Page Cache', 'LSM Tree', 'Snapshot Store'],
    regular: [
      'Compaction', 'Bloom Filter', 'Checkpoint Queue', 'Segment Cache',
      'B-Tree Split', 'Manifest File', 'Fsync Batch', 'Checksum Frame',
      'Index Block', 'Tombstone GC'
    ],
    leaves: [
      'Disk Scheduler', 'Dirty Pages', 'Write Stall', 'SSTable Footer',
      'Prefix Delta', 'Direct IO', 'Block Align', 'CRC32 Cast',
      'Extent Map', 'Log Replay', 'Cold Tier'
    ]
  },
  {
    cluster: 2,
    defaultTags: ['#protocol', '#network'],
    hubs: ['Frame Codec', 'Mux Stream', 'Session State', 'RPC Router'],
    regular: [
      'Flow Control', 'Handshake', 'Retry Policy', 'Header Table',
      'Keepalive Ping', 'Backoff Jitter', 'Wire Schema', 'Graceful Drain',
      'Window Size', 'Codec Version'
    ],
    leaves: [
      'MTU Probe', 'Packet Order', 'Auth Nonce', 'Lease Token',
      'Idle Timeout', 'Close Frame', 'Delta Encode', 'Varint Pack',
      'Error Code', 'Stream Reset'
    ]
  },
  {
    cluster: 3,
    defaultTags: ['#runtime', '#compiler'],
    hubs: ['AST Pipeline', 'Bytecode VM', 'Module Graph', 'GC Collector'],
    regular: [
      'Inline Cache', 'Source Map', 'Scope Tree', 'Type Narrowing',
      'Hot Reload', 'Constant Fold', 'Stack Frame', 'Heap Snapshot',
      'Escape Check', 'Dead Code'
    ],
    leaves: [
      'Shape Table', 'Lexical Env', 'Import Cycle', 'Write Barrier',
      'Weak Ref', 'Deopt Guard', 'String Intern', 'Byte Offset',
      'Token Span', 'Thunk Cache'
    ]
  },
  {
    cluster: 4,
    defaultTags: ['#interface', '#canvas'],
    hubs: ['Layout Engine', 'Hit Testing', 'Render Queue', 'Focus Ring'],
    regular: [
      'Viewport Pan', 'Dirty Rect', 'Glyph Atlas', 'Input Latch',
      'Scroll Physics', 'Clip Mask', 'Z-Index Stack', 'Pointer Trail',
      'Theme Tokens', 'Keymap Tree'
    ],
    leaves: [
      'Subpixel Snap', 'Frame Budget', 'DPI Scale', 'Text Wrap',
      'Caret Blink', 'Hover Intent', 'Drag Spring', 'Color Ramp',
      'Safe Insets', 'Paint Cache'
    ]
  },
  {
    cluster: 5,
    defaultTags: ['#ops', '#telemetry'],
    hubs: ['Trace Span', 'Metric Ring', 'Release Gate', 'Health Probe'],
    regular: [
      'Alert Budget', 'Canary Roll', 'Audit Trail', 'Crash Report',
      'Config Diff', 'Log Sampler', 'Rate Limit', 'Chaos Fault',
      'Boot Time', 'Soak Test'
    ],
    leaves: [
      'P99 Latency', 'Cold Start', 'Error Budget', 'Feature Flag',
      'Rollout Step', 'Flame Graph', 'Heap Profile', 'Build Hash',
      'Disk Quota', 'Retry Storm'
    ]
  }
]

const CROSS_LINKS: readonly [string, string][] = [
  ['Event Loop', 'Render Queue'],
  ['Event Loop', 'Mux Stream'],
  ['Task Scheduler', 'Bytecode VM'],
  ['Task Scheduler', 'Compaction'],
  ['Memory Arena', 'Page Cache'],
  ['Memory Arena', 'GC Collector'],
  ['IPC Bus', 'Frame Codec'],
  ['IPC Bus', 'Input Latch'],
  ['Ring Buffer', 'Metric Ring'],
  ['Backpressure', 'Flow Control'],
  ['Write-Ahead Log', 'Audit Trail'],
  ['Page Cache', 'Glyph Atlas'],
  ['Snapshot Store', 'Heap Snapshot'],
  ['Checkpoint Queue', 'Release Gate'],
  ['Fsync Batch', 'P99 Latency'],
  ['Frame Codec', 'Wire Schema'],
  ['Mux Stream', 'Trace Span'],
  ['RPC Router', 'Rate Limit'],
  ['Retry Policy', 'Retry Storm'],
  ['Graceful Drain', 'Canary Roll'],
  ['AST Pipeline', 'Keymap Tree'],
  ['Module Graph', 'Hot Reload'],
  ['Source Map', 'Crash Report'],
  ['GC Collector', 'Frame Budget'],
  ['Layout Engine', 'Viewport Pan'],
  ['Render Queue', 'Trace Span'],
  ['Focus Ring', 'Keymap Tree'],
  ['Dirty Rect', 'Paint Cache'],
  ['Trace Span', 'Flame Graph'],
  ['Metric Ring', 'Alert Budget'],
  ['Health Probe', 'Watchdog'],
  ['Soak Test', 'Memory Arena']
]

/** Başlangıç not listesini ve bağlantı indekslerini deterministik üretir. */
export function buildInitialGraphData(seed: number): {
  notes: NoteSeed[]
  edges: [number, number][]
} {
  const rng = seededRandom(seed ^ 0x41c64e6d)
  const notes: NoteSeed[] = []
  const byTitle = new Map<string, number>()

  for (const cat of CATALOG) {
    const add = (title: string, hub: boolean, summary: string): void => {
      const id = notes.length
      byTitle.set(title, id)
      notes.push({
        id,
        title,
        cluster: cat.cluster,
        tags: [...cat.defaultTags, `#${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`].slice(0, 3),
        summary,
        hub
      })
    }
    for (const t of cat.hubs) add(t, true, `Core index for ${t.toLowerCase()} invariants and failure modes.`)
    for (const t of cat.regular) add(t, false, `Design notes and tuning bounds for ${t.toLowerCase()}.`)
    for (const t of cat.leaves) add(t, false, `Field measurements and edge cases around ${t.toLowerCase()}.`)
  }

  const edgeSet = new Set<string>()
  const edges: [number, number][] = []
  const connect = (a: number, b: number): void => {
    if (a === b || a < 0 || b < 0) return
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    const key = `${lo}:${hi}`
    if (edgeSet.has(key)) return
    edgeSet.add(key)
    edges.push([lo, hi])
  }

  for (const cat of CATALOG) {
    const hubs = cat.hubs.map((t) => byTitle.get(t)!)
    const regs = cat.regular.map((t) => byTitle.get(t)!)
    const leaves = cat.leaves.map((t) => byTitle.get(t)!)

    for (let i = 0; i < hubs.length; i++) {
      connect(hubs[i], hubs[(i + 1) % hubs.length])
      if (i + 2 < hubs.length && rng() < 0.65) connect(hubs[i], hubs[i + 2])
    }
    for (let i = 0; i < regs.length; i++) {
      const h1 = hubs[i % hubs.length]
      const h2 = hubs[(i + 1 + Math.floor(rng() * (hubs.length - 1))) % hubs.length]
      connect(regs[i], h1)
      if (rng() < 0.62) connect(regs[i], h2)
      if (i > 0 && rng() < 0.42) connect(regs[i], regs[i - 1])
    }
    for (let i = 0; i < leaves.length; i++) {
      const parent = regs[i % regs.length]
      connect(leaves[i], parent)
      if (rng() < 0.35) {
        const second = rng() < 0.5 ? hubs[Math.floor(rng() * hubs.length)] : regs[(i + 3) % regs.length]
        connect(leaves[i], second)
      }
    }
  }

  for (const [aTitle, bTitle] of CROSS_LINKS) {
    const a = byTitle.get(aTitle)
    const b = byTitle.get(bTitle)
    if (a !== undefined && b !== undefined) connect(a, b)
  }

  return { notes, edges }
}

/** Diziyi deterministik karıştırır. */
export function shuffleSeeded<T>(items: readonly T[], seed: number): T[] {
  const out = items.slice()
  const rng = seededRandom(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}
