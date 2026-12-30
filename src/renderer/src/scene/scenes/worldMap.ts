// Dünya haritası kara maskesi ve izdüşüm yardımcıları.
export const MAP_COLS = 148
export const MAP_ROWS = 66
export const LON_MIN = -168
export const LON_MAX = 180
export const LAT_MIN = -56
export const LAT_MAX = 76

type Ring = readonly (readonly [number, number])[]

// Kıtalar ve büyük adalar için sadeleştirilmiş boylam/enlem çokgenleri.
const LAND_POLYGONS: readonly Ring[] = [
  // Kuzey ve Orta Amerika
  [
    [-166, 60], [-164, 65], [-161, 69], [-156, 71], [-141, 70], [-130, 69],
    [-120, 68], [-110, 68], [-95, 68], [-88, 63], [-94, 59], [-90, 56],
    [-82, 54], [-79, 51], [-78, 56], [-74, 61], [-66, 60], [-60, 54],
    [-55, 52], [-53, 47], [-60, 46], [-66, 44], [-70, 42], [-74, 40],
    [-75, 36], [-80, 32], [-81, 25], [-83, 27], [-84, 30], [-90, 29],
    [-97, 26], [-97, 21], [-94, 18], [-90, 21], [-87, 21], [-88, 16],
    [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-85, 10], [-92, 14],
    [-105, 19], [-109, 24], [-112, 29], [-114, 31], [-111, 25], [-114, 24],
    [-117, 32], [-121, 35], [-124, 41], [-124, 48], [-129, 53], [-135, 57],
    [-141, 60], [-151, 59], [-159, 56], [-163, 55]
  ],
  // Grönland
  [
    [-44, 60], [-52, 64], [-55, 70], [-64, 75], [-46, 76], [-22, 75],
    [-19, 70], [-25, 67], [-36, 64]
  ],
  // Baffin ve Arktik adaları
  [[-84, 72], [-72, 73], [-62, 67], [-66, 62], [-76, 64], [-82, 68]],
  [[-120, 73], [-104, 73], [-102, 69], [-117, 69]],
  // Küba ve Karayipler
  [[-85, 22], [-75, 20], [-74, 21], [-83, 23]],
  [[-74, 18], [-68, 18], [-69, 20], [-73, 20]],
  // Güney Amerika
  [
    [-78, 9], [-74, 11], [-69, 12], [-62, 10], [-52, 5], [-48, 0],
    [-40, -3], [-35, -6], [-35, -10], [-39, -15], [-41, -22], [-48, -26],
    [-53, -33], [-58, -38], [-65, -42], [-67, -49], [-68, -54], [-72, -55],
    [-75, -49], [-73, -40], [-71, -30], [-71, -18], [-77, -12], [-81, -5],
    [-80, 1], [-78, 5]
  ],
  // İzlanda
  [[-24, 64], [-14, 64], [-14, 66], [-23, 66]],
  // Britanya ve İrlanda
  [[-6, 50], [1, 51], [1, 55], [-2, 58], [-6, 58], [-5, 54]],
  [[-10, 52], [-6, 52], [-6, 55], [-10, 54]],
  // İskandinavya
  [
    [5, 60], [10, 59], [13, 56], [17, 56], [19, 60], [21, 64], [24, 65],
    [22, 61], [29, 60], [31, 66], [30, 70], [22, 71], [14, 68], [8, 63]
  ],
  // Kıta Avrupası ve Asya ana karası (Akdeniz ve Kızıldeniz belirgin)
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [10, 57],
    [13, 54], [19, 54], [24, 57], [28, 60], [38, 64], [44, 67], [58, 69],
    [68, 72], [84, 73], [104, 75], [126, 73], [148, 71], [170, 69], [178, 66],
    [164, 60], [160, 52], [156, 52], [153, 58], [142, 59], [136, 53],
    [140, 48], [135, 43], [130, 42], [129, 35], [126, 35], [125, 39],
    [121, 40], [118, 38], [122, 37], [120, 34], [122, 31], [120, 26],
    [114, 22], [108, 21], [109, 15], [109, 11], [105, 9], [101, 13],
    [103, 5], [104, 1], [101, 3], [98, 10], [97, 16], [92, 21], [88, 22],
    [82, 16], [78, 8], [73, 18], [68, 24], [62, 25], [56, 26], [51, 29],
    [54, 24], [59, 22], [53, 16], [45, 13], [41, 19], [37, 27], [36, 32],
    [36, 36], [27, 37], [26, 40], [23, 38], [21, 39], [19, 42], [14, 46],
    [15, 43], [18, 40], [16, 38], [13, 41], [9, 44], [4, 43], [-1, 37], [-5, 36]
  ],
  // Afrika (Kızıldeniz ve Akdeniz ayrımı temiz)
  [
    [-17, 15], [-16, 21], [-11, 28], [-6, 35], [10, 36], [12, 32], [20, 31],
    [32, 30], [33, 25], [37, 17], [42, 12], [51, 11], [47, 5], [41, -2],
    [40, -11], [35, -20], [32, -28], [26, -34], [18, -34], [15, -26],
    [12, -16], [12, -6], [9, 3], [2, 6], [-8, 5], [-13, 9]
  ],
  // Madagaskar
  [[44, -25], [47, -25], [50, -14], [48, -13], [44, -19]],
  // Sri Lanka
  [[80, 6], [82, 7], [81, 10], [80, 9]],
  // Japonya
  [[130, 31], [134, 34], [140, 35], [142, 40], [145, 44], [141, 44], [139, 39], [135, 36], [130, 34]],
  // Tayvan ve Filipinler
  [[120, 22], [122, 22], [122, 25], [121, 25]],
  [[120, 14], [123, 13], [125, 7], [123, 6], [122, 11], [120, 18], [122, 18]],
  // Endonezya ve Yeni Gine
  [[95, 5], [99, 3], [105, -5], [103, -6], [98, 0]],
  [[106, -6], [114, -7], [114, -9], [106, -8]],
  [[109, 1], [116, 6], [119, 2], [116, -4], [110, -3]],
  [[119, -5], [123, -1], [125, 1], [121, 1], [119, -2]],
  [[132, -2], [141, -3], [150, -10], [145, -9], [137, -6], [132, -4]],
  // Avustralya
  [
    [114, -22], [122, -18], [130, -12], [136, -13], [137, -16], [141, -17],
    [142, -11], [146, -18], [153, -27], [151, -34], [147, -38], [140, -37],
    [135, -34], [129, -32], [122, -34], [115, -34], [114, -28]
  ],
  // Tazmanya
  [[145, -41], [148, -41], [148, -43], [145, -43]],
  // Yeni Zelanda
  [[173, -35], [178, -38], [175, -41], [174, -39]],
  [[167, -46], [171, -45], [174, -41], [171, -42], [168, -44]]
]

function pointInRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const crosses = (yi > lat) !== (yj > lat)
    if (crosses && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

// 0: deniz, 1: kara içi, 2: kıyı çizgisi.
function buildLandMask(): Uint8Array {
  const raw = new Uint8Array(MAP_COLS * MAP_ROWS)
  for (let row = 0; row < MAP_ROWS; row++) {
    const lat = LAT_MAX - ((row + 0.5) / MAP_ROWS) * (LAT_MAX - LAT_MIN)
    for (let col = 0; col < MAP_COLS; col++) {
      const lon = LON_MIN + ((col + 0.5) / MAP_COLS) * (LON_MAX - LON_MIN)
      for (let p = 0; p < LAND_POLYGONS.length; p++) {
        if (pointInRing(lon, lat, LAND_POLYGONS[p])) {
          raw[row * MAP_COLS + col] = 1
          break
        }
      }
    }
  }
  const mask = new Uint8Array(MAP_COLS * MAP_ROWS)
  for (let row = 0; row < MAP_ROWS; row++) {
    for (let col = 0; col < MAP_COLS; col++) {
      const idx = row * MAP_COLS + col
      if (raw[idx] === 0) continue
      const isEdge =
        row === 0 || row === MAP_ROWS - 1 || col === 0 || col === MAP_COLS - 1 ||
        raw[idx - 1] === 0 || raw[idx + 1] === 0 ||
        raw[idx - MAP_COLS] === 0 || raw[idx + MAP_COLS] === 0
      mask[idx] = isEdge ? 2 : 1
    }
  }
  return mask
}

export const LAND_MASK: Uint8Array = buildLandMask()

export interface MapRect {
  x: number
  y: number
  width: number
  height: number
}

export function projectLonLat(lon: number, lat: number, rect: MapRect): { x: number; y: number } {
  const u = (lon - LON_MIN) / (LON_MAX - LON_MIN)
  const v = (LAT_MAX - lat) / (LAT_MAX - LAT_MIN)
  return {
    x: rect.x + u * rect.width,
    y: rect.y + v * rect.height
  }
}

/** İki nokta arasındaki büyük daire mesafesinden gerçekçi gecikme (ms). */
export function routeLatencyMs(lonA: number, latA: number, lonB: number, latB: number): number {
  const rad = Math.PI / 180
  const dLat = (latB - latA) * rad
  const dLon = (lonB - lonA) * rad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(latA * rad) * Math.cos(latB * rad) * Math.sin(dLon / 2) ** 2
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(14 + km * 0.0112)
}
