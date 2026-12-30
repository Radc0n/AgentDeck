import type { Token, TokenKind } from '../highlight'
import { EXTRA_QUERIES } from './queryLibrary'
import { MORE_QUERIES } from './queryLibraryMore'
import { EXTENDED_QUERIES } from './queryLibraryExtra'

/** Sorgu sahnesi şema tanımları, kurgusal sorgular ve SQL renklendiricisi. */

export interface SchemaColumn {
  name: string
  type: string
}

export interface SchemaTable {
  name: string
  rowsLabel: string
  columns: readonly SchemaColumn[]
}

export interface QueryColumn {
  label: string
  align: 'left' | 'right'
  /** Sütun genişlik ağırlığı */
  weight: number
}

export interface QueryRow {
  /** Grafik etiketi; 0. sütunla birebir aynıdır. */
  label: string
  /** Grafik değeri; birincil ölçüm sütunuyla birebir aynıdır. */
  value: number
  cells: readonly string[]
}

export type ChartKind = 'bar' | 'line' | 'hbar'

export interface QuerySpec {
  id: string
  title: string
  tables: readonly string[]
  sql: string
  chartType: ChartKind
  chartTitle: string
  chartUnit: string
  /** Birincil sayısal sütunun indeksi (tablo ile grafik uyumu için). */
  metricColIndex: number
  execMs: number
  columns: readonly QueryColumn[]
  rows: readonly QueryRow[]
}

export const QUERY_SCHEMA: readonly SchemaTable[] = [
  {
    name: 'jobs',
    rowsLabel: '142k',
    columns: [
      { name: 'id', type: 'uuid' },
      { name: 'queue', type: 'text' },
      { name: 'status', type: 'text' },
      { name: 'duration_ms', type: 'int' },
      { name: 'attempts', type: 'int' },
      { name: 'created_at', type: 'ts' }
    ]
  },
  {
    name: 'workers',
    rowsLabel: '48',
    columns: [
      { name: 'id', type: 'text' },
      { name: 'region', type: 'text' },
      { name: 'pool', type: 'text' },
      { name: 'concurrency', type: 'int' },
      { name: 'active_jobs', type: 'int' }
    ]
  },
  {
    name: 'queues',
    rowsLabel: '12',
    columns: [
      { name: 'name', type: 'text' },
      { name: 'tier', type: 'text' },
      { name: 'max_depth', type: 'int' },
      { name: 'sla_ms', type: 'int' }
    ]
  },
  {
    name: 'dead_letters',
    rowsLabel: '1.9k',
    columns: [
      { name: 'id', type: 'uuid' },
      { name: 'job_id', type: 'uuid' },
      { name: 'error_code', type: 'text' },
      { name: 'failed_at', type: 'ts' }
    ]
  },
  {
    name: 'deployments',
    rowsLabel: '310',
    columns: [
      { name: 'id', type: 'int' },
      { name: 'service', type: 'text' },
      { name: 'version', type: 'text' },
      { name: 'p95_ms', type: 'int' },
      { name: 'deployed_at', type: 'ts' }
    ]
  },
  {
    name: 'events',
    rowsLabel: '890k',
    columns: [
      { name: 'id', type: 'bigint' },
      { name: 'tenant_tier', type: 'text' },
      { name: 'kind', type: 'text' },
      { name: 'latency_ms', type: 'int' },
      { name: 'occurred_at', type: 'ts' }
    ]
  }
]

const SQL_PATTERN =
  /(--.*$)|('(?:[^'\\]|\\.)*'?)|\b(SELECT|FROM|WHERE|JOIN|LEFT|INNER|ON|GROUP|BY|ORDER|LIMIT|AS|AND|OR|DESC|ASC|IN|NOT|IS|NULL|INTERVAL|FILTER|HAVING|CASE|WHEN|THEN|ELSE|END|WITHIN|DISTINCT)\b|\b(COUNT|AVG|SUM|MIN|MAX|ROUND|DATE_TRUNC|PERCENTILE_CONT|COALESCE|TO_CHAR|NOW)\b(?=\()|\b(\d+(?:\.\d+)?)\b/gi

/** SQL satırı için hafif sözdizimi renklendirmesi. */
export function tokenizeSql(line: string): Token[] {
  const tokens: Token[] = []
  let last = 0
  for (const match of line.matchAll(SQL_PATTERN)) {
    const start = match.index ?? 0
    if (start > last) {
      tokens.push({ kind: 'plain', text: line.slice(last, start) })
    }
    const kind: TokenKind = match[1]
      ? 'comment'
      : match[2]
        ? 'string'
        : match[3]
          ? 'keyword'
          : match[4]
            ? 'call'
            : 'number'
    tokens.push({ kind, text: match[0] })
    last = start + match[0].length
  }
  if (last < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(last) })
  }
  return tokens
}

