import { seededRandom } from '../theme'
import { flowEdits, type FlowEdit } from './flowScripts'
export type { FlowEdit } from './flowScripts'

export interface FlowNode {
  id: number
  region: number
  x: number
  y: number
  title: string
  kind: string
  file: string
}
export interface FlowRegion {
  name: string
  detail: string
  x: number
  y: number
  width: number
  height: number
  nodes: FlowNode[]
  route: number[]
  stage: number
  elapsed: number
  duration: number
  rest: number
  cycles: number
  failedNode: number
  skippedNode: number
  retried: boolean
  returning: number
}
export interface FlowEdge {
  from: FlowNode
  to: FlowNode
  long: boolean
}
interface RegionDesign {
  name: string
  detail: string
  nodes: [number, number, string, string][]
  edges: [number, number][]
}
const designs: RegionDesign[] = [
  {
    name: "AUTH",
    detail: "Session & identity",
    nodes: [
      [0, 210, "Session policy", "prompt"],
      [190, 210, "Trust boundary", "plan"],
      [380, 210, "Token parser", "agent"],
      [570, 210, "Session store", "file"],
      [760, 210, "Expiry contract", "checks"],
      [950, 210, "Publish policy", "commit"],
      [380, 370, "Cookie audit", "agent"],
      [570, 370, "Browser fixture", "file"],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 4]]
  },
  {
    name: "QUEUE",
    detail: "Five workers \u00b7 one delivery guarantee",
    nodes: [
      [0, 270, "Batch contract", "prompt"],
      [200, 270, "Partition plan", "plan"],
      [410, 90, "Lease worker", "agent"],
      [410, 180, "Retry worker", "agent"],
      [410, 270, "Delay worker", "agent"],
      [410, 360, "Drain worker", "agent"],
      [410, 450, "Dead letter", "agent"],
      [650, 270, "Delivery spec", "file"],
      [850, 270, "Join results", "checks"],
      [1040, 270, "Ship workers", "commit"],
    ],
    edges: [[0, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7], [7, 8], [8, 9]]
  },
  {
    name: "SEARCH",
    detail: "Parallel index & ranking lanes",
    nodes: [
      [0, 170, "Index request", "prompt"],
      [200, 170, "Shard planner", "plan"],
      [420, 130, "Index builder", "agent"],
      [420, 390, "Rank tuner", "agent"],
      [640, 390, "Index fixture", "file"],
      [640, 130, "Rank weights", "file"],
      [850, 260, "Relevance gate", "checks"],
      [1040, 260, "Promote index", "commit"],
    ],
    edges: [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 6], [6, 7]]
  },
  {
    name: "BILLING",
    detail: "Reconciliation \u00b7 bounded retry loop",
    nodes: [
      [0, 190, "Ledger request", "prompt"],
      [190, 190, "Balance plan", "plan"],
      [380, 190, "Reconcile rows", "agent"],
      [570, 190, "Ledger patch", "file"],
      [760, 190, "Balance gate", "checks"],
      [950, 190, "Post ledger", "commit"],
      [760, 390, "Inspect delta", "agent"],
      [570, 390, "Repair fixture", "file"],
      [950, 390, "Audit receipt", "file"],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 2], [4, 5], [4, 6], [6, 7], [7, 2], [5, 8]]
  },
  {
    name: "SYNC",
    detail: "Replica convergence diamond",
    nodes: [
      [0, 290, "Sync intent", "prompt"],
      [200, 290, "Conflict plan", "plan"],
      [420, 130, "Local merge", "agent"],
      [420, 430, "Remote merge", "agent"],
      [640, 130, "Version vector", "file"],
      [640, 430, "Conflict fixture", "file"],
      [850, 290, "Convergence", "checks"],
      [1040, 290, "Advance cursor", "commit"],
    ],
    edges: [[0, 1], [1, 2], [1, 3], [2, 4], [3, 5], [4, 6], [5, 6], [6, 7]]
  },
  {
    name: "DEPLOY",
    detail: "Small release \u00b7 hotfix path",
    nodes: [
      [120, 190, "Hotfix scope", "prompt"],
      [350, 190, "Patch runner", "agent"],
      [580, 190, "Release hook", "file"],
      [580, 370, "Smoke probe", "checks"],
      [820, 370, "Promote canary", "commit"],
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [3, 1]]
  },
  {
    name: "STORAGE",
    detail: "Object lifecycle \u00b7 compact service mesh",
    nodes: [
      [0, 260, "Retention brief", "prompt"],
      [190, 260, "Lifecycle plan", "plan"],
      [380, 100, "Sweep objects", "agent"],
      [380, 260, "Compact chunks", "agent"],
      [380, 420, "Verify hashes", "agent"],
      [570, 100, "Expiry table", "file"],
      [570, 260, "Chunk manifest", "file"],
      [570, 420, "Digest fixture", "file"],
      [760, 100, "Retention gate", "checks"],
      [760, 260, "Readback gate", "checks"],
      [760, 420, "Integrity gate", "checks"],
      [990, 260, "Seal snapshot", "commit"],
    ],
    edges: [[0, 1], [1, 2], [1, 3], [1, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9], [7, 10], [5, 9], [6, 10], [8, 11], [9, 11], [10, 11]]
  },
 ]

export function makeFlowWorld(seed: number) {
  const random = seededRandom(seed)
  const regions: FlowRegion[] = []
  const nodes: FlowNode[] = []
  const edges: FlowEdge[] = []
  designs.forEach((design, regionIndex) => {
    const x = regionIndex % 3 * 1380
    const y = Math.floor(regionIndex / 3) * 780
    const region: FlowRegion = {
      name: design.name, detail: design.detail, x, y,
      width: Math.max(...design.nodes.map(node => node[0])) + 190,
      height: Math.max(...design.nodes.map(node => node[1])) + 100,
      route: regionIndex === 0 ? [0, 1, 2, 3, 6, 7, 4, 5] : design.nodes.map((_, index) => index),
      nodes: [], stage: -1, elapsed: 0, duration: 8000,
      rest: random() * 30000, cycles: 0, failedNode: -1,
      skippedNode: -1, retried: false, returning: -1
    }
    for (const [offsetX, offsetY, title, kind] of design.nodes) {
      const node: FlowNode = {
        id: nodes.length, region: regionIndex, x: x + offsetX, y: y + offsetY,
        title, kind, file: `${design.name.toLowerCase()}/${title.toLowerCase().replaceAll(' ', '-')}.ts`
      }
      nodes.push(node)
      region.nodes.push(node)
    }
    for (const [from, to] of design.edges) {
      edges.push({ from: region.nodes[from], to: region.nodes[to], long: false })
    }
    regions.push(region)
  })
  for (let index = 1; index < regions.length; index++) {
    edges.push({ from: regions[index - 1].nodes.at(-1)!, to: regions[index].nodes[0], long: true })
  }
  const edits: FlowEdit[] = [...flowEdits]
  for (let index = edits.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[edits[index], edits[other]] = [edits[other], edits[index]]
  }
  return { regions, nodes, edges, edits }
}
