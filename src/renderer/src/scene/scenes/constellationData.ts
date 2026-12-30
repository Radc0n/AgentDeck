import { seededRandom } from '../theme'

export interface FieldStar {
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly alpha: number
  readonly layer: 0 | 1 | 2
  readonly tint: string
}

export interface StarterConstellation {
  readonly name: string
  readonly code: string
  readonly cx: number
  readonly cy: number
  readonly stars: readonly { dx: number; dy: number; mag: number }[]
  readonly edges: readonly [number, number][]
}

export interface ShapeBlueprint {
  readonly kind: string
  readonly stars: readonly { dx: number; dy: number; mag: number }[]
  /** Her kenar [a, b] için a < b; yıldız b tamamlanınca kenar çizilir. */
  readonly edges: readonly [number, number][]
}

/** 52 kurgusal/astronomik takımyıldız adı — uzun seanslarda tekrar etmez. */
export const CONSTELLATION_NAMES: readonly string[] = [
  'VELA MINOR', 'LYRA DRIFT', 'CYGNUS VEIL', 'DRACO FOLD', 'CETUS RIDGE',
  'AURIGA TRACE', 'CORVUS DEEP', 'PYXIS GATE', 'SERPENS ARC', 'CARINA SPAN',
  'LACERTA RIM', 'AQUILA CREST', 'PAVO REACH', 'NORMA FIELD', 'COLUMBA HALO',
  'VOLANS WAKE', 'ANTLIA WELL', 'SCUTUM EDGE', 'DORADO TIDE', 'RETICULUM V',
  'MUSCA DRIFT', 'MENSA SHELF', 'TUCANA RING', 'HYDRUS STEP', 'CIRCINUS IX',
  'DELPHINUS II', 'EQUULEUS ARC', 'SAGITTA BEAM', 'VULPECULA IV', 'LYNX CORRIDOR',
  'CAMELUS RISE', 'APUS MERIDIAN', 'INDUS TRAIL', 'GRUS BRIDGE', 'PHOENIX ASH',
  'FORNAX GLOW', 'CAELUM LINE', 'HOROLOGIUM', 'PICTOR PLANE', 'PUPPIS STERN',
  'MONOCEROS VI', 'SEXTANS NODE', 'CRATER RIM', 'CORONA BOREAL', 'TRIANGULUM X',
  'ARIES CREST', 'PERSEUS BEND', 'CEPHEUS CROWN', 'CASSIOPEIA W', 'BOOTES PATH',
  'HERCULES KEY', 'OPHIUCHUS IX'
]

export const GREEK_CODES: readonly string[] = [
  'α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ', 'ν', 'ξ', 'π', 'ρ', 'σ', 'τ', 'φ', 'ψ', 'ω'
]

