import type { QuerySpec } from './queryData'

/** Sorgu kütüphanesinin üçüncü bölümü; şemaya birebir uyumlu 6 ek sorgu. */
export const MORE_QUERIES: readonly QuerySpec[] = [
  {
    id: 'sla-breach-rate',
    title: 'SLA breach rate by queue',
    tables: ['jobs', 'queues'],
    sql: [
      '-- Share of jobs exceeding their configured queue SLA',
      'SELECT j.queue,',
      '       ROUND(100.0 * COUNT(*) FILTER (WHERE j.duration_ms > q.sla_ms) / COUNT(*), 1) AS breach_pct,',
      '       COUNT(*) FILTER (WHERE j.duration_ms > q.sla_ms) AS breached,',
      '       q.sla_ms',
      'FROM jobs j',
      'JOIN queues q ON q.name = j.queue',
      "WHERE j.created_at >= NOW() - INTERVAL '12 hours'",
      'GROUP BY j.queue, q.sla_ms',
      'ORDER BY breach_pct DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'SLA Breach Share by Queue',
    chartUnit: '%',
    metricColIndex: 1,
    execMs: 28,
    columns: [
      { label: 'queue', align: 'left', weight: 1.5 },
      { label: 'breach_pct', align: 'right', weight: 1.0 },
      { label: 'breached', align: 'right', weight: 1.0 },
      { label: 'sla_ms', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'pdf-render', value: 6.4, cells: ['pdf-render', '6.4%', '538', '600 ms'] },
      { label: 'webhooks', value: 4.1, cells: ['webhooks', '4.1%', '1,837', '300 ms'] },
      { label: 'index-sync', value: 2.8, cells: ['index-sync', '2.8%', '539', '400 ms'] },
      { label: 'mail-batch', value: 1.7, cells: ['mail-batch', '1.7%', '475', '250 ms'] },
      { label: 'thumbnails', value: 0.9, cells: ['thumbnails', '0.9%', '280', '200 ms'] },
      { label: 'audit-log', value: 0.2, cells: ['audit-log', '0.2%', '105', '150 ms'] }
    ]
  },
  {
    id: 'daily-dlq-trend',
    title: 'Daily dead-letter trend',
    tables: ['dead_letters'],
    sql: [
      '-- Terminal failures routed to dead-letter queue per day',
      "SELECT TO_CHAR(DATE_TRUNC('day', failed_at), 'Mon DD') AS day,",
      '       COUNT(*) AS dlq_jobs,',
      '       COUNT(DISTINCT error_code) AS err_types',
      'FROM dead_letters',
      "WHERE failed_at >= NOW() - INTERVAL '7 days'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Daily Dead-Letter Count',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 17,
    columns: [
      { label: 'day', align: 'left', weight: 1.1 },
      { label: 'dlq_jobs', align: 'right', weight: 1.1 },
      { label: 'err_types', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: 'Dec 16', value: 184, cells: ['Dec 16', '184', '5'] },
      { label: 'Dec 17', value: 212, cells: ['Dec 17', '212', '6'] },
      { label: 'Dec 18', value: 348, cells: ['Dec 18', '348', '7'] },
      { label: 'Dec 19', value: 276, cells: ['Dec 19', '276', '6'] },
      { label: 'Dec 20', value: 195, cells: ['Dec 20', '195', '5'] },
      { label: 'Dec 21', value: 142, cells: ['Dec 21', '142', '4'] },
      { label: 'Dec 22', value: 118, cells: ['Dec 22', '118', '4'] }
    ]
  },
  {
    id: 'service-deploy-p95',
    title: 'Avg P95 latency by service',
    tables: ['deployments'],
    sql: [
      '-- Average post-release p95 latency across services',
      'SELECT service,',
      '       ROUND(AVG(p95_ms)) AS avg_p95,',
      '       MIN(p95_ms) AS best_ms,',
      '       COUNT(*) AS deploys',
      'FROM deployments',
      "WHERE deployed_at >= NOW() - INTERVAL '30 days'",
      'GROUP BY service',
      'ORDER BY avg_p95 DESC;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'Mean Release P95 by Service',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 14,
    columns: [
      { label: 'service', align: 'left', weight: 1.5 },
      { label: 'avg_p95', align: 'right', weight: 1.0 },
      { label: 'best_ms', align: 'right', weight: 1.0 },
      { label: 'deploys', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'media-proc', value: 286, cells: ['media-proc', '286 ms', '214 ms', '19'] },
      { label: 'search-idx', value: 218, cells: ['search-idx', '218 ms', '168 ms', '24'] },
      { label: 'worker-api', value: 164, cells: ['worker-api', '164 ms', '128 ms', '42'] },
      { label: 'hook-relay', value: 132, cells: ['hook-relay', '132 ms', '98 ms', '31'] },
      { label: 'ingest-gw', value: 84, cells: ['ingest-gw', '84 ms', '62 ms', '38'] },
      { label: 'scheduler', value: 49, cells: ['scheduler', '49 ms', '38 ms', '16'] }
    ]
  },
  {
    id: 'tier-p95-event-latency',
    title: 'Event P95 latency by tier',
    tables: ['events'],
    sql: [
      '-- Tail ingestion latency segmented by tenant plan',
      'SELECT tenant_tier,',
      '       ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)) AS p95_ms,',
      '       ROUND(AVG(latency_ms)) AS avg_ms,',
      '       COUNT(*) AS events',
      'FROM events',
      "WHERE occurred_at >= NOW() - INTERVAL '6 hours'",
      'GROUP BY tenant_tier',
      'ORDER BY p95_ms DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Event P95 Latency by Tier',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 34,
    columns: [
      { label: 'tenant_tier', align: 'left', weight: 1.4 },
      { label: 'p95_ms', align: 'right', weight: 1.0 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'events', align: 'right', weight: 1.1 }
    ],
    rows: [
      { label: 'sandbox', value: 118, cells: ['sandbox', '118 ms', '44 ms', '11,420'] },
      { label: 'starter', value: 96, cells: ['starter', '96 ms', '39 ms', '28,910'] },
      { label: 'growth', value: 82, cells: ['growth', '82 ms', '35 ms', '54,680'] },
      { label: 'scale', value: 68, cells: ['scale', '68 ms', '31 ms', '89,340'] },
      { label: 'enterprise', value: 54, cells: ['enterprise', '54 ms', '28 ms', '118,200'] }
    ]
  },
  {
    id: 'hourly-event-latency',
    title: 'Hourly event latency',
    tables: ['events'],
    sql: [
      '-- Average and peak ingestion latency per hour',
      "SELECT TO_CHAR(DATE_TRUNC('hour', occurred_at), 'HH24:00') AS hour,",
      '       ROUND(AVG(latency_ms), 1) AS avg_ms,',
      '       MAX(latency_ms) AS max_ms,',
      '       COUNT(*) AS events',
      'FROM events',
      "WHERE occurred_at >= NOW() - INTERVAL '7 hours'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Mean Event Latency (ms)',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 26,
    columns: [
      { label: 'hour', align: 'left', weight: 1.0 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'max_ms', align: 'right', weight: 1.0 },
      { label: 'events', align: 'right', weight: 1.2 }
    ],
    rows: [
      { label: '12:00', value: 27.4, cells: ['12:00', '27.4 ms', '194 ms', '112,400'] },
      { label: '13:00', value: 29.8, cells: ['13:00', '29.8 ms', '218 ms', '128,900'] },
      { label: '14:00', value: 34.6, cells: ['14:00', '34.6 ms', '286 ms', '146,200'] },
      { label: '15:00', value: 38.2, cells: ['15:00', '38.2 ms', '342 ms', '159,800'] },
      { label: '16:00', value: 33.1, cells: ['16:00', '33.1 ms', '254 ms', '141,500'] },
      { label: '17:00', value: 28.9, cells: ['17:00', '28.9 ms', '206 ms', '124,100'] },
      { label: '18:00', value: 26.5, cells: ['18:00', '26.5 ms', '182 ms', '118,600'] }
    ]
  },
  {
    id: 'jobs-by-status',
    title: 'Job counts by status',
    tables: ['jobs'],
    sql: [
      '-- Distribution of job outcomes over the last 24 hours',
      'SELECT status,',
      '       COUNT(*) AS jobs,',
      '       ROUND(AVG(duration_ms)) AS avg_ms,',
      '       ROUND(AVG(attempts), 2) AS avg_tries',
      'FROM jobs',
      "WHERE created_at >= NOW() - INTERVAL '24 hours'",
      'GROUP BY status',
      'ORDER BY jobs DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Jobs by Execution Status',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 19,
    columns: [
      { label: 'status', align: 'left', weight: 1.3 },
      { label: 'jobs', align: 'right', weight: 1.1 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'avg_tries', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: 'completed', value: 128400, cells: ['completed', '128,400', '124 ms', '1.14'] },
      { label: 'queued', value: 5325, cells: ['queued', '5,325', '0 ms', '0.00'] },
      { label: 'running', value: 1018, cells: ['running', '1,018', '186 ms', '1.08'] },
      { label: 'failed', value: 894, cells: ['failed', '894', '612 ms', '3.82'] },
      { label: 'cancelled', value: 312, cells: ['cancelled', '312', '48 ms', '1.00'] }
    ]
  }
]
