import type { CodeScenario } from './codeData'

/** Kod sahnesi için farklı dillerdeki kurgusal sistem senaryoları (bölüm 5). */
export const SYSTEM_CODE_SCENARIOS: readonly CodeScenario[] = [
  {
    id: 'go-circuit-breaker',
    title: 'Half-open circuit breaker',
    branch: 'feat/breaker-half-open',
    tree: [
      { depth: 0, name: 'internal', dir: true },
      { depth: 1, name: 'resilience', dir: true },
      { depth: 2, name: 'breaker.go', initialStatus: 'M' },
      { depth: 2, name: 'breaker_test.go', initialStatus: 'M' },
      { depth: 2, name: 'retry.go' },
      { depth: 1, name: 'http', dir: true },
      { depth: 2, name: 'client.go', initialStatus: 'M' },
      { depth: 0, name: 'go.mod' }
    ],
    files: [
      {
        name: 'breaker.go',
        path: 'internal/resilience/breaker.go',
        baseLines: [
          'package resilience',
          '',
          'import (',
          '  "sync"',
          '  "time"',
          ')',
          '',
          'type State int',
          '',
          'const (',
          '  StateClosed State = iota',
          '  StateOpen',
          ')',
          '',
          'type Breaker struct {',
          '  mu           sync.Mutex',
          '  state        State',
          '  failures     int',
          '  threshold    int',
          '  cooldown     time.Duration',
          '  openedAt     time.Time',
          '  probeActive  bool',
          '}',
          '',
          'func (b *Breaker) Allow(now time.Time) bool {',
          '  b.mu.Lock()',
          '  defer b.mu.Unlock()',
          '  return b.state == StateClosed',
          '}',
          '',
          'func (b *Breaker) Record(ok bool, now time.Time) {',
          '  b.mu.Lock()',
          '  defer b.mu.Unlock()',
          '  if ok {',
          '    b.failures = 0',
          '    return',
          '  }',
          '  b.failures++',
          '  if b.failures >= b.threshold {',
          '    b.state = StateOpen',
          '    b.openedAt = now',
          '  }',
          '}'
        ]
      },
      {
        name: 'breaker_test.go',
        path: 'internal/resilience/breaker_test.go',
        baseLines: [
          'package resilience',
          '',
          'import (',
          '  "testing"',
          '  "time"',
          ')',
          '',
          'func TestBreakerOpensAtThreshold(t *testing.T) {',
          '  now := time.Unix(1_700_000_000, 0)',
          '  b := &Breaker{threshold: 2, cooldown: 30 * time.Second}',
          '  b.Record(false, now)',
          '  b.Record(false, now)',
          '  if b.Allow(now.Add(5 * time.Second)) {',
          '    t.Fatal("expected open breaker to reject traffic")',
          '  }',
          '}'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 24,
        removedCount: 5,
        label: 'admit single half-open probe',
        added: [
          'func (b *Breaker) Allow(now time.Time) bool {',
          '  b.mu.Lock()',
          '  defer b.mu.Unlock()',
          '  if b.state == StateClosed {',
          '    return true',
          '  }',
          '  if b.state == StateOpen && now.Sub(b.openedAt) >= b.cooldown {',
          '    b.state = StateHalfOpen',
          '    b.probeActive = true',
          '    return true',
          '  }',
          '  return b.state == StateHalfOpen && !b.probeActive',
          '}'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 16,
        removedCount: 0,
        label: 'test half-open probe after cooldown',
        added: [
          '',
          'func TestHalfOpenProbeAfterCooldown(t *testing.T) {',
          '  now := time.Unix(1_700_000_000, 0)',
          '  b := &Breaker{threshold: 1, cooldown: 10 * time.Second}',
          '  b.Record(false, now)',
          '  later := now.Add(11 * time.Second)',
          '  if !b.Allow(later) || b.Allow(later) {',
          '    t.Fatal("expected exactly one probe request")',
          '  }',
          '}'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 12,
        removedCount: 0,
        label: 'add StateHalfOpen enum',
        added: '  StateHalfOpen'
      },
      {
        pane: 0,
        anchorLine: 30,
        removedCount: 13,
        label: 'settle half-open outcome',
        added: [
          'func (b *Breaker) Record(ok bool, now time.Time) {',
          '  b.mu.Lock()',
          '  defer b.mu.Unlock()',
          '  b.probeActive = false',
          '  if ok {',
          '    b.failures = 0',
          '    b.state = StateClosed',
          '    return',
          '  }',
          '  b.failures++',
          '  if b.state == StateHalfOpen || b.failures >= b.threshold {',
          '    b.state = StateOpen',
          '    b.openedAt = now',
          '  }',
          '}'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 15,
        removedCount: 0,
        label: 'assert threshold recovery',
        added: [
          '  b.Record(true, now.Add(35*time.Second))',
          '  if !b.Allow(now.Add(36 * time.Second)) {',
          '    t.Fatal("expected breaker to close on success")',
          '  }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'go vet', command: 'go vet ./internal/...', result: '0 issues', durationMs: 590 },
      { name: 'go test', command: 'go test -race ./internal/resilience', result: '12 passed', durationMs: 1140 },
      { name: 'staticcheck', command: 'staticcheck ./internal/resilience', result: 'clean', durationMs: 630 }
    ]
  },
  {
    id: 'rust-hash-ring',
    title: 'Consistent hash ring',
    branch: 'perf/hash-ring-vnodes',
    tree: [
      { depth: 0, name: 'crates', dir: true },
      { depth: 1, name: 'router', dir: true },
      { depth: 2, name: 'src', dir: true },
      { depth: 3, name: 'hash.rs', initialStatus: 'M' },
      { depth: 3, name: 'lib.rs' },
      { depth: 3, name: 'ring.rs', initialStatus: 'M' },
      { depth: 2, name: 'Cargo.toml' },
      { depth: 0, name: 'Cargo.lock' }
    ],
    files: [
      {
        name: 'ring.rs',
        path: 'crates/router/src/ring.rs',
        baseLines: [
          'use std::collections::BTreeMap;',
          'use crate::hash::{hash_key, hash_vnode};',
          '',
          'pub struct HashRing {',
          '    slots: BTreeMap<u64, String>,',
          '}',
          '',
          'impl HashRing {',
          '    pub fn new(vnodes: usize) -> Self {',
          '        Self { slots: BTreeMap::new(), vnodes }',
          '    }',
          '',
          '    pub fn add_node(&mut self, node_id: &str) {',
          '        for replica in 0..self.vnodes {',
          '            let key = hash_vnode(node_id, replica);',
          '            self.slots.insert(key, node_id.to_string());',
          '        }',
          '    }',
          '',
          '    pub fn locate(&self, key: &[u8]) -> Option<&str> {',
          '        let slot = hash_key(key);',
          '        self.slots.get(&slot).map(String::as_str)',
          '    }',
          '',
          '    pub fn remove_node(&mut self, node_id: &str) {',
          '        let key = hash_key(node_id.as_bytes());',
          '        self.slots.remove(&key);',
          '    }',
          '}'
        ]
      },
      {
        name: 'hash.rs',
        path: 'crates/router/src/hash.rs',
        baseLines: [
          'const FNV_OFFSET: u64 = 0xcbf29ce484222325;',
          'const FNV_PRIME: u64 = 0x100000001b3;',
          '',
          'pub fn hash_key(bytes: &[u8]) -> u64 {',
          '    let mut state = FNV_OFFSET;',
          '    for &byte in bytes {',
          '        state ^= byte as u64;',
          '        state = state.wrapping_mul(FNV_PRIME);',
          '    }',
          '    state',
          '}'
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 19,
        removedCount: 4,
        label: 'wrap clockwise ring lookup',
        added: [
          '    pub fn locate(&self, key: &[u8]) -> Option<&str> {',
          '        let slot = hash_key(key);',
          '        // Walk clockwise from slot, wrapping back to the smallest key',
          '        let next = self.slots.range(slot..).next()',
          '            .or_else(|| self.slots.iter().next());',
          '        next.map(|(_, node)| node.as_str())',
          '    }'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 11,
        removedCount: 0,
        label: 'derive virtual node slot hash',
        added: [
          '',
          'pub fn hash_vnode(node_id: &str, replica: usize) -> u64 {',
          '    let mut state = hash_key(node_id.as_bytes());',
          '    for byte in (replica as u64).to_le_bytes() {',
          '        state ^= byte as u64;',
          '        state = state.wrapping_mul(FNV_PRIME);',
          '    }',
          '    state',
          '}'
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 5,
        removedCount: 0,
        label: 'store virtual node count',
        added: '    vnodes: usize,'
      },
      {
        pane: 0,
        anchorLine: 24,
        removedCount: 4,
        label: 'evict all replica slots on removal',
        added: [
          '    pub fn remove_node(&mut self, node_id: &str) {',
          '        for replica in 0..self.vnodes {',
          '            let key = hash_vnode(node_id, replica);',
          '            self.slots.remove(&key);',
          '        }',
          '    }'
        ].join('\n')
      }
    ],
    checks: [
      { name: 'cargo check', command: 'cargo check -p router', result: '0 errors', durationMs: 820 },
      { name: 'cargo test', command: 'cargo test -p router', result: '19 passed', durationMs: 1210 },
      { name: 'clippy', command: 'cargo clippy -- -D warnings', result: 'clean', durationMs: 740 }
    ]
  },
  {
    id: 'python-dag-scheduler',
    title: 'Async DAG task runner',
    branch: 'feat/dag-parallel-waves',
    tree: [
      { depth: 0, name: 'scheduler', dir: true },
      { depth: 1, name: '__init__.py' },
      { depth: 1, name: 'dag.py', initialStatus: 'M' },
      { depth: 1, name: 'worker.py' },
      { depth: 0, name: 'tests', dir: true },
      { depth: 1, name: 'test_dag.py', initialStatus: 'M' },
      { depth: 0, name: 'pyproject.toml' }
    ],
    files: [
      {
        name: 'dag.py',
        path: 'scheduler/dag.py',
        baseLines: [
          'from collections import defaultdict, deque',
          'from dataclasses import dataclass',
          'import asyncio',
          '',
          '@dataclass(frozen=True)',
          'class TaskNode:',
          '    name: str',
          '    deps: tuple[str, ...]',
          '',
          'def plan_waves(nodes: list[TaskNode]) -> list[list[str]]:',
          '    return [[node.name] for node in nodes]',
          '',
          'async def run_dag(nodes: list[TaskNode], worker) -> dict[str, object]:',
          '    results: dict[str, object] = {}',
          '    for wave in plan_waves(nodes):',
          '        outputs = await asyncio.gather(*(worker(name, results) for name in wave))',
          '        for name, value in zip(wave, outputs):',
          '            results[name] = value',
          '    return results'
        ]
      },
      {
        name: 'test_dag.py',
        path: 'tests/test_dag.py',
        baseLines: [
          'import pytest',
          'from scheduler.dag import CycleError, TaskNode, plan_waves',
          '',
          'def test_linear_chain_produces_single_item_waves():',
          '    nodes = [',
          "        TaskNode('fetch', ()),",
          "        TaskNode('parse', ('fetch',)),",
          "        TaskNode('store', ('parse',)),",
          '    ]',
          "    assert plan_waves(nodes) == [['fetch'], ['parse'], ['store']]"
        ]
      }
    ],
    hunks: [
      {
        pane: 0,
        anchorLine: 9,
        removedCount: 2,
        label: 'build topological waves with cycle check',
        added: [
          'def plan_waves(nodes: list[TaskNode]) -> list[list[str]]:',
          '    indegree = {n.name: len(n.deps) for n in nodes}',
          '    children: dict[str, list[str]] = defaultdict(list)',
          '    for node in nodes:',
          '        for dep in node.deps:',
          '            children[dep].append(node.name)',
          '    ready = deque(name for name, deg in indegree.items() if deg == 0)',
          '    waves: list[list[str]] = []',
          '    seen = 0',
          '    while ready:',
          '        wave = [ready.popleft() for _ in range(len(ready))]',
          '        waves.append(wave)',
          '        seen += len(wave)',
          '        for name in wave:',
          '            for child in children[name]:',
          '                indegree[child] -= 1',
          '                if indegree[child] == 0:',
          '                    ready.append(child)',
          '    if seen != len(nodes):',
          "        raise CycleError('dependency cycle detected')",
          '    return waves'
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 10,
        removedCount: 0,
        label: 'test diamond wave parallelism',
        added: [
          '',
          'def test_diamond_groups_independent_tasks():',
          '    nodes = [',
          "        TaskNode('root', ()),",
          "        TaskNode('left', ('root',)),",
          "        TaskNode('right', ('root',)),",
          "        TaskNode('join', ('left', 'right')),",
          '    ]',
          "    assert plan_waves(nodes) == [['root'], ['left', 'right'], ['join']]"
        ].join('\n')
      },
      {
        pane: 0,
        anchorLine: 4,
        removedCount: 0,
        label: 'define CycleError exception',
        added: [
          'class CycleError(ValueError):',
          '    pass',
          ''
        ].join('\n')
      },
      {
        pane: 1,
        anchorLine: 3,
        removedCount: 0,
        label: 'test cycle rejection',
        added: [
          'def test_raises_on_dependency_cycle():',
          '    nodes = [',
          "        TaskNode('a', ('b',)),",
          "        TaskNode('b', ('a',)),",
          '    ]',
          '    with pytest.raises(CycleError):',
          '        plan_waves(nodes)',
          ''
        ].join('\n')
      }
    ],
    checks: [
      { name: 'mypy', command: 'mypy scheduler/', result: '0 errors', durationMs: 690 },
      { name: 'pytest', command: 'pytest tests/test_dag.py', result: '14 passed', durationMs: 950 },
      { name: 'ruff', command: 'ruff check scheduler tests', result: 'clean', durationMs: 410 }
    ]
  }
]
