import { MORE_CODE_SCENARIOS } from './codeDataMore'
import { EXTRA_CODE_SCENARIOS } from './codeDataExtra'
import { MODULE_CODE_SCENARIOS } from './codeDataModules'
import { SYSTEM_CODE_SCENARIOS } from './codeDataSystems'

/** Kod sahnesi için kurgusal dosyalar, düzenleme blokları ve kontrol listeleri. */

export interface CodeTreeItem {
  depth: number
  name: string
  dir?: boolean
  initialStatus?: 'M' | 'A'
}

export interface CodeFileSpec {
  name: string
  path: string
  baseLines: readonly string[]
}

export interface CodeHunkSpec {
  pane: 0 | 1
  /** baseLines içindeki başlangıç satırı; üstten alta sıralı olmak zorunda değil. */
  anchorLine: number
  removedCount: number
  /** Typist ile karakter karakter yazılacak yeni kod bloğu. */
  added: string
  label: string
}

export interface CodeCheckSpec {
  name: string
  command: string
  result: string
  durationMs: number
}

export interface CodeScenario {
  id: string
  title: string
  branch: string
  tree: readonly CodeTreeItem[]
  files: readonly [CodeFileSpec, CodeFileSpec]
  hunks: readonly CodeHunkSpec[]
  checks: readonly CodeCheckSpec[]
}

