import type { CodeScenario } from './codeData'

/** Kod sahnesi için ek kurgusal dosya senaryoları (bölüm 3). */
export const EXTRA_CODE_SCENARIOS: readonly CodeScenario[] = [
  {
    id: 'webhook-dispatcher',
    title: 'Webhook retry backoff',
    branch: 'feat/webhook-backoff',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'webhooks', dir: true },
      { depth: 2, name: 'dispatcher.ts', initialStatus: 'M' },
      { depth: 2, name: 'dispatcher.test.ts', initialStatus: 'M' },
      { depth: 2, name: 'signer.ts' },
      { depth: 2, name: 'targets.ts' },
      { depth: 1, name: 'queue', dir: true },
      { depth: 2, name: 'deadLetter.ts', initialStatus: 'M' },
      { depth: 2, name: 'retry.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'dispatcher.ts',
        path: 'src/webhooks/dispatcher.ts',
        baseLines: [
          "import { signPayload } from './signer'",
          "import type { DeadLetterQueue } from '../queue/deadLetter'",
          '',
          'const MAX_ATTEMPTS = 5',
          'const BASE_DELAY_MS = 1_500',
          '',
          'export class WebhookDispatcher {',
          '  constructor(',
          '    private readonly transport: HttpClient,',
          '    private readonly dlq: DeadLetterQueue',
          '  ) {}',
          '',
          '  async deliver(event: DeliveryJob): Promise<DeliveryResult> {',
          '    const signature = signPayload(event.secret, event.body)',
          '    const res = await this.transport.post(event.url, {',
          '      body: event.body,',
          "      headers: { 'x-hook-sig': signature }",
          '    })',
          '    if (res.status >= 200 && res.status < 300) {',
          "      return { state: 'delivered', status: res.status }",
          '    }',
          "    return { state: 'failed', status: res.status }",
          '  }',
          '',
          '  private isRetryable(status: number): boolean {',
          '    return status === 429 || status >= 500',
          '  }',
          '}'
        ]
      },
      {
        name: 'dispatcher.test.ts',
        path: 'src/webhooks/dispatcher.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { WebhookDispatcher } from './dispatcher'",
          '',
          "describe('WebhookDispatcher', () => {",
          "  it('marks 2xx responses as delivered', async () => {",
          '    const client = fakeClient(200)',
          '    const dispatcher = new WebhookDispatcher(client, fakeDlq())',
          '    const res = await dispatcher.deliver(sampleJob())',
          "    expect(res.state).toBe('delivered')",
          '  })',
          '',
          "  it('signs every outbound payload', async () => {",
          '    const client = fakeClient(202)',
          '    const dispatcher = new WebhookDispatcher(client, fakeDlq())',
          '    await dispatcher.deliver(sampleJob())',
          "    expect(client.lastHeaders['x-hook-sig']).toBeTruthy()",
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 21,
        removedCount: 1,
        label: 'schedule retry or route to dlq',
        added: [
          '    if (this.isRetryable(res.status) && event.attempt < MAX_ATTEMPTS) {',
          '      const delayMs = this.backoffMs(event.attempt)',
          "      return { state: 'retry', status: res.status, delayMs }",
          '    }',
          '    await this.dlq.push({ jobId: event.id, status: res.status })',
          "    return { state: 'dead_letter', status: res.status }"
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 17,
        removedCount: 0,
        label: 'test 503 retry scheduling',
        added: [
          '',
          "  it('schedules exponential retry on 503', async () => {",
          '    const hook = new WebhookDispatcher(fakeClient(503), fakeDlq())',
          '    const res = await hook.deliver(sampleJob({ attempt: 2 }))',
          "    expect(res.state).toBe('retry')",
          '    expect(res.delayMs).toBeGreaterThanOrEqual(6_000)',
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 5,
        removedCount: 0,
        label: 'cap max backoff delay',
        added: 'const MAX_DELAY_MS = 60_000'
      },
      {
        pane: 0,
        anchorLine: 26,
        removedCount: 0,
        label: 'add jittered backoff calculation',
        added: [
          '',
          '  private backoffMs(attempt: number): number {',
          '    const raw = BASE_DELAY_MS * 2 ** attempt',
          '    const capped = Math.min(MAX_DELAY_MS, raw)',
          '    return Math.round(capped * (0.85 + Math.random() * 0.3))',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 10,
        removedCount: 0,
        label: 'test dead-letter routing',
        added: [
          '',
          "  it('moves exhausted jobs to dead letter', async () => {",
          '    const dlq = fakeDlq()',
          '    const hook = new WebhookDispatcher(fakeClient(500), dlq)',
          '    const res = await hook.deliver(sampleJob({ attempt: 5 }))',
          "    expect(res.state).toBe('dead_letter')",
          '    expect(dlq.items).toHaveLength(1)',
          '  })'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 710 },
      { name: 'vitest', command: 'webhooks/dispatcher.test.ts', result: '16 passed', durationMs: 1080 },
      { name: 'lint', command: 'eslint src/webhooks', result: 'clean', durationMs: 540 }
    ]
  },
  {
    id: 'cache-stampede',
    title: 'Cache stampede guard',
    branch: 'perf/singleflight-cache',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'cache', dir: true },
      { depth: 2, name: 'lru.ts' },
      { depth: 2, name: 'singleflight.ts', initialStatus: 'M' },
      { depth: 2, name: 'singleflight.test.ts', initialStatus: 'A' },
      { depth: 1, name: 'catalog', dir: true },
      { depth: 2, name: 'loader.ts', initialStatus: 'M' },
      { depth: 2, name: 'pricing.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'singleflight.ts',
        path: 'src/cache/singleflight.ts',
        baseLines: [
          'export interface CacheEntry<T> {',
          '  value: T',
          '  expiresAt: number',
          '}',
          '',
          'export class CoalescingCache<T> {',
          '  private readonly entries = new Map<string, CacheEntry<T>>()',
          '',
          '  constructor(private readonly ttlMs: number) {}',
          '',
          '  async getOrLoad(key: string, load: () => Promise<T>): Promise<T> {',
          '    const cached = this.entries.get(key)',
          '    if (cached && cached.expiresAt > Date.now()) {',
          '      return cached.value',
          '    }',
          '    const value = await load()',
          '    const expiresAt = Date.now() + this.ttlMs',
          '    this.entries.set(key, { value, expiresAt })',
          '    return value',
          '  }',
          '',
          '  invalidate(key: string): void {',
          '    this.entries.delete(key)',
          '  }',
          '}'
        ]
      },
      {
        name: 'singleflight.test.ts',
        path: 'src/cache/singleflight.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { CoalescingCache } from './singleflight'",
          '',
          "describe('CoalescingCache', () => {",
          "  it('serves cached values without reloading', async () => {",
          '    let loads = 0',
          '    const cache = new CoalescingCache<string>(5_000)',
          "    const load = async () => { loads += 1; return 'ok' }",
          "    const first = await cache.getOrLoad('sku_1', load)",
          "    const second = await cache.getOrLoad('sku_1', load)",
          '    expect(first).toBe(second)',
          '    expect(loads).toBe(1)',
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 15,
        removedCount: 3,
        label: 'deduplicate inflight loads',
        added: [
          '    const pending = this.inflight.get(key)',
          '    if (pending) return pending',
          '    const task = this.fetchAndStore(key, load)',
          '    this.inflight.set(key, task)',
          '    return task'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 12,
        removedCount: 0,
        label: 'verify concurrent coalescing',
        added: [
          '',
          "  it('coalesces concurrent misses into one fetch', async () => {",
          '    let loads = 0',
          '    const cache = new CoalescingCache<number>(5_000)',
          '    const load = async () => { loads += 1; return 42 }',
          '    const all = await Promise.all([',
          "      cache.getOrLoad('k', load),",
          "      cache.getOrLoad('k', load)",
          '    ])',
          '    expect(all).toEqual([42, 42])',
          '    expect(loads).toBe(1)',
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 7,
        removedCount: 0,
        label: 'add inflight map',
        added: '  private readonly inflight = new Map<string, Promise<T>>()'
      },
      {
        pane: 0,
        anchorLine: 22,
        removedCount: 0,
        label: 'clear inflight in finally',
        added: [
          '',
          '  private async fetchAndStore(',
          '    key: string,',
          '    load: () => Promise<T>',
          '  ): Promise<T> {',
          '    try {',
          '      const value = await load()',
          '      const expiresAt = Date.now() + this.ttlMs',
          '      this.entries.set(key, { value, expiresAt })',
          '      return value',
          '    } finally {',
          '      this.inflight.delete(key)',
          '    }',
          '  }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 650 },
      { name: 'vitest', command: 'cache/singleflight.test.ts', result: '14 passed', durationMs: 960 },
      { name: 'lint', command: 'eslint src/cache', result: 'clean', durationMs: 490 }
    ]
  }
]