export const QUERY_LIBRARY: readonly QuerySpec[] = [
  {
    id: 'p95-latency-by-queue',
    title: 'P95 latency by queue',
    tables: ['jobs', 'queues'],
    sql: [
      '-- Compare tail latency against queue SLA',
      'SELECT j.queue,',
      '       ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY j.duration_ms)) AS p95_ms,',
      '       COUNT(*) AS jobs,',
      '       q.sla_ms',
      'FROM jobs j',
      'JOIN queues q ON q.name = j.queue',
      "WHERE j.created_at >= NOW() - INTERVAL '6 hours'",
      'GROUP BY j.queue, q.sla_ms',
      'ORDER BY p95_ms DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'P95 Duration by Queue',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 24,
    columns: [
      { label: 'queue', align: 'left', weight: 1.5 },
      { label: 'p95_ms', align: 'right', weight: 1.0 },
      { label: 'jobs', align: 'right', weight: 1.0 },
      { label: 'sla_ms', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'pdf-render', value: 482, cells: ['pdf-render', '482 ms', '8,410', '600 ms'] },
      { label: 'index-sync', value: 318, cells: ['index-sync', '318 ms', '19,240', '400 ms'] },
      { label: 'webhooks', value: 214, cells: ['webhooks', '214 ms', '44,810', '300 ms'] },
      { label: 'mail-batch', value: 168, cells: ['mail-batch', '168 ms', '27,930', '250 ms'] },
      { label: 'thumbnails', value: 124, cells: ['thumbnails', '124 ms', '31,120', '200 ms'] },
      { label: 'audit-log', value: 64, cells: ['audit-log', '64 ms', '52,600', '150 ms'] }
    ]
  },
  {
    id: 'hourly-throughput',
    title: 'Hourly job throughput',
    tables: ['jobs'],
    sql: [
      '-- Completed jobs per minute over the last 7 hours',
      "SELECT TO_CHAR(DATE_TRUNC('hour', created_at), 'HH24:00') AS hour,",
      '       ROUND(COUNT(*) / 60.0) AS jobs_per_min,',
      '       ROUND(AVG(duration_ms)) AS avg_ms,',
      "       COUNT(*) FILTER (WHERE status = 'failed') AS failed",
      'FROM jobs',
      "WHERE created_at >= NOW() - INTERVAL '7 hours'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Completed Jobs / Min',
    chartUnit: 'jobs/m',
    metricColIndex: 1,
    execMs: 18,
    columns: [
      { label: 'hour', align: 'left', weight: 1.0 },
      { label: 'jobs_per_min', align: 'right', weight: 1.2 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'failed', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: '12:00', value: 412, cells: ['12:00', '412', '118 ms', '9'] },
      { label: '13:00', value: 538, cells: ['13:00', '538', '126 ms', '12'] },
      { label: '14:00', value: 684, cells: ['14:00', '684', '141 ms', '19'] },
      { label: '15:00', value: 742, cells: ['15:00', '742', '154 ms', '24'] },
      { label: '16:00', value: 629, cells: ['16:00', '629', '132 ms', '15'] },
      { label: '17:00', value: 575, cells: ['17:00', '575', '121 ms', '11'] },
      { label: '18:00', value: 648, cells: ['18:00', '648', '129 ms', '13'] }
    ]
  },
  {
    id: 'retry-distribution',
    title: 'Retry attempt breakdown',
    tables: ['jobs'],
    sql: [
      '-- How many attempts jobs take before finishing',
      'SELECT attempts AS attempt_tier,',
      '       COUNT(*) AS jobs,',
      '       ROUND(AVG(duration_ms)) AS avg_ms,',
      '       MAX(duration_ms) AS max_ms',
      'FROM jobs',
      "WHERE created_at >= NOW() - INTERVAL '24 hours'",
      'GROUP BY attempts',
      'ORDER BY attempts ASC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Jobs by Attempt Count',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 16,
    columns: [
      { label: 'attempt_tier', align: 'left', weight: 1.2 },
      { label: 'jobs', align: 'right', weight: 1.1 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'max_ms', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: '1 try', value: 12480, cells: ['1 try', '12,480', '94 ms', '610 ms'] },
      { label: '2 tries', value: 2140, cells: ['2 tries', '2,140', '212 ms', '1,180 ms'] },
      { label: '3 tries', value: 640, cells: ['3 tries', '640', '418 ms', '1,920 ms'] },
      { label: '4 tries', value: 215, cells: ['4 tries', '215', '690 ms', '2,840 ms'] },
      { label: '5+ tries', value: 78, cells: ['5+ tries', '78', '1,140 ms', '4,210 ms'] }
    ]
  },
  {
    id: 'worker-utilization',
    title: 'Worker load by region',
    tables: ['workers'],
    sql: [
      '-- Active concurrency share across worker regions',
      'SELECT region,',
      '       ROUND(100.0 * SUM(active_jobs) / SUM(concurrency), 1) AS load_pct,',
      '       SUM(active_jobs) AS running,',
      '       COUNT(*) AS nodes',
      'FROM workers',
      'GROUP BY region',
      'ORDER BY load_pct DESC;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'Worker Load by Region',
    chartUnit: '%',
    metricColIndex: 1,
    execMs: 11,
    columns: [
      { label: 'region', align: 'left', weight: 1.4 },
      { label: 'load_pct', align: 'right', weight: 1.0 },
      { label: 'running', align: 'right', weight: 1.0 },
      { label: 'nodes', align: 'right', weight: 0.8 }
    ],
    rows: [
      { label: 'eu-central', value: 84.2, cells: ['eu-central', '84.2%', '303', '12'] },
      { label: 'us-east', value: 78.6, cells: ['us-east', '78.6%', '377', '16'] },
      { label: 'us-west', value: 66.4, cells: ['us-west', '66.4%', '159', '8'] },
      { label: 'ap-south', value: 58.1, cells: ['ap-south', '58.1%', '104', '6'] },
      { label: 'eu-north', value: 41.5, cells: ['eu-north', '41.5%', '75', '6'] }
    ]
  },
  {
    id: 'dead-letter-codes',
    title: 'Dead-letter error codes',
    tables: ['dead_letters'],
    sql: [
      '-- Top terminal failure reasons in the last 48 hours',
      'SELECT error_code,',
      '       COUNT(*) AS occurrences,',
      '       COUNT(DISTINCT job_id) AS unique_jobs',
      'FROM dead_letters',
      "WHERE failed_at >= NOW() - INTERVAL '48 hours'",
      'GROUP BY error_code',
      'ORDER BY occurrences DESC',
      'LIMIT 5;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'Dead Letters by Error Code',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 15,
    columns: [
      { label: 'error_code', align: 'left', weight: 1.8 },
      { label: 'occurrences', align: 'right', weight: 1.1 },
      { label: 'unique_jobs', align: 'right', weight: 1.1 }
    ],
    rows: [
      { label: 'UPSTREAM_503', value: 418, cells: ['UPSTREAM_503', '418', '392'] },
      { label: 'CONN_TIMEOUT', value: 294, cells: ['CONN_TIMEOUT', '294', '281'] },
      { label: 'PAYLOAD_LIMIT', value: 162, cells: ['PAYLOAD_LIMIT', '162', '162'] },
      { label: 'RATE_LIMITED', value: 118, cells: ['RATE_LIMITED', '118', '104'] },
      { label: 'SIG_MISMATCH', value: 54, cells: ['SIG_MISMATCH', '54', '51'] }
    ]
  },
  {
    id: 'hourly-error-rate',
    title: 'Hourly error rate trend',
    tables: ['jobs'],
    sql: [
      '-- Percentage of failed jobs per hour',
      "SELECT TO_CHAR(DATE_TRUNC('hour', created_at), 'HH24:00') AS hour,",
      "       ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'failed') / COUNT(*), 2) AS err_pct,",
      '       COUNT(*) AS total_jobs',
      'FROM jobs',
      "WHERE created_at >= NOW() - INTERVAL '6 hours'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Failure Rate Over Time',
    chartUnit: '%',
    metricColIndex: 1,
    execMs: 21,
    columns: [
      { label: 'hour', align: 'left', weight: 1.1 },
      { label: 'err_pct', align: 'right', weight: 1.1 },
      { label: 'total_jobs', align: 'right', weight: 1.2 }
    ],
    rows: [
      { label: '13:00', value: 0.42, cells: ['13:00', '0.42%', '24,180'] },
      { label: '14:00', value: 0.58, cells: ['14:00', '0.58%', '28,640'] },
      { label: '15:00', value: 1.24, cells: ['15:00', '1.24%', '31,910'] },
      { label: '16:00', value: 0.91, cells: ['16:00', '0.91%', '29,420'] },
      { label: '17:00', value: 0.49, cells: ['17:00', '0.49%', '26,800'] },
      { label: '18:00', value: 0.36, cells: ['18:00', '0.36%', '25,110'] }
    ]
  },
  ...EXTRA_QUERIES,
  ...MORE_QUERIES,
  ...EXTENDED_QUERIES
]