export const CODE_SCENARIOS: readonly CodeScenario[] = [
  {
    id: 'token-rotation',
    title: 'Token rotation',
    branch: 'feat/token-rotation',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'api', dir: true },
      { depth: 2, name: 'middleware.ts', initialStatus: 'M' },
      { depth: 2, name: 'routes.ts' },
      { depth: 1, name: 'auth', dir: true },
      { depth: 2, name: 'keyStore.ts', initialStatus: 'M' },
      { depth: 2, name: 'session.ts', initialStatus: 'M' },
      { depth: 2, name: 'session.test.ts', initialStatus: 'A' },
      { depth: 1, name: 'db', dir: true },
      { depth: 2, name: 'migrations.ts' },
      { depth: 2, name: 'pool.ts' },
      { depth: 1, name: 'lib', dir: true },
      { depth: 2, name: 'clock.ts' },
      { depth: 2, name: 'result.ts' },
      { depth: 0, name: 'package.json' },
      { depth: 0, name: 'tsconfig.json' }
    ],
    files: [
      {
        name: 'session.ts',
        path: 'src/auth/session.ts',
        baseLines: [
          "import { randomBytes } from 'node:crypto'",
          "import type { KeyStore, StoredKey } from './keyStore'",
          '',
          'const ACCESS_TTL_MS = 15 * 60 * 1000',
          '',
          'export class SessionService {',
          '  constructor(private readonly keys: KeyStore) {}',
          '',
          '  async issue(userId: string): Promise<Session> {',
          "    const token = randomBytes(32).toString('base64url')",
          '    const familyId = randomBytes(12).toString(\'hex\')',
          '    await this.keys.insert({',
          '      token,',
          '      userId,',
          '      familyId,',
          '      expiresAt: Date.now() + ACCESS_TTL_MS',
          '    })',
          '    return { refresh: token, ttl: ACCESS_TTL_MS }',
          '  }',
          '',
          '  async refresh(token: string): Promise<Session> {',
          '    return this.keys.find(token)',
          '  }',
          '',
          '  async revoke(familyId: string): Promise<void> {',
          '    await this.keys.revokeFamily(familyId)',
          '  }',
          '',
          '  private isExpired(key: StoredKey): boolean {',
          '    return key.expiresAt < Date.now()',
          '  }',
          '}'
        ]
      },
      {
        name: 'session.test.ts',
        path: 'src/auth/session.test.ts',
        baseLines: [
          "import { beforeEach, describe, expect, it } from 'vitest'",
          "import { MemoryKeyStore } from './keyStore'",
          "import { SessionService } from './session'",
          '',
          "describe('SessionService', () => {",
          '  let keys: MemoryKeyStore',
          '  let service: SessionService',
          '',
          '  beforeEach(() => {',
          '    keys = new MemoryKeyStore()',
          '    service = new SessionService(keys)',
          '  })',
          '',
          "  it('issues an initial refresh token', async () => {",
          "    const session = await service.issue('usr_01')",
          '    expect(session.refresh.length).toBeGreaterThan(24)',
          '  })',
          '',
          "  it('revokes a token family on sign out', async () => {",
          '    const seed = await keys.seed()',
          '    await service.revoke(seed.familyId)',
          '    expect(keys.active(seed.familyId)).toHaveLength(0)',
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 20,
        removedCount: 3,
        label: 'guard refresh rotation',
        added: [
          '  async refresh(token: string): Promise<Session> {',
          '    const current = await this.keys.find(token)',
          '    if (!current || this.isExpired(current)) {',
          "      throw new SessionError('expired')",
          '    }',
          '    // Rotated token appearing again indicates a leak',
          '    if (current.rotatedAt && this.isReused(current)) {',
          '      await this.keys.revokeFamily(current.familyId)',
          "      throw new SessionError('reused')",
          '    }',
          '    return this.rotate(current)',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 17,
        removedCount: 0,
        label: 'add rotation spec',
        added: [
          '',
          "  it('issues a fresh token on refresh', async () => {",
          '    const first = await keys.seed()',
          '    const next = await service.refresh(first.token)',
          '    expect(next.refresh).not.toBe(first.token)',
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 4,
        removedCount: 0,
        label: 'add rotation constants',
        added: [
          'const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000',
          'const REUSE_GRACE_MS = 10_000'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 30,
        removedCount: 0,
        label: 'add rotate & reuse check',
        added: [
          '',
          '  private async rotate(current: StoredKey): Promise<Session> {',
          "    const next = randomBytes(32).toString('base64url')",
          '    await this.keys.transaction(async (tx) => {',
          '      await tx.markRotated(current.id, Date.now())',
          '      await tx.insert({',
          '        token: next,',
          '        familyId: current.familyId,',
          '        expiresAt: Date.now() + REFRESH_TTL_MS',
          '      })',
          '    })',
          '    return { refresh: next, ttl: ACCESS_TTL_MS }',
          '  }',
          '',
          '  private isReused(key: StoredKey): boolean {',
          '    return Date.now() - key.rotatedAt > REUSE_GRACE_MS',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 23,
        removedCount: 0,
        label: 'test reuse revocation',
        added: [
          '',
          "  it('revokes family on rotated token reuse', async () => {",
          '    const first = await keys.seed({ rotatedAt: 1 })',
          '    await expect(service.refresh(first.token))',
          "      .rejects.toThrow('reused')",
          '    expect(keys.active(first.familyId)).toHaveLength(0)',
          '  })'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 780 },
      { name: 'vitest', command: 'auth/session.test.ts', result: '18 passed', durationMs: 1120 },
      { name: 'lint', command: 'eslint src/auth', result: 'clean', durationMs: 560 }
    ]
  },
  {
    id: 'queue-backpressure',
    title: 'Queue backpressure',
    branch: 'fix/queue-backpressure',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'queue', dir: true },
      { depth: 2, name: 'pool.test.ts' },
      { depth: 2, name: 'ringBuffer.ts', initialStatus: 'A' },
      { depth: 2, name: 'scheduler.ts', initialStatus: 'M' },
      { depth: 2, name: 'workerPool.ts', initialStatus: 'M' },
      { depth: 1, name: 'metrics', dir: true },
      { depth: 2, name: 'counters.ts', initialStatus: 'M' },
      { depth: 2, name: 'tracing.ts' },
      { depth: 1, name: 'transport', dir: true },
      { depth: 2, name: 'http.ts' },
      { depth: 2, name: 'socket.ts' },
      { depth: 0, name: 'bench', dir: true },
      { depth: 1, name: 'throughput.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'workerPool.ts',
        path: 'src/queue/workerPool.ts',
        baseLines: [
          "import { RingBuffer } from './ringBuffer'",
          "import { metrics } from '../metrics/counters'",
          '',
          'export interface PoolOptions {',
          '  concurrency: number',
          '  highWaterMark: number',
          '}',
          '',
          'export class WorkerPool<T> {',
          '  private running = 0',
          '  private readonly queue: Job<T>[] = []',
          '',
          '  constructor(private readonly options: PoolOptions) {}',
          '',
          '  async submit(job: Job<T>): Promise<void> {',
          '    this.queue.push(job)',
          '    this.drain()',
          '  }',
          '',
          '  private drain(): void {',
          '    while (this.running < this.options.concurrency) {',
          '      const job = this.queue.shift()',
          '      if (!job) return',
          '      this.running += 1',
          '      void this.run(job)',
          '    }',
          '  }',
          '',
          '  private async run(job: Job<T>): Promise<void> {',
          '    try {',
          '      await job.execute()',
          '    } finally {',
          '      this.running -= 1',
          '      this.drain()',
          '    }',
          '  }',
          '}'
        ]
      },
      {
        name: 'ringBuffer.ts',
        path: 'src/queue/ringBuffer.ts',
        baseLines: [
          'export class RingBuffer<T> {',
          '  private readonly slots: (T | undefined)[]',
          '  private head = 0',
          '  private length = 0',
          '',
          '  constructor(private readonly capacity: number) {',
          '    this.slots = new Array(capacity)',
          '  }',
          '',
          '  get size(): number {',
          '    return this.length',
          '  }',
          '',
          '  isFull(): boolean {',
          '    return this.length === this.capacity',
          '  }',
          '',
          '  peek(): T | undefined {',
          '    return this.length === 0 ? undefined : this.slots[this.head]',
          '  }',
          '}'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 14,
        removedCount: 4,
        label: 'pause producers when full',
        added: [
          '  async submit(job: Job<T>): Promise<void> {',
          '    // Hold producer instead of growing memory unbounded',
          '    while (this.queue.isFull()) {',
          "      metrics.increment('pool.blocked')",
          '      await new Promise<void>((resolve) => {',
          '        this.waiters.push(resolve)',
          '      })',
          '    }',
          '    this.queue.push(job)',
          '    this.drain()',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 16,
        removedCount: 0,
        label: 'add push and shift',
        added: [
          '',
          '  push(value: T): boolean {',
          '    if (this.isFull()) return false',
          '    const tail = (this.head + this.length) % this.capacity',
          '    this.slots[tail] = value',
          '    this.length += 1',
          '    return true',
          '  }',
          '',
          '  shift(): T | undefined {',
          '    if (this.length === 0) return undefined',
          '    const value = this.slots[this.head]',
          '    this.slots[this.head] = undefined',
          '    this.head = (this.head + 1) % this.capacity',
          '    this.length -= 1',
          '    return value',
          '  }'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 10,
        removedCount: 3,
        label: 'swap array for ring buffer',
        added: [
          '  private readonly queue: RingBuffer<Job<T>>',
          '  private readonly waiters: (() => void)[] = []',
          '',
          '  constructor(private readonly options: PoolOptions) {',
          '    this.queue = new RingBuffer(options.highWaterMark)',
          '  }'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 28,
        removedCount: 8,
        label: 'wake waiter and record timing',
        added: [
          '  private async run(job: Job<T>): Promise<void> {',
          '    const startedAt = performance.now()',
          '    try {',
          '      await job.execute()',
          '    } finally {',
          '      this.running -= 1',
          "      metrics.timing('pool.job', performance.now() - startedAt)",
          '      this.waiters.shift()?.()',
          '      this.drain()',
          '    }',
          '  }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 690 },
      { name: 'vitest', command: 'queue/pool.test.ts', result: '24 passed', durationMs: 1180 },
      { name: 'benchmark', command: 'bench 10k jobs', result: 'p99 4.2 ms', durationMs: 680 }
    ]
  },
  ...MORE_CODE_SCENARIOS,
  ...EXTRA_CODE_SCENARIOS,
  ...MODULE_CODE_SCENARIOS,
  ...SYSTEM_CODE_SCENARIOS
]
