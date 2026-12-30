export interface NoteScript {
  readonly targetTitle: string
  readonly initial: string
  readonly text: string
}

export interface NewbornTemplate {
  readonly title: string
  readonly cluster: number
  readonly tags: readonly string[]
  readonly related: readonly string[]
  readonly initial: string
  readonly text: string
}

/** 26 düzenleme betiği (~3.100 karakter); her biri gerçek [[bağlantı]] içerir. */
export const NOTE_SCRIPTS: readonly NoteScript[] = [
  {
    targetTitle: 'Write-Ahead Log',
    initial: 'Checkpoints flush dirty pages before segment rotation.\nKeep frame headers aligned to 4 KiB blocks.',
    text: '\nBatch fsync every 16 ms to cap tail spikes.\nLink stalls to [[Checkpoint Queue]] and [[Disk Scheduler]].'
  },
  {
    targetTitle: 'Event Loop',
    initial: 'Idle ticks yield back to OS wait queues within 2 ms.\nAvoid synchronous work during input frames.',
    text: '\nCoalesce repeated wakeups before draining timers.\nVerify handoff against [[Timer Wheel]] and [[Input Latch]].'
  },
  {
    targetTitle: 'Frame Codec',
    initial: 'Length-prefixed frames keep parser state bounded.\nReject unknown flags before allocating payload.',
    text: '\nReuse scratch buffers for small control packets.\nCross-check limits in [[Window Size]] and [[Varint Pack]].'
  },
  {
    targetTitle: 'Layout Engine',
    initial: 'Measure pass resolves intrinsic widths bottom-up.\nCache line metrics when font tokens stay fixed.',
    text: '\nInvalidate only changed subtrees on resize events.\nPair clip checks with [[Dirty Rect]] and [[Safe Insets]].'
  },
  {
    targetTitle: 'GC Collector',
    initial: 'Young generation scavenges stay under 1.2 ms.\nPromote objects after two surviving cycles.',
    text: '\nSchedule incremental marking during idle pauses.\nTrack pause budget with [[Frame Budget]] and [[Write Barrier]].'
  },
  {
    targetTitle: 'Trace Span',
    initial: 'Sample tail requests at 100% when latency crosses threshold.\nAttach build hash to root spans.',
    text: '\nExport ring segments asynchronously on flush.\nCorrelate spikes with [[Metric Ring]] and [[P99 Latency]].'
  },
  {
    targetTitle: 'Page Cache',
    initial: 'Hot index blocks remain pinned across compaction waves.\nEvict cold sequential reads first.',
    text: '\nTrack hit ratio per cluster before resizing pools.\nCoordinate pressure with [[Segment Cache]] and [[Dirty Pages]].'
  },
  {
    targetTitle: 'Task Scheduler',
    initial: 'Interactive queues preempt background compaction jobs.\nBound queue depth per worker lane.',
    text: '\nSteal from the tail to preserve local cache warmth.\nReview fairness notes in [[Work Stealing]] and [[Backpressure]].'
  },
  {
    targetTitle: 'Mux Stream',
    initial: 'One transport carries control and bulk streams together.\nPriority weights prevent starvation.',
    text: '\nClamp per-stream credits during bursty uploads.\nAlign reset codes with [[Flow Control]] and [[Stream Reset]].'
  },
  {
    targetTitle: 'Render Queue',
    initial: 'Sort draw commands by clip layer to cut state churn.\nDrop stale intermediate resize frames.',
    text: '\nPrecompute vertex runs outside the paint callback.\nAudit frame drops via [[Paint Cache]] and [[Glyph Atlas]].'
  },
  {
    targetTitle: 'AST Pipeline',
    initial: 'Preserve byte spans so diagnostics stay exact.\nReuse parsed modules when mtime and hash match.',
    text: '\nFold pure branch constants before lowering bytecode.\nCompare pass order with [[Constant Fold]] and [[Source Map]].'
  },
  {
    targetTitle: 'LSM Tree',
    initial: 'Memtable flushes write immutable level-zero tables.\nBloom filters cut wasted disk lookups.',
    text: '\nPace level-one merges when write rate doubles.\nInspect merge debt via [[Compaction]] and [[Write Stall]].'
  },
  {
    targetTitle: 'Memory Arena',
    initial: 'Bump-allocate transient frame objects and reset wholesale.\nKeep alignment strict for SIMD reads.',
    text: '\nGuard arena boundaries in debug builds with canaries.\nCompare fragmentation in [[Slab Alloc]] and [[Epoch Guard]].'
  },
  {
    targetTitle: 'RPC Router',
    initial: 'Route by deadline headroom rather than round-robin.\nShed load early when queues saturate.',
    text: '\nPropagate cancel signals across downstream hops.\nTune retry caps with [[Retry Policy]] and [[Rate Limit]].'
  },
  {
    targetTitle: 'Hit Testing',
    initial: 'Walk layers top-down and exit on first opaque hit.\nKeep pointer targets at least 24 px wide.',
    text: '\nCache bounding boxes alongside the active viewport.\nTest overlap rules against [[Clip Mask]] and [[Hover Intent]].'
  },
  {
    targetTitle: 'Release Gate',
    initial: 'Block promotion when p99 drifts above 8% baseline.\nRequire clean soak metrics for two hours.',
    text: '\nAutomate rollback when crash ratio rises in canary.\nLink gate checks to [[Canary Roll]] and [[Error Budget]].'
  },
  {
    targetTitle: 'Snapshot Store',
    initial: 'Copy-on-write manifests keep point-in-time reads cheap.\nVerify checksums before pruning old runs.',
    text: '\nStream incremental deltas over idle bandwidth.\nValidate restore paths in [[Manifest File]] and [[Log Replay]].'
  },
  {
    targetTitle: 'IPC Bus',
    initial: 'Structured envelopes avoid ad-hoc string parsing.\nSeparate high-rate telemetry from commands.',
    text: '\nUse shared ring slots for large binary payloads.\nKeep timeouts tight with [[Ring Buffer]] and [[Zero-Copy Pipe]].'
  },
  {
    targetTitle: 'Session State',
    initial: 'Resume tokens carry expiry and sequence watermarks.\nReject replayed handshakes deterministically.',
    text: '\nRotate keys smoothly across active keepalive ticks.\nVerify token checks in [[Handshake]] and [[Lease Token]].'
  },
  {
    targetTitle: 'Bytecode VM',
    initial: 'Register layout cuts dispatch traffic on hot loops.\nKeep inline caches monomorphic where possible.',
    text: '\nGuard speculative paths with cheap shape checks.\nInspect fallback cost in [[Inline Cache]] and [[Deopt Guard]].'
  },
  {
    targetTitle: 'Focus Ring',
    initial: 'Keyboard traversal follows visual reading order.\nRestore prior focus when dialogs close.',
    text: '\nSkip occluded regions under docked panels cleanly.\nMap shortcuts cleanly via [[Keymap Tree]] and [[Safe Insets]].'
  },
  {
    targetTitle: 'Health Probe',
    initial: 'Liveness checks stay local and never query external peers.\nReadiness reflects queue headroom.',
    text: '\nExpose degraded state before hard timeouts fire.\nTie restart limits to [[Watchdog]] and [[Alert Budget]].'
  },
  {
    targetTitle: 'Module Graph',
    initial: 'Topological order determines init and teardown sequence.\nDetect cycles during static linking.',
    text: '\nPatch leaf exports in place without full reload.\nVerify invalidation in [[Hot Reload]] and [[Import Cycle]].'
  },
  {
    targetTitle: 'Metric Ring',
    initial: 'Fixed-size circular buckets prevent unbounded growth.\nAggregate quantiles on scrape boundaries.',
    text: '\nEmit delta counters so resets stay transparent.\nCheck retention bounds in [[Log Sampler]] and [[Heap Profile]].'
  },
  {
    targetTitle: 'Viewport Pan',
    initial: 'Apply spring damping so glides settle without overshoot.\nLock zoom pivots to the focal target.',
    text: '\nKeep active focal points clear of corner docks.\nPair motion curves with [[Scroll Physics]] and [[Drag Spring]].'
  },
  {
    targetTitle: 'Compaction',
    initial: 'Score overlapping ranges by tombstone density first.\nThrottle disk writes during interactive load.',
    text: '\nDrop expired tombstones once bottom level clears.\nCheck space gain via [[Tombstone GC]] and [[Bloom Filter]].'
  }
]