/** 12 farklı astronomik şekil şablonu (6–11 yıldız, kompakt yarıçap <= 110 px). */
export const CONSTELLATION_SHAPES: readonly ShapeBlueprint[] = [
  {
    kind: 'dipper',
    stars: [
      { dx: -82, dy: -26, mag: 0.86 },
      { dx: -44, dy: -38, mag: 0.8 },
      { dx: -10, dy: -16, mag: 0.94 },
      { dx: 16, dy: 20, mag: 0.78 },
      { dx: 72, dy: 34, mag: 0.84 },
      { dx: 86, dy: -14, mag: 0.96 },
      { dx: 34, dy: -28, mag: 0.76 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [2, 6]]
  },
  {
    kind: 'kite',
    stars: [
      { dx: 0, dy: -76, mag: 0.98 },
      { dx: 52, dy: -18, mag: 0.82 },
      { dx: 0, dy: 38, mag: 0.88 },
      { dx: -52, dy: -18, mag: 0.84 },
      { dx: -24, dy: 74, mag: 0.74 },
      { dx: 24, dy: 88, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [0, 3], [2, 4], [4, 5]]
  },
  {
    kind: 'zigzag',
    stars: [
      { dx: -92, dy: -26, mag: 0.82 },
      { dx: -54, dy: 32, mag: 0.94 },
      { dx: -18, dy: -36, mag: 0.88 },
      { dx: 22, dy: 28, mag: 0.96 },
      { dx: 62, dy: -34, mag: 0.84 },
      { dx: 96, dy: 16, mag: 0.76 },
      { dx: 20, dy: 72, mag: 0.7 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [3, 6]]
  },
  {
    kind: 'cross',
    stars: [
      { dx: 0, dy: 0, mag: 1.0 },
      { dx: 0, dy: -66, mag: 0.88 },
      { dx: 0, dy: 72, mag: 0.84 },
      { dx: -58, dy: -16, mag: 0.86 },
      { dx: -94, dy: -46, mag: 0.74 },
      { dx: 58, dy: -14, mag: 0.86 },
      { dx: 94, dy: -44, mag: 0.76 },
      { dx: 36, dy: 52, mag: 0.7 }
    ],
    edges: [[0, 1], [0, 2], [0, 3], [3, 4], [0, 5], [5, 6], [2, 7]]
  },
  {
    kind: 'ring-tail',
    stars: [
      { dx: -56, dy: -14, mag: 0.82 },
      { dx: -34, dy: -56, mag: 0.92 },
      { dx: 16, dy: -62, mag: 0.84 },
      { dx: 52, dy: -24, mag: 0.96 },
      { dx: 38, dy: 26, mag: 0.8 },
      { dx: -12, dy: 36, mag: 0.86 },
      { dx: -54, dy: 64, mag: 0.74 },
      { dx: -92, dy: 44, mag: 0.72 },
      { dx: 88, dy: 54, mag: 0.76 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 5], [5, 6], [6, 7], [4, 8]]
  },
  {
    kind: 'hourglass',
    stars: [
      { dx: -26, dy: 0, mag: 0.92 },
      { dx: 0, dy: -4, mag: 0.96 },
      { dx: 26, dy: -8, mag: 0.9 },
      { dx: -56, dy: -68, mag: 0.94 },
      { dx: 52, dy: -62, mag: 0.84 },
      { dx: -52, dy: 64, mag: 0.86 },
      { dx: 58, dy: 60, mag: 0.96 },
      { dx: 0, dy: -94, mag: 0.74 },
      { dx: 88, dy: -22, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [0, 3], [2, 4], [3, 4], [0, 5], [2, 6], [5, 6], [3, 7], [4, 7], [4, 8]]
  },
  {
    kind: 'trident',
    stars: [
      { dx: 0, dy: 82, mag: 0.82 },
      { dx: 0, dy: 26, mag: 0.88 },
      { dx: 0, dy: -24, mag: 0.98 },
      { dx: 0, dy: -84, mag: 0.86 },
      { dx: -56, dy: -36, mag: 0.84 },
      { dx: -72, dy: -82, mag: 0.78 },
      { dx: 56, dy: -36, mag: 0.84 },
      { dx: 72, dy: -82, mag: 0.78 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [2, 6], [6, 7]]
  },
  {
    kind: 'crescent',
    stars: [
      { dx: -74, dy: -56, mag: 0.84 },
      { dx: -38, dy: -24, mag: 0.78 },
      { dx: -16, dy: 20, mag: 0.96 },
      { dx: 24, dy: 52, mag: 0.86 },
      { dx: 72, dy: 44, mag: 0.82 },
      { dx: 84, dy: -8, mag: 0.76 },
      { dx: 26, dy: -46, mag: 0.92 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 6], [5, 6]]
  },
  {
    kind: 'twin-rhombus',
    stars: [
      { dx: -78, dy: -16, mag: 0.96 },
      { dx: -32, dy: -48, mag: 0.82 },
      { dx: -14, dy: 8, mag: 0.88 },
      { dx: -56, dy: 42, mag: 0.76 },
      { dx: 38, dy: -32, mag: 0.84 },
      { dx: 82, dy: -4, mag: 0.92 },
      { dx: 46, dy: 44, mag: 0.8 },
      { dx: 2, dy: 72, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [0, 3], [2, 4], [4, 5], [5, 6], [2, 6], [6, 7]]
  },
  {
    kind: 'hook',
    stars: [
      { dx: -78, dy: -66, mag: 0.88 },
      { dx: -44, dy: -40, mag: 0.96 },
      { dx: -10, dy: -16, mag: 0.84 },
      { dx: 22, dy: 12, mag: 0.82 },
      { dx: 46, dy: 48, mag: 0.86 },
      { dx: 82, dy: 52, mag: 0.78 },
      { dx: 96, dy: 18, mag: 0.92 },
      { dx: 74, dy: -8, mag: 0.74 },
      { dx: -86, dy: -22, mag: 0.78 },
      { dx: -48, dy: -84, mag: 0.76 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [1, 8], [1, 9]]
  },
  {
    kind: 'pentagon-beacon',
    stars: [
      { dx: -42, dy: -36, mag: 0.88 },
      { dx: 20, dy: -52, mag: 0.96 },
      { dx: 58, dy: -4, mag: 0.84 },
      { dx: 18, dy: 46, mag: 0.8 },
      { dx: -40, dy: 30, mag: 0.86 },
      { dx: 96, dy: -42, mag: 0.74 },
      { dx: -84, dy: 62, mag: 0.76 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4], [2, 5], [4, 6]]
  },
  {
    kind: 'lantern',
    stars: [
      { dx: 0, dy: -68, mag: 0.96 },
      { dx: 44, dy: -34, mag: 0.84 },
      { dx: 44, dy: 28, mag: 0.86 },
      { dx: 0, dy: 64, mag: 0.9 },
      { dx: -44, dy: 28, mag: 0.82 },
      { dx: -44, dy: -34, mag: 0.84 },
      { dx: 0, dy: -4, mag: 0.98 },
      { dx: 92, dy: -48, mag: 0.74 },
      { dx: 94, dy: 14, mag: 0.72 },
      { dx: -92, dy: -48, mag: 0.74 },
      { dx: -94, dy: 14, mag: 0.72 }
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 5],
      [0, 6], [3, 6], [1, 7], [2, 8], [5, 9], [4, 10]
    ]
  }
]

/** Başlangıçta gökyüzünün boş görünmemesi için geniş aralıklı (>=340px) 7 takımyıldız. */
export const STARTER_CONSTELLATIONS: readonly StarterConstellation[] = [
  {
    name: 'CYGNUS VEIL',
    code: 'α',
    cx: -490,
    cy: -220,
    stars: [
      { dx: -88, dy: -20, mag: 0.92 },
      { dx: -30, dy: -44, mag: 0.78 },
      { dx: 12, dy: -6, mag: 1.0 },
      { dx: 70, dy: -34, mag: 0.82 },
      { dx: 46, dy: 42, mag: 0.74 },
      { dx: -42, dy: 36, mag: 0.7 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [2, 4], [2, 5]]
  },
  {
    name: 'VELA MINOR',
    code: 'β',
    cx: 480,
    cy: -225,
    stars: [
      { dx: -72, dy: 26, mag: 0.8 },
      { dx: -22, dy: -36, mag: 0.95 },
      { dx: 42, dy: -50, mag: 0.76 },
      { dx: 82, dy: 12, mag: 0.88 },
      { dx: 16, dy: 44, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]
  },
  {
    name: 'LYRA DRIFT',
    code: 'γ',
    cx: 455,
    cy: 195,
    stars: [
      { dx: -64, dy: -42, mag: 0.96 },
      { dx: -10, dy: -16, mag: 0.84 },
      { dx: 48, dy: -32, mag: 0.76 },
      { dx: 60, dy: 30, mag: 0.86 },
      { dx: -4, dy: 46, mag: 0.75 },
      { dx: -58, dy: 20, mag: 0.7 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1], [4, 5]]
  },
  {
    name: 'DRACO FOLD',
    code: 'δ',
    cx: -415,
    cy: 165,
    stars: [
      { dx: -78, dy: -48, mag: 0.82 },
      { dx: -34, dy: -16, mag: 0.76 },
      { dx: 16, dy: -38, mag: 0.92 },
      { dx: 58, dy: 6, mag: 0.84 },
      { dx: 18, dy: 48, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]]
  },
  {
    name: 'PYXIS GATE',
    code: 'ε',
    cx: 25,
    cy: -340,
    stars: [
      { dx: -68, dy: 14, mag: 0.8 },
      { dx: -8, dy: -24, mag: 0.94 },
      { dx: 54, dy: -8, mag: 0.82 },
      { dx: 16, dy: 40, mag: 0.74 }
    ],
    edges: [[0, 1], [1, 2], [1, 3]]
  },
  {
    name: 'CETUS RIDGE',
    code: 'ζ',
    cx: -25,
    cy: 345,
    stars: [
      { dx: -76, dy: 8, mag: 0.78 },
      { dx: -24, dy: -22, mag: 0.92 },
      { dx: 32, dy: -10, mag: 0.84 },
      { dx: 78, dy: 20, mag: 0.76 },
      { dx: 12, dy: 42, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [2, 4]]
  },
  {
    name: 'AURIGA TRACE',
    code: 'η',
    cx: -550,
    cy: -10,
    stars: [
      { dx: -48, dy: -34, mag: 0.86 },
      { dx: 16, dy: -44, mag: 0.94 },
      { dx: 60, dy: 6, mag: 0.8 },
      { dx: 10, dy: 48, mag: 0.74 },
      { dx: -44, dy: 22, mag: 0.72 }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]
  }
]

/** 3 derinlik katmanlı, ön-hesaplanmış 320 arka plan yıldızı. */
export function buildFieldStars(seed: number): FieldStar[] {
  const rng = seededRandom(seed ^ 0x2f6e2b1)
  const stars: FieldStar[] = []
  const tints = ['#d9dce3', '#e5e2e1', '#b6c9eb', '#cfd4db', '#e2d2b5']
  const counts: readonly [0 | 1 | 2, number][] = [[0, 175], [1, 98], [2, 47]]

  for (const [layer, count] of counts) {
    for (let i = 0; i < count; i++) {
      const r = layer === 0 ? 0.65 + rng() * 0.4 : layer === 1 ? 0.9 + rng() * 0.55 : 1.2 + rng() * 0.65
      const alpha = layer === 0 ? 0.14 + rng() * 0.18 : layer === 1 ? 0.24 + rng() * 0.22 : 0.36 + rng() * 0.28
      const tint = rng() < 0.72 ? tints[0] : tints[Math.floor(rng() * tints.length)]
      stars.push({
        x: (rng() - 0.5) * 2600,
        y: (rng() - 0.5) * 1800,
        radius: r,
        alpha,
        layer,
        tint
      })
    }
  }
  return stars
}

export function shuffleNames(seed: number): string[] {
  const used = new Set(STARTER_CONSTELLATIONS.map((c) => c.name))
  const list = CONSTELLATION_NAMES.filter((name) => !used.has(name))
  const rng = seededRandom(seed ^ 0x71e39a5)
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}

export function shuffleShapes(seed: number): ShapeBlueprint[] {
  const list = CONSTELLATION_SHAPES.slice()
  const rng = seededRandom(seed ^ 0x3b8c1d7)
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}
