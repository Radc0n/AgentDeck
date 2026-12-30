import type { CodeScenario } from './codeData'

/** Kod sahnesi için ek TypeScript modül senaryoları (bölüm 4). */
export const MODULE_CODE_SCENARIOS: readonly CodeScenario[] = [
  {
    id: 'cron-expression-parser',
    title: 'Cron range parser',
    branch: 'feat/cron-step-ranges',
    tree: [
      { depth: 0, name: 'packages', dir: true },
      { depth: 1, name: 'cron', dir: true },
      { depth: 2, name: 'matcher.ts' },
      { depth: 2, name: 'nextTick.ts', initialStatus: 'M' },
      { depth: 2, name: 'parser.ts', initialStatus: 'M' },
      { depth: 2, name: 'parser.test.ts', initialStatus: 'M' },
      { depth: 1, name: 'cli', dir: true },
      { depth: 2, name: 'validate.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'parser.ts',
        path: 'packages/cron/parser.ts',
        baseLines: [
          'export interface FieldBounds {',
          '  min: number',
          '  max: number',
          '}',
          '',
          'const MINUTE_BOUNDS: FieldBounds = { min: 0, max: 59 }',
          'const HOUR_BOUNDS: FieldBounds = { min: 0, max: 23 }',
          '',
          'export function parseField(expr: string, bounds: FieldBounds): number[] {',
          '  const values = new Set<number>()',
          "  for (const part of expr.split(',')) {",
          '    const trimmed = part.trim()',
          '    if (!trimmed) continue',
          '    for (const n of parsePart(trimmed, bounds)) {',
          '      values.add(n)',
          '    }',
          '  }',
          '  return [...values].sort((a, b) => a - b)',
          '}',
          '',
          'function parsePart(part: string, bounds: FieldBounds): number[] {',
          "  if (part === '*') {",
          '    return expandRange(bounds.min, bounds.max, 1, bounds)',
          '  }',
          '  const exact = Number(part)',
          '  return [exact]',
          '}',
          '',
          'export function parseSchedule(expr: string): { minutes: number[]; hours: number[] } {',
          '  const [minExpr, hourExpr] = expr.trim().split(/\\s+/)',
          '  return {',
          '    minutes: parseField(minExpr, MINUTE_BOUNDS),',
          '    hours: parseField(hourExpr, HOUR_BOUNDS)',
          '  }',
          '}'
        ]
      },
      {
        name: 'parser.test.ts',
        path: 'packages/cron/parser.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { parseField, parseSchedule } from './parser'",
          '',
          "describe('cron parser', () => {",
          "  it('expands wildcard fields across full bounds', () => {",
          "    const values = parseField('*', { min: 0, max: 5 })",
          '    expect(values).toEqual([0, 1, 2, 3, 4, 5])',
          '  })',
          '',
          "  it('deduplicates comma-separated values', () => {",
          "    const values = parseField('5,15,5,30', { min: 0, max: 59 })",
          '    expect(values).toEqual([5, 15, 30])',
          '  })',
          '',
          "  it('parses minute and hour columns together', () => {",
          "    const sched = parseSchedule('0,30 9')",
          '    expect(sched.minutes).toEqual([0, 30])',
          '    expect(sched.hours).toEqual([9])',
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 20,
        removedCount: 7,
        label: 'support ranges and step intervals',
        added: [
          'function parsePart(part: string, bounds: FieldBounds): number[] {',
          "  const [rangeRaw, stepRaw] = part.split('/')",
          '  const step = stepRaw === undefined ? 1 : Number(stepRaw)',
          '  if (!Number.isInteger(step) || step <= 0) {',
          "    throw new CronParseError('invalid step: ' + part)",
          '  }',
          "  if (rangeRaw === '*') {",
          '    return expandRange(bounds.min, bounds.max, step, bounds)',
          '  }',
          "  const [startRaw, endRaw] = rangeRaw.split('-')",
          '  const start = Number(startRaw)',
          '  const end = endRaw === undefined ? start : Number(endRaw)',
          '  return expandRange(start, end, step, bounds)',
          '}'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 13,
        removedCount: 0,
        label: 'test stepped ranges',
        added: [
          '',
          "  it('expands stepped ranges cleanly', () => {",
          "    const values = parseField('10-25/5', { min: 0, max: 59 })",
          '    expect(values).toEqual([10, 15, 20, 25])',
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 4,
        removedCount: 0,
        label: 'add CronParseError type',
        added: [
          '',
          'export class CronParseError extends Error {',
          '  constructor(message: string) {',
          '    super(message)',
          "    this.name = 'CronParseError'",
          '  }',
          '}'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 28,
        removedCount: 0,
        label: 'validate range bounds',
        added: [
          'function expandRange(',
          '  start: number,',
          '  end: number,',
          '  step: number,',
          '  bounds: FieldBounds',
          '): number[] {',
          '  if (start < bounds.min || end > bounds.max || start > end) {',
          "    throw new CronParseError('range out of bounds')",
          '  }',
          '  const out: number[] = []',
          '  for (let v = start; v <= end; v += step) out.push(v)',
          '  return out',
          '}',
          ''
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 19,
        removedCount: 0,
        label: 'test out-of-bounds rejection',
        added: [
          '',
          "  it('rejects values outside field bounds', () => {",
          "    expect(() => parseField('0-70/10', { min: 0, max: 59 }))",
          "      .toThrow('out of bounds')",
          '  })'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 620 },
      { name: 'vitest', command: 'cron/parser.test.ts', result: '22 passed', durationMs: 890 },
      { name: 'lint', command: 'eslint packages/cron', result: 'clean', durationMs: 480 }
    ]
  },
  {
    id: 'crdt-lww-map',
    title: 'LWW-Element-Map merge',
    branch: 'feat/crdt-tombstone-gc',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'sync', dir: true },
      { depth: 2, name: 'clock.ts', initialStatus: 'M' },
      { depth: 2, name: 'lwwMap.ts', initialStatus: 'M' },
      { depth: 2, name: 'lwwMap.test.ts' },
      { depth: 2, name: 'replicator.ts' },
      { depth: 1, name: 'storage', dir: true },
      { depth: 2, name: 'snapshot.ts' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'lwwMap.ts',
        path: 'src/sync/lwwMap.ts',
        baseLines: [
          "import { compareClock, type HybridClock } from './clock'",
          '',
          'export interface Register<V> {',
          '  value: V',
          '  clock: HybridClock',
          '}',
          '',
          'export class LwwMap<V> {',
          '  private readonly entries = new Map<string, Register<V>>()',
          '',
          '  get(key: string): V | undefined {',
          '    return this.entries.get(key)?.value',
          '  }',
          '',
          '  set(key: string, value: V, clock: HybridClock): void {',
          '    this.merge(key, { value, clock })',
          '  }',
          '',
          '  merge(key: string, incoming: Register<V>): boolean {',
          '    const local = this.entries.get(key)',
          '    if (local && local.clock.wallMs >= incoming.clock.wallMs) {',
          '      return false',
          '    }',
          '    this.entries.set(key, incoming)',
          '    return true',
          '  }',
          '',
          '  keys(): string[] {',
          '    return [...this.entries.keys()]',
          '  }',
          '}'
        ]
      },
      {
        name: 'clock.ts',
        path: 'src/sync/clock.ts',
        baseLines: [
          'export interface HybridClock {',
          '  wallMs: number',
          '  logical: number',
          '  peerId: string',
          '}',
          '',
          'export function tickClock(prev: HybridClock, nowMs: number): HybridClock {',
          '  if (nowMs > prev.wallMs) {',
          '    return { wallMs: nowMs, logical: 0, peerId: prev.peerId }',
          '  }',
          '  return {',
          '    wallMs: prev.wallMs,',
          '    logical: prev.logical + 1,',
          '    peerId: prev.peerId',
          '  }',
          '}'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 18,
        removedCount: 8,
        label: 'use total-order clock tie-break',
        added: [
          '  merge(key: string, incoming: Register<V>): boolean {',
          '    const local = this.entries.get(key)',
          '    // Tie-break equal timestamps by logical counter then peerId',
          '    if (local && compareClock(local.clock, incoming.clock) >= 0) {',
          '      return false',
          '    }',
          '    this.entries.set(key, incoming)',
          '    return true',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 16,
        removedCount: 0,
        label: 'add compareClock total order',
        added: [
          '',
          'export function compareClock(a: HybridClock, b: HybridClock): number {',
          '  if (a.wallMs !== b.wallMs) return a.wallMs - b.wallMs',
          '  if (a.logical !== b.logical) return a.logical - b.logical',
          '  if (a.peerId === b.peerId) return 0',
          '  return a.peerId < b.peerId ? -1 : 1',
          '}'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 5,
        removedCount: 0,
        label: 'mark tombstone flag on register',
        added: '  deleted?: boolean'
      },
      {
        pane: 0,
        anchorLine: 30,
        removedCount: 0,
        label: 'compact expired tombstones',
        added: [
          '',
          '  pruneTombstones(cutoffMs: number): number {',
          '    let removed = 0',
          '    for (const [key, reg] of this.entries) {',
          '      if (reg.deleted && reg.clock.wallMs < cutoffMs) {',
          '        this.entries.delete(key)',
          '        removed += 1',
          '      }',
          '    }',
          '    return removed',
          '  }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 680 },
      { name: 'vitest', command: 'sync/lwwMap.test.ts', result: '17 passed', durationMs: 920 },
      { name: 'lint', command: 'eslint src/sync', result: 'clean', durationMs: 510 }
    ]
  },
  {
    id: 'ndjson-frame-decoder',
    title: 'Streaming NDJSON decoder',
    branch: 'fix/ndjson-partial-chunks',
    tree: [
      { depth: 0, name: 'src', dir: true },
      { depth: 1, name: 'stream', dir: true },
      { depth: 2, name: 'ndjson.ts', initialStatus: 'M' },
      { depth: 2, name: 'ndjson.test.ts', initialStatus: 'M' },
      { depth: 2, name: 'pipe.ts' },
      { depth: 1, name: 'ingest', dir: true },
      { depth: 2, name: 'bulkReader.ts', initialStatus: 'M' },
      { depth: 0, name: 'package.json' }
    ],
    files: [
      {
        name: 'ndjson.ts',
        path: 'src/stream/ndjson.ts',
        baseLines: [
          'export interface DecodeOptions {',
          '  maxLineBytes?: number',
          '}',
          '',
          'export class NdjsonDecoder<T = unknown> {',
          '  private readonly utf8 = new TextDecoder()',
          "  private buffer = ''",
          '  private readonly maxLineBytes: number',
          '',
          '  constructor(options: DecodeOptions = {}) {',
          '    this.maxLineBytes = options.maxLineBytes ?? 65_536',
          '  }',
          '',
          '  push(chunk: Uint8Array): T[] {',
          '    const text = this.utf8.decode(chunk)',
          '    return text',
          "      .split('\\n')",
          '      .filter(Boolean)',
          '      .map((line) => JSON.parse(line) as T)',
          '  }',
          '',
          '  flush(): T[] {',
          "    this.buffer = ''",
          '    return []',
          '  }',
          '}'
        ]
      },
      {
        name: 'ndjson.test.ts',
        path: 'src/stream/ndjson.test.ts',
        baseLines: [
          "import { describe, expect, it } from 'vitest'",
          "import { NdjsonDecoder } from './ndjson'",
          '',
          'const enc = (s: string) => new TextEncoder().encode(s)',
          '',
          "describe('NdjsonDecoder', () => {",
          "  it('decodes complete newline-delimited frames', () => {",
          '    const dec = new NdjsonDecoder<{ id: number }>()',
          '    const rows = dec.push(enc(\'{"id":1}\\n{"id":2}\\n\'))',
          '    expect(rows).toEqual([{ id: 1 }, { id: 2 }])',
          '  })',
          '',
          "  it('ignores empty separator lines', () => {",
          '    const dec = new NdjsonDecoder<{ ok: boolean }>()',
          '    const rows = dec.push(enc(\'\\n{"ok":true}\\n\\n\'))',
          '    expect(rows).toEqual([{ ok: true }])',
          '  })',
          '})'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 13,
        removedCount: 7,
        label: 'buffer partial frames across chunks',
        added: [
          '  push(chunk: Uint8Array): T[] {',
          '    this.buffer += this.utf8.decode(chunk, { stream: true })',
          '    const records: T[] = []',
          "    let cut = this.buffer.indexOf('\\n')",
          '    while (cut !== -1) {',
          '      const line = this.buffer.slice(0, cut).trim()',
          '      this.buffer = this.buffer.slice(cut + 1)',
          '      if (line.length > this.maxLineBytes) {',
          "        throw new FrameLimitError('line exceeds limit')",
          '      }',
          '      if (line.length > 0) records.push(JSON.parse(line) as T)',
          "      cut = this.buffer.indexOf('\\n')",
          '    }',
          '    return records',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 11,
        removedCount: 0,
        label: 'test split-chunk reassembly',
        added: [
          '',
          "  it('reassembles objects split across byte chunks', () => {",
          '    const dec = new NdjsonDecoder<{ seq: number }>()',
          '    expect(dec.push(enc(\'{"seq":\'))).toEqual([])',
          "    expect(dec.push(enc('42}\\n'))).toEqual([{ seq: 42 }])",
          '  })'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 3,
        removedCount: 0,
        label: 'add FrameLimitError guard',
        added: [
          '',
          'export class FrameLimitError extends Error {',
          '  constructor(message: string) {',
          '    super(message)',
          "    this.name = 'FrameLimitError'",
          '  }',
          '}'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 21,
        removedCount: 4,
        label: 'emit final buffered record on flush',
        added: [
          '  flush(): T[] {',
          '    const tail = (this.buffer + this.utf8.decode()).trim()',
          "    this.buffer = ''",
          '    if (!tail) return []',
          '    if (tail.length > this.maxLineBytes) {',
          "      throw new FrameLimitError('trailing frame exceeds limit')",
          '    }',
          '    return [JSON.parse(tail) as T]',
          '  }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 17,
        removedCount: 0,
        label: 'test oversized line rejection',
        added: [
          '',
          "  it('rejects lines larger than maxLineBytes', () => {",
          '    const dec = new NdjsonDecoder({ maxLineBytes: 16 })',
          '    expect(() => dec.push(enc(\'{"payload":"too-long"}\\n\')))',
          "      .toThrow('exceeds limit')",
          '  })'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'typecheck', command: 'tsc --noEmit', result: '0 errors', durationMs: 660 },
      { name: 'vitest', command: 'stream/ndjson.test.ts', result: '15 passed', durationMs: 910 },
      { name: 'lint', command: 'eslint src/stream', result: 'clean', durationMs: 470 }
    ]
  }
]