/** Enter ile doğan yeni not şablonları (20 adet, ~2.300+ karakter). */
export const NEWBORN_TEMPLATES: readonly NewbornTemplate[] = [
  {
    title: 'Adaptive Batching',
    cluster: 0,
    tags: ['#systems', '#latency'],
    related: ['Event Loop', 'Ring Buffer', 'Backpressure'],
    initial: 'Born while tuning bursty queue drains.',
    text: '\nGrow batch size under load, shrink to 1 when idle.\nCompare curves with [[Backpressure]] and [[P99 Latency]].'
  },
  {
    title: 'Segment Scrubbing',
    cluster: 1,
    tags: ['#storage', '#integrity'],
    related: ['Write-Ahead Log', 'Checksum Frame', 'Compaction'],
    initial: 'Background pass to catch silent bit flips early.',
    text: '\nThrottle reads to 15 MB/s on quiet intervals.\nReport mismatches to [[Audit Trail]] and [[Checksum Frame]].'
  },
  {
    title: 'Credit Pacing',
    cluster: 2,
    tags: ['#protocol', '#flow'],
    related: ['Mux Stream', 'Flow Control', 'Window Size'],
    initial: 'Smooths bursty sender windows across shared links.',
    text: '\nRelease credits gradually instead of large cliffs.\nMeasure queue dip via [[Flow Control]] and [[Trace Span]].'
  },
  {
    title: 'Escape Elision',
    cluster: 3,
    tags: ['#runtime', '#alloc'],
    related: ['AST Pipeline', 'Escape Check', 'Memory Arena'],
    initial: 'Stack-allocate short-lived iterators in hot paths.',
    text: '\nVerify alias bounds before skipping heap writes.\nTrack GC drop with [[GC Collector]] and [[Memory Arena]].'
  },
  {
    title: 'Anchor Layout',
    cluster: 4,
    tags: ['#interface', '#dock'],
    related: ['Layout Engine', 'Safe Insets', 'Viewport Pan'],
    initial: 'Keeps cards legible regardless of dock corner.',
    text: '\nFlip side rails cleanly when viewport narrows.\nTest bounds against [[Safe Insets]] and [[Hit Testing]].'
  },
  {
    title: 'Canary Guard',
    cluster: 5,
    tags: ['#ops', '#release'],
    related: ['Release Gate', 'Canary Roll', 'Health Probe'],
    initial: 'Automated hold when error budget burns too fast.',
    text: '\nPause stage rollout after two consecutive breaches.\nWire alerts into [[Alert Budget]] and [[Health Probe]].'
  },
  {
    title: 'Wake Coalescer',
    cluster: 0,
    tags: ['#systems', '#power'],
    related: ['Timer Wheel', 'Task Scheduler', 'Wake Coalesce'],
    initial: 'Aligns low-priority timers to shared 50 ms slots.',
    text: '\nCuts idle CPU wakeups without hurting input lag.\nCross-check jitter in [[Timer Wheel]] and [[Boot Time]].'
  },
  {
    title: 'Cold Compactor',
    cluster: 1,
    tags: ['#storage', '#tiering'],
    related: ['LSM Tree', 'Cold Tier', 'Page Cache'],
    initial: 'Packs immutable archive blocks with high ratio.',
    text: '\nBypass page cache using direct IO streams.\nVerify reads via [[Direct IO]] and [[Snapshot Store]].'
  },
  {
    title: 'Zero-RTT Guard',
    cluster: 2,
    tags: ['#protocol', '#security'],
    related: ['Handshake', 'Auth Nonce', 'Session State'],
    initial: 'Limits early data strictly to idempotent verbs.',
    text: '\nDrop duplicate tickets using a sliding bloom filter.\nReview replay notes in [[Auth Nonce]] and [[Session State]].'
  },
  {
    title: 'Inline Dispatch',
    cluster: 3,
    tags: ['#runtime', '#vm'],
    related: ['Bytecode VM', 'Inline Cache', 'Shape Table'],
    initial: 'Caches field offsets right at the call site.',
    text: '\nFall back to polymorphic table past four shapes.\nBenchmark miss cost in [[Shape Table]] and [[Flame Graph]].'
  },
  {
    title: 'Glyph Subpixel',
    cluster: 4,
    tags: ['#interface', '#type'],
    related: ['Glyph Atlas', 'Subpixel Snap', 'DPI Scale'],
    initial: 'Keeps 11-13 px mono labels crisp on 1x displays.',
    text: '\nSnap baselines to integer CSS coordinates.\nCheck atlas churn in [[Glyph Atlas]] and [[Paint Cache]].'
  },
  {
    title: 'Tail Sampler',
    cluster: 5,
    tags: ['#ops', '#traces'],
    related: ['Trace Span', 'Log Sampler', 'P99 Latency'],
    initial: 'Buffers recent spans in a bounded memory ring.',
    text: '\nKeep full trees whenever any child returns error.\nAudit memory cap in [[Metric Ring]] and [[Log Sampler]].'
  },
  {
    title: 'Queue Fencing',
    cluster: 0,
    tags: ['#systems', '#safety'],
    related: ['IPC Bus', 'Epoch Guard', 'Lock-Free Queue'],
    initial: 'Prevents stale producers writing after handoff.',
    text: '\nStamp every slot with a monotonic epoch id.\nValidate recovery via [[Epoch Guard]] and [[Watchdog]].'
  },
  {
    title: 'Delta Checkpoint',
    cluster: 1,
    tags: ['#storage', '#recovery'],
    related: ['Checkpoint Queue', 'Dirty Pages', 'Log Replay'],
    initial: 'Flushes only modified extents since last anchor.',
    text: '\nCuts crash replay time below 400 milliseconds.\nLink recovery drill to [[Log Replay]] and [[Fsync Batch]].'
  },
  {
    title: 'Deadline Budget',
    cluster: 2,
    tags: ['#protocol', '#rpc'],
    related: ['RPC Router', 'Idle Timeout', 'Backoff Jitter'],
    initial: 'Subtracts transit time before forwarding calls.',
    text: '\nAbort work early once remaining budget hits zero.\nCheck retry loops in [[Retry Storm]] and [[RPC Router]].'
  },
  {
    title: 'Partial Reload',
    cluster: 3,
    tags: ['#runtime', '#dev'],
    related: ['Hot Reload', 'Module Graph', 'Scope Tree'],
    initial: 'Swaps pure leaf bindings while keeping app state.',
    text: '\nFall back to clean reset when schema shapes differ.\nInspect graph walk in [[Module Graph]] and [[Source Map]].'
  },
  {
    title: 'Pointer Intent',
    cluster: 4,
    tags: ['#interface', '#ux'],
    related: ['Hover Intent', 'Pointer Trail', 'Drag Spring'],
    initial: 'Delays transient tooltips during fast cursor sweeps.',
    text: '\nOpen hover previews only when velocity eases.\nTune thresholds with [[Hover Intent]] and [[Focus Ring]].'
  },
  {
    title: 'Soak Harness',
    cluster: 5,
    tags: ['#ops', '#testing'],
    related: ['Soak Test', 'Chaos Fault', 'Heap Profile'],
    initial: 'Runs synthetic burst schedules for 24-hour drifts.',
    text: '\nCompare live heap slope against baseline snapshots.\nRecord anomalies in [[Heap Profile]] and [[Chaos Fault]].'
  },
  {
    title: 'Backoff Floor',
    cluster: 2,
    tags: ['#protocol', '#stability'],
    related: ['Backoff Jitter', 'Retry Policy', 'Graceful Drain'],
    initial: 'Spreads reconnect waves after upstream restarts.',
    text: '\nAdd full jitter between 80 ms and 3.2 seconds.\nVerify smooth ramp in [[Graceful Drain]] and [[Canary Roll]].'
  },
  {
    title: 'Clip Coalescing',
    cluster: 4,
    tags: ['#interface', '#perf'],
    related: ['Clip Mask', 'Dirty Rect', 'Render Queue'],
    initial: 'Merges overlapping invalid rects before repaint.',
    text: '\nFall back to full canvas when area exceeds 65%.\nWatch budget via [[Render Queue]] and [[Frame Budget]].'
  }
]
