import type { CodeScenario } from './codeData'

/** Kod sahnesi için ek kurgusal dosya senaryoları (bölüm 2). */
export const MORE_CODE_SCENARIOS: readonly CodeScenario[] = [
  {
    id: 'incremental-index',
    title: 'Incremental search index',
    branch: 'perf/incremental-index',
    tree: [
      { depth: 0, name: 'packages', dir: true },
      { depth: 1, name: 'search', dir: true },
      { depth: 2, name: 'index.test.ts', initialStatus: 'A' },
      { depth: 2, name: 'invertedIndex.ts', initialStatus: 'M' },
      { depth: 2, name: 'planner.ts' },
      { depth: 2, name: 'ranking.ts', initialStatus: 'M' },
      { depth: 2, name: 'tokenizer.ts' },
      { depth: 1, name: 'storage', dir: true },
      { depth: 2, name: 'segment.ts' },
      { depth: 2, name: 'wal.ts' },
      { depth: 1, name: 'server', dir: true },
      { depth: 2, name: 'handler.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'invertedIndex.ts',
        path: 'packages/search/invertedIndex.ts',
        baseLines: [
          "import { tokenize } from './tokenizer'",
          '',
          'type Postings = Map<number, number>',
          '',
          'export class InvertedIndex {',
          '  private readonly terms = new Map<string, Postings>()',
          '',
          '  rebuild(all: Document[]): void {',
          '    this.terms.clear()',
          '    all.forEach((doc) => this.add(doc))',
          '  }',
          '',
          '  search(query: string, limit = 20): Hit[] {',
          '    const scores = new Map<number, number>()',
          '    for (const term of tokenize(query)) {',
          '      const postings = this.terms.get(term)',
          '      if (!postings) continue',
          '      for (const [id, count] of postings) {',
          '        scores.set(id, (scores.get(id) ?? 0) + count)',
          '      }',
          '    }',
          '    return [...scores]',
          '      .sort((a, b) => b[1] - a[1])',
          '      .slice(0, limit)',
          '      .map(([id, score]) => ({ id, score }))',
          '  }',
          '',
          '  private postings(term: string): Postings {',
          '    const found = this.terms.get(term) ?? new Map()',
          '    this.terms.set(term, found)',
          '    return found',
          '  }',
          '}'
        ]
      },
      {
        name: 'index.test.ts',
        path: 'packages/search/index.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { InvertedIndex } from './invertedIndex'",
          '',
          "describe('InvertedIndex', () => {",
          "  it('returns empty array for unknown terms', () => {",
          '    const index = new InvertedIndex()',
          "    expect(index.search('missing')).toEqual([])",
          '  })',
          '',
          "  it('limits result count to requested size', () => {",
          '    const index = new InvertedIndex()',
          "    index.upsert({ id: 1, body: 'queue worker' })",
          "    index.upsert({ id: 2, body: 'queue retry' })",
          "    expect(index.search('queue', 1)).toHaveLength(1)",
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 7,
        removedCount: 4,
        label: 'replace rebuild with upsert',
        added: [
          '  upsert(doc: Document): void {',
          '    const next = tokenize(doc.body)',
          '    const previous = this.documents.get(doc.id) ?? []',
          '    // Only touch postings for terms that changed',
          '    for (const term of difference(previous, next)) {',
          '      this.detach(term, doc.id)',
          '    }',
          '    for (const [term, count] of frequencies(next)) {',
          '      this.postings(term).set(doc.id, count)',
          '    }',
          '    this.documents.set(doc.id, next)',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 14,
        removedCount: 0,
        label: 'test stale term eviction',
        added: [
          '',
          "  it('drops stale terms on document update', () => {",
          '    const index = new InvertedIndex()',
          "    index.upsert({ id: 1, body: 'old segment' })",
          "    index.upsert({ id: 1, body: 'fresh segment' })",
          "    expect(index.search('old')).toEqual([])",
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 6,
        removedCount: 0,
        label: 'track document terms map',
        added: '  private readonly documents = new Map<number, string[]>()'
      },
      {
        pane: 0,
        anchorLine: 17,
        removedCount: 3,
        label: 'apply idf term weighting',
        added: [
          '      const weight = Math.log(1 + this.documents.size / postings.size)',
          '      for (const [id, count] of postings) {',
          '        scores.set(id, (scores.get(id) ?? 0) + count * weight)',
          '      }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 8,
        removedCount: 0,
        label: 'test rare term ranking',
        added: [
          '',
          "  it('ranks rare terms above common ones', () => {",
          '    const index = new InvertedIndex()',
          "    index.upsert({ id: 1, body: 'fast fast cache' })",
          "    index.upsert({ id: 2, body: 'fast segment' })",
          "    const [first] = index.search('fast segment')",
          '    expect(first.id).toBe(2)',
          '  })'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 740 },
      { name: 'vitest', command: 'search/index.test.ts', result: '31 passed', durationMs: 990 },
      { name: 'profile', command: 'p95 query latency', result: '1.8 ms', durationMs: 620 }
    ]
  },
  {
    id: 'rate-limiter',
    title: 'Sliding window limiter',
    branch: 'feat/sliding-limiter',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'edge', dir: true },
      { depth: 2, name: 'headers.ts' },
      { depth: 2, name: 'limiter.ts', initialStatus: 'M' },
      { depth: 2, name: 'limiter.test.ts', initialStatus: 'M' },
      { depth: 2, name: 'policy.ts' },
      { depth: 1, name: 'store', dir: true },
      { depth: 2, name: 'bucketStore.ts', initialStatus: 'M' },
      { depth: 2, name: 'memoryStore.ts' },
      { depth: 1, name: 'telemetry', dir: true },
      { depth: 2, name: 'events.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'limiter.ts',
        path: 'src/edge/limiter.ts',
        baseLines: [
          "import type { BucketStore } from '../store/bucketStore'",
          '',
          'export interface LimitRule {',
          '  maxRequests: number',
          '  windowMs: number',
          '}',
          '',
          'export class SlidingLimiter {',
          '  constructor(',
          '    private readonly store: BucketStore,',
          '    private readonly rule: LimitRule',
          '  ) {}',
          '',
          '  async check(key: string, now = Date.now()): Promise<LimitDecision> {',
          '    const slot = Math.floor(now / this.rule.windowMs)',
          '    const current = await this.store.increment(key, slot)',
          '    const allowed = current <= this.rule.maxRequests',
          '    return {',
          '      allowed,',
          '      remaining: Math.max(0, this.rule.maxRequests - current),',
          '      retryAfterMs: allowed ? 0 : this.rule.windowMs',
          '    }',
          '  }',
          '',
          '  private slotStart(slot: number): number {',
          '    return slot * this.rule.windowMs',
          '  }',
          '}'
        ]
      },
      {
        name: 'limiter.test.ts',
        path: 'src/edge/limiter.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { MemoryBucketStore } from '../store/memoryStore'",
          "import { SlidingLimiter } from './limiter'",
          '',
          "describe('SlidingLimiter', () => {",
          "  it('allows requests below quota', async () => {",
          '    const store = new MemoryBucketStore()',
          '    const rule = { maxRequests: 10, windowMs: 60_000 }',
          '    const limiter = new SlidingLimiter(store, rule)',
          "    const decision = await limiter.check('tenant_a', 1000)",
          '    expect(decision.allowed).toBe(true)',
          '    expect(decision.remaining).toBe(9)',
          '  })',
          '',
          "  it('rejects once quota is exhausted', async () => {",
          '    const store = new MemoryBucketStore()',
          '    const rule = { maxRequests: 2, windowMs: 60_000 }',
          '    const limiter = new SlidingLimiter(store, rule)',
          "    await limiter.check('tenant_b', 1000)",
          "    await limiter.check('tenant_b', 1200)",
          "    const third = await limiter.check('tenant_b', 1400)",
          '    expect(third.allowed).toBe(false)',
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 15,
        removedCount: 7,
        label: 'blend previous window weight',
        added: [
          '    const elapsed = now - this.slotStart(slot)',
          '    const carry = 1 - elapsed / this.rule.windowMs',
          '    const [prev, current] = await Promise.all([',
          '      this.store.read(key, slot - 1),',
          '      this.store.increment(key, slot)',
          '    ])',
          '    const weighted = Math.ceil(prev * carry) + current',
          '    const allowed = weighted <= this.rule.maxRequests',
          '    return {',
          '      allowed,',
          '      remaining: Math.max(0, this.rule.maxRequests - weighted),',
          '      retryAfterMs: allowed ? 0 : this.rule.windowMs - elapsed',
          '    }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 21,
        removedCount: 0,
        label: 'test boundary burst smoothing',
        added: [
          '',
          "  it('smooths bursts across window boundary', async () => {",
          '    const store = new MemoryBucketStore()',
          '    const rule = { maxRequests: 4, windowMs: 1000 }',
          '    const limiter = new SlidingLimiter(store, rule)',
          '    for (let i = 0; i < 4; i++) {',
          "      await limiter.check('key_1', 900)",
          '    }',
          "    const edge = await limiter.check('key_1', 1100)",
          '    expect(edge.allowed).toBe(false)',
          '    expect(edge.retryAfterMs).toBe(900)',
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 5,
        removedCount: 0,
        label: 'add burst headroom option',
        added: '  burstHeadroom?: number'
      },
      {
        pane: 0,
        anchorLine: 25,
        removedCount: 0,
        label: 'add effective limit helper',
        added: [
          '',
          '  private effectiveLimit(): number {',
          '    return this.rule.maxRequests + (this.rule.burstHeadroom ?? 0)',
          '  }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 640 },
      { name: 'vitest', command: 'edge/limiter.test.ts', result: '19 passed', durationMs: 1040 },
      { name: 'lint', command: 'eslint src/edge', result: 'clean', durationMs: 520 }
    ]
  }
]
