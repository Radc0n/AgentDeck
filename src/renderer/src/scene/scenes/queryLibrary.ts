import type { QuerySpec } from './queryData'

/** Sorgu kütüphanesinin ikinci yarısı; tablo ve grafik sayıları birebir aynıdır. */
export const EXTRA_QUERIES: readonly QuerySpec[] = [
  {
    id: 'events-by-tier',
    title: 'Event volume by plan tier',
    tables: ['events'],
    sql: [
      '-- Ingested product events grouped by tenant plan',
      'SELECT tenant_tier,',
      '       COUNT(*) AS events_k,',
      '       ROUND(AVG(latency_ms)) AS avg_ms',
      'FROM events',
      "WHERE occurred_at >= NOW() - INTERVAL '24 hours'",
      'GROUP BY tenant_tier',
      'ORDER BY events_k DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Events by Tenant Tier (k)',
    chartUnit: 'k',
    metricColIndex: 1,
    execMs: 32,
    columns: [
      { label: 'tenant_tier', align: 'left', weight: 1.4 },
      { label: 'events_k', align: 'right', weight: 1.1 },
      { label: 'avg_ms', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: 'enterprise', value: 342, cells: ['enterprise', '342k', '28 ms'] },
      { label: 'scale', value: 268, cells: ['scale', '268k', '31 ms'] },
      { label: 'growth', value: 164, cells: ['growth', '164k', '35 ms'] },
      { label: 'starter', value: 82, cells: ['starter', '82k', '39 ms'] },
      { label: 'sandbox', value: 34, cells: ['sandbox', '34k', '44 ms'] }
    ]
  },
  {
    id: 'release-p95-trend',
    title: 'Latency across releases',
    tables: ['deployments'],
    sql: [
      '-- Track API worker p95 latency across recent builds',
      'SELECT version,',
      '       p95_ms,',
      '       service,',
      "       TO_CHAR(deployed_at, 'Mon DD') AS shipped",
      'FROM deployments',
      "WHERE service = 'worker-api'",
      'ORDER BY deployed_at DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Worker API P95 per Release',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 12,
    columns: [
      { label: 'version', align: 'left', weight: 1.1 },
      { label: 'p95_ms', align: 'right', weight: 1.0 },
      { label: 'service', align: 'left', weight: 1.2 },
      { label: 'shipped', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'v4.12', value: 194, cells: ['v4.12', '194 ms', 'worker-api', 'Dec 04'] },
      { label: 'v4.13', value: 182, cells: ['v4.13', '182 ms', 'worker-api', 'Dec 07'] },
      { label: 'v4.14', value: 208, cells: ['v4.14', '208 ms', 'worker-api', 'Dec 10'] },
      { label: 'v4.15', value: 156, cells: ['v4.15', '156 ms', 'worker-api', 'Dec 14'] },
      { label: 'v4.16', value: 141, cells: ['v4.16', '141 ms', 'worker-api', 'Dec 18'] },
      { label: 'v4.17', value: 128, cells: ['v4.17', '128 ms', 'worker-api', 'Dec 21'] }
    ]
  },
  {
    id: 'queue-depth-headroom',
    title: 'Queue depth vs capacity',
    tables: ['queues', 'jobs'],
    sql: [
      '-- Active backlog compared to configured max depth',
      'SELECT q.name AS queue,',
      "       COUNT(j.id) FILTER (WHERE j.status = 'queued') AS depth,",
      '       q.max_depth,',
      '       q.tier',
      'FROM queues q',
      'LEFT JOIN jobs j ON j.queue = q.name',
      'GROUP BY q.name, q.max_depth, q.tier',
      'ORDER BY depth DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Queued Jobs by Queue',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 27,
    columns: [
      { label: 'queue', align: 'left', weight: 1.4 },
      { label: 'depth', align: 'right', weight: 1.0 },
      { label: 'max_depth', align: 'right', weight: 1.1 },
      { label: 'tier', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'webhooks', value: 1840, cells: ['webhooks', '1,840', '4,000', 'high'] },
      { label: 'index-sync', value: 1320, cells: ['index-sync', '1,320', '3,000', 'high'] },
      { label: 'mail-batch', value: 940, cells: ['mail-batch', '940', '2,500', 'std'] },
      { label: 'thumbnails', value: 620, cells: ['thumbnails', '620', '2,000', 'std'] },
      { label: 'pdf-render', value: 410, cells: ['pdf-render', '410', '1,200', 'low'] },
      { label: 'audit-log', value: 195, cells: ['audit-log', '195', '5,000', 'low'] }
    ]
  },
  {
    id: 'event-kinds-rate',
    title: 'Ingestion rate by event kind',
    tables: ['events'],
    sql: [
      '-- Throughput per event type over the last hour',
      'SELECT kind,',
      '       ROUND(COUNT(*) / 3600.0, 1) AS ev_per_sec,',
      '       ROUND(AVG(latency_ms)) AS avg_ms',
      'FROM events',
      "WHERE occurred_at >= NOW() - INTERVAL '1 hour'",
      'GROUP BY kind',
      'ORDER BY ev_per_sec DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'Ingestion Rate by Kind',
    chartUnit: 'ev/s',
    metricColIndex: 1,
    execMs: 22,
    columns: [
      { label: 'kind', align: 'left', weight: 1.6 },
      { label: 'ev_per_sec', align: 'right', weight: 1.1 },
      { label: 'avg_ms', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'job.dispatched', value: 94.6, cells: ['job.dispatched', '94.6', '18 ms'] },
      { label: 'job.completed', value: 91.2, cells: ['job.completed', '91.2', '21 ms'] },
      { label: 'hook.sent', value: 52.8, cells: ['hook.sent', '52.8', '44 ms'] },
      { label: 'cache.miss', value: 38.4, cells: ['cache.miss', '38.4', '14 ms'] },
      { label: 'job.retried', value: 12.9, cells: ['job.retried', '12.9', '39 ms'] },
      { label: 'dlq.routed', value: 2.4, cells: ['dlq.routed', '2.4', '26 ms'] }
    ]
  },
  {
    id: 'nightly-batch-duration',
    title: 'Nightly batch duration',
    tables: ['jobs'],
    sql: [
      '-- Total rollup duration in minutes by day',
      "SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'Mon DD') AS day,",
      '       ROUND(SUM(duration_ms) / 60000.0, 1) AS total_min,',
      '       COUNT(*) AS batches',
      'FROM jobs',
      "WHERE queue = 'nightly-rollup'",
      "  AND created_at >= NOW() - INTERVAL '6 days'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Rollup Runtime (min)',
    chartUnit: 'min',
    metricColIndex: 1,
    execMs: 19,
    columns: [
      { label: 'day', align: 'left', weight: 1.1 },
      { label: 'total_min', align: 'right', weight: 1.1 },
      { label: 'batches', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: 'Dec 17', value: 24.6, cells: ['Dec 17', '24.6 min', '142'] },
      { label: 'Dec 18', value: 26.2, cells: ['Dec 18', '26.2 min', '148'] },
      { label: 'Dec 19', value: 23.1, cells: ['Dec 19', '23.1 min', '139'] },
      { label: 'Dec 20', value: 21.8, cells: ['Dec 20', '21.8 min', '144'] },
      { label: 'Dec 21', value: 19.4, cells: ['Dec 21', '19.4 min', '151'] },
      { label: 'Dec 22', value: 18.2, cells: ['Dec 22', '18.2 min', '155'] }
    ]
  },
  {
    id: 'pool-concurrency',
    title: 'Worker pool efficiency',
    tables: ['workers'],
    sql: [
      '-- Average active jobs per worker pool',
      'SELECT pool,',
      '       ROUND(AVG(active_jobs), 1) AS avg_active,',
      '       SUM(concurrency) AS capacity,',
      '       COUNT(*) AS workers',
      'FROM workers',
      'GROUP BY pool',
      'ORDER BY avg_active DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Avg Active Jobs per Pool',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 13,
    columns: [
      { label: 'pool', align: 'left', weight: 1.4 },
      { label: 'avg_active', align: 'right', weight: 1.1 },
      { label: 'capacity', align: 'right', weight: 1.0 },
      { label: 'workers', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'ingest', value: 28.4, cells: ['ingest', '28.4', '384', '12'] },
      { label: 'webhooks', value: 24.1, cells: ['webhooks', '24.1', '320', '10'] },
      { label: 'search', value: 19.6, cells: ['search', '19.6', '256', '8'] },
      { label: 'media', value: 14.8, cells: ['media', '14.8', '192', '10'] },
      { label: 'billing', value: 9.2, cells: ['billing', '9.2', '128', '8'] }
    ]
  }
]
