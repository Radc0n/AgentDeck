import { seededRandom } from '../theme'

export type LabelAnchor = 'left' | 'right' | 'top' | 'bottom'

export interface WorldRegion {
  readonly id: number
  readonly code: string
  readonly name: string
  readonly lon: number
  readonly lat: number
  readonly anchor: LabelAnchor
  readonly initial: boolean
}

// Çakışmasız etiket yerleşimiyle 17 küresel bölge (12 başlangıç + 5 açılabilir).
export const WORLD_REGIONS: readonly WorldRegion[] = [
  { id: 0, code: 'SFO', name: 'US West', lon: -122.4, lat: 37.8, anchor: 'left', initial: true },
  { id: 1, code: 'IAD', name: 'US East', lon: -77.4, lat: 39.0, anchor: 'right', initial: true },
  { id: 2, code: 'GRU', name: 'Sao Paulo', lon: -46.6, lat: -23.5, anchor: 'right', initial: true },
  { id: 3, code: 'LHR', name: 'London', lon: -0.1, lat: 51.5, anchor: 'left', initial: true },
  { id: 4, code: 'ARN', name: 'Stockholm', lon: 18.1, lat: 59.3, anchor: 'top', initial: true },
  { id: 5, code: 'IST', name: 'Istanbul', lon: 29.0, lat: 41.0, anchor: 'right', initial: true },
  { id: 6, code: 'JNB', name: 'Johannesburg', lon: 28.0, lat: -26.2, anchor: 'right', initial: true },
  { id: 7, code: 'DXB', name: 'Dubai', lon: 55.3, lat: 25.2, anchor: 'top', initial: true },
  { id: 8, code: 'BOM', name: 'Mumbai', lon: 72.9, lat: 19.1, anchor: 'bottom', initial: true },
  { id: 9, code: 'SIN', name: 'Singapore', lon: 103.8, lat: 1.3, anchor: 'right', initial: true },
  { id: 10, code: 'HND', name: 'Tokyo', lon: 139.8, lat: 35.7, anchor: 'right', initial: true },
  { id: 11, code: 'SYD', name: 'Sydney', lon: 151.2, lat: -33.9, anchor: 'left', initial: true },
  { id: 12, code: 'HKG', name: 'Hong Kong', lon: 114.2, lat: 22.3, anchor: 'left', initial: false },
  { id: 13, code: 'MEX', name: 'Mexico City', lon: -99.1, lat: 19.4, anchor: 'left', initial: false },
  { id: 14, code: 'LOS', name: 'Lagos', lon: 3.4, lat: 6.5, anchor: 'left', initial: false },
  { id: 15, code: 'SCL', name: 'Santiago', lon: -70.6, lat: -33.4, anchor: 'left', initial: false },
  { id: 16, code: 'YVR', name: 'Vancouver', lon: -123.1, lat: 49.3, anchor: 'top', initial: false }
]

// Başlangıçta kurulu sakin omurga bağlantıları.
export const INITIAL_LINKS: readonly (readonly [number, number])[] = [
  [0, 1], [0, 2], [1, 3], [1, 2], [3, 4], [3, 5], [3, 6],
  [4, 5], [5, 7], [7, 8], [7, 6], [8, 9], [9, 10], [9, 11], [10, 11], [2, 6]
]

const SERVICES = [
  'edge-sync', 'tile-cdn', 'rpc-mesh', 'auth-pop', 'geo-cache', 'ledger-rep',
  'dns-any', 'stream-in', 'index-rep', 'queue-fed', 'media-pop', 'trace-agg',
  'vault-key', 'blob-pull', 'state-fan', 'route-chk'
] as const

export interface FlowSpec {
  readonly dstBias: number
  readonly service: string
  readonly flightMs: number
  readonly jitterMs: number
}

/** 1800 tuş vuruşluk tekrarlanabilir, karıştırılmış akış planı üretir. */
export function buildFlowSchedule(seed: number, count = 1800): FlowSpec[] {
  const rand = seededRandom(seed ^ 0x3b71a2)
  const list: FlowSpec[] = []
  for (let i = 0; i < count; i++) {
    const service = SERVICES[(i + Math.floor(rand() * SERVICES.length)) % SERVICES.length]
    const dstBias = Math.floor(rand() * 1000)
    // Uçuş süresi 3.1 - 4.5 sn aralığında sakin ilerler.
    const flightMs = Math.round(3100 + rand() * 1400)
    const jitterMs = Math.round((rand() - 0.5) * 14)
    list.push({ dstBias, service, flightMs, jitterMs })
  }
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}

export function buildShuffledOrder(seed: number, items: readonly number[]): number[] {
  const rand = seededRandom(seed ^ 0x91e5d3)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}
