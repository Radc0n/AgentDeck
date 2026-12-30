import type { QuerySpec } from './queryData'

/** Sorgu kütüphanesinin dördüncü bölümü; şemaya birebir uyumlu 6 ek sorgu. */
export const EXTENDED_QUERIES: readonly QuerySpec[] = [
  {
    id: 'dlq-by-queue',
    title: 'Dead letters by queue',
    tables: ['dead_letters', 'jobs'],
    sql: [
      '-- Which queues generate the most dead-lettered jobs',
      'SELECT j.queue,',
      '       COUNT(*) AS dlq_count,',
      '       ROUND(AVG(j.attempts), 1) AS avg_tries,',
      '       MAX(j.duration_ms) AS max_ms',
      'FROM dead_letters d',
      'JOIN jobs j ON j.id = d.job_id',
      "WHERE d.failed_at >= NOW() - INTERVAL '72 hours'",
      'GROUP BY j.queue',
      'ORDER BY dlq_count DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'Dead-Lettered Jobs by Queue',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 25,
    columns: [
      { label: 'queue', align: 'left', weight: 1.5 },
      { label: 'dlq_count', align: 'right', weight: 1.0 },
      { label: 'avg_tries', align: 'right', weight: 1.0 },
      { label: 'max_ms', align: 'right', weight: 1.0 }
    ],
    rows: [
      { label: 'webhooks', value: 462, cells: ['webhooks', '462', '4.8', '3,840 ms'] },
      { label: 'pdf-render', value: 218, cells: ['pdf-render', '218', '3.6', '4,920 ms'] },
      { label: 'mail-batch', value: 164, cells: ['mail-batch', '164', '4.2', '2,410 ms'] },
      { label: 'index-sync', value: 112, cells: ['index-sync', '112', '3.1', '1,980 ms'] },
      { label: 'thumbnails', value: 68, cells: ['thumbnails', '68', '2.9', '1,420 ms'] },
      { label: 'audit-log', value: 22, cells: ['audit-log', '22', '2.4', '740 ms'] }
    ]
  },
  {
    id: 'weekly-deploy-cadence',
    title: 'Deployments per week',
    tables: ['deployments'],
    sql: [
      '-- Weekly release count and mean post-deploy latency',
      "SELECT TO_CHAR(DATE_TRUNC('week', deployed_at), 'Mon DD') AS week,",
      '       COUNT(*) AS releases,',
      '       ROUND(AVG(p95_ms)) AS avg_p95,',
      '       COUNT(DISTINCT service) AS services',
      'FROM deployments',
      "WHERE deployed_at >= NOW() - INTERVAL '6 weeks'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Weekly Release Cadence',
    chartUnit: 'rel',
    metricColIndex: 1,
    execMs: 13,
    columns: [
      { label: 'week', align: 'left', weight: 1.1 },
      { label: 'releases', align: 'right', weight: 1.0 },
      { label: 'avg_p95', align: 'right', weight: 1.0 },
      { label: 'services', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'Nov 11', value: 24, cells: ['Nov 11', '24', '172 ms', '5'] },
      { label: 'Nov 18', value: 31, cells: ['Nov 18', '31', '168 ms', '6'] },
      { label: 'Nov 25', value: 27, cells: ['Nov 25', '27', '179 ms', '5'] },
      { label: 'Dec 02', value: 38, cells: ['Dec 02', '38', '158 ms', '6'] },
      { label: 'Dec 09', value: 42, cells: ['Dec 09', '42', '149 ms', '6'] },
      { label: 'Dec 16', value: 36, cells: ['Dec 16', '36', '138 ms', '6'] }
    ]
  },
  {
    id: 'region-headroom',
    title: 'Free worker slots by region',
    tables: ['workers'],
    sql: [
      '-- Remaining concurrency headroom across regions',
      'SELECT region,',
      '       SUM(concurrency - active_jobs) AS free_slots,',
      '       SUM(concurrency) AS capacity,',
      '       COUNT(*) AS nodes',
      'FROM workers',
      'GROUP BY region',
      'ORDER BY free_slots DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Available Concurrency Slots',
    chartUnit: 'slots',
    metricColIndex: 1,
    execMs: 10,
    columns: [
      { label: 'region', align: 'left', weight: 1.4 },
      { label: 'free_slots', align: 'right', weight: 1.1 },
      { label: 'capacity', align: 'right', weight: 1.0 },
      { label: 'nodes', align: 'right', weight: 0.8 }
    ],
    rows: [
      { label: 'eu-north', value: 105, cells: ['eu-north', '105', '180', '6'] },
      { label: 'us-east', value: 103, cells: ['us-east', '103', '480', '16'] },
      { label: 'us-west', value: 81, cells: ['us-west', '81', '240', '8'] },
      { label: 'ap-south', value: 76, cells: ['ap-south', '76', '180', '6'] },
      { label: 'eu-central', value: 57, cells: ['eu-central', '57', '360', '12'] }
    ]
  },
  {
    id: 'slowest-event-kinds',
    title: 'P95 latency by event kind',
    tables: ['events'],
    sql: [
      '-- Tail processing latency for each product event type',
      'SELECT kind,',
      '       ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)) AS p95_ms,',
      '       ROUND(AVG(latency_ms)) AS avg_ms,',
      '       COUNT(*) AS events',
      'FROM events',
      "WHERE occurred_at >= NOW() - INTERVAL '4 hours'",
      'GROUP BY kind',
      'ORDER BY p95_ms DESC',
      'LIMIT 6;'
    ].join('\n'),
    chartType: 'hbar',
    chartTitle: 'P95 Latency by Event Kind',
    chartUnit: 'ms',
    metricColIndex: 1,
    execMs: 29,
    columns: [
      { label: 'kind', align: 'left', weight: 1.6 },
      { label: 'p95_ms', align: 'right', weight: 1.0 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'events', align: 'right', weight: 1.1 }
    ],
    rows: [
      { label: 'hook.sent', value: 142, cells: ['hook.sent', '142 ms', '44 ms', '190,200'] },
      { label: 'job.retried', value: 118, cells: ['job.retried', '118 ms', '39 ms', '46,440'] },
      { label: 'dlq.routed', value: 86, cells: ['dlq.routed', '86 ms', '26 ms', '8,640'] },
      { label: 'job.completed', value: 64, cells: ['job.completed', '64 ms', '21 ms', '328,320'] },
      { label: 'job.dispatched', value: 52, cells: ['job.dispatched', '52 ms', '18 ms', '340,560'] },
      { label: 'cache.miss', value: 38, cells: ['cache.miss', '38 ms', '14 ms', '138,240'] }
    ]
  },
  {
    id: 'hourly-retry-rate',
    title: 'Hourly job retry rate',
    tables: ['jobs'],
    sql: [
      '-- Percentage of jobs requiring more than one attempt',
      "SELECT TO_CHAR(DATE_TRUNC('hour', created_at), 'HH24:00') AS hour,",
      '       ROUND(100.0 * COUNT(*) FILTER (WHERE attempts > 1) / COUNT(*), 1) AS retry_pct,',
      '       COUNT(*) AS jobs',
      'FROM jobs',
      "WHERE created_at >= NOW() - INTERVAL '6 hours'",
      'GROUP BY 1',
      'ORDER BY 1 ASC;'
    ].join('\n'),
    chartType: 'line',
    chartTitle: 'Retry Rate Over Time',
    chartUnit: '%',
    metricColIndex: 1,
    execMs: 20,
    columns: [
      { label: 'hour', align: 'left', weight: 1.1 },
      { label: 'retry_pct', align: 'right', weight: 1.1 },
      { label: 'jobs', align: 'right', weight: 1.2 }
    ],
    rows: [
      { label: '13:00', value: 4.8, cells: ['13:00', '4.8%', '24,180'] },
      { label: '14:00', value: 5.6, cells: ['14:00', '5.6%', '28,640'] },
      { label: '15:00', value: 8.9, cells: ['15:00', '8.9%', '31,910'] },
      { label: '16:00', value: 7.2, cells: ['16:00', '7.2%', '29,420'] },
      { label: '17:00', value: 5.1, cells: ['17:00', '5.1%', '26,800'] },
      { label: '18:00', value: 4.3, cells: ['18:00', '4.3%', '25,110'] }
    ]
  },
  {
    id: 'queue-tier-volume',
    title: 'Job volume by queue tier',
    tables: ['jobs', 'queues'],
    sql: [
      '-- Total jobs and mean runtime grouped by queue tier',
      'SELECT q.tier,',
      '       COUNT(*) AS jobs,',
      '       ROUND(AVG(j.duration_ms)) AS avg_ms,',
      '       COUNT(DISTINCT q.name) AS queues',
      'FROM jobs j',
      'JOIN queues q ON q.name = j.queue',
      "WHERE j.created_at >= NOW() - INTERVAL '24 hours'",
      'GROUP BY q.tier',
      'ORDER BY jobs DESC;'
    ].join('\n'),
    chartType: 'bar',
    chartTitle: 'Daily Jobs by Queue Tier',
    chartUnit: 'jobs',
    metricColIndex: 1,
    execMs: 23,
    columns: [
      { label: 'tier', align: 'left', weight: 1.3 },
      { label: 'jobs', align: 'right', weight: 1.1 },
      { label: 'avg_ms', align: 'right', weight: 1.0 },
      { label: 'queues', align: 'right', weight: 0.9 }
    ],
    rows: [
      { label: 'high', value: 64050, cells: ['high', '64,050', '192 ms', '4'] },
      { label: 'std', value: 48240, cells: ['std', '48,240', '141 ms', '4'] },
      { label: 'low', value: 29710, cells: ['low', '29,710', '214 ms', '4'] }
    ]
  }
]
