import type { SceneFrame } from './types'

export interface Point {
  x: number
  y: number
}

export interface Rect extends Point {
  width: number
  height: number
}

// Canvas için ortak renkler.
export const COLORS = {
  base: '#0c0c0c',
  surface: '#0e0e0e',
  card: '#1c1b1b',
  cardRunning: '#222a3a',
  selected: '#2a2a2a',
  border: 'rgba(255, 255, 255, 0.1)',
  dot: 'rgba(255, 255, 255, 0.07)',
  text: '#e5e2e1',
  strong: '#ffffff',
  muted: '#a9abac',
  faint: '#6f7273',
  queued: '#6b6e6f',
  edge: '#444748',
  running: '#7aa7ff',
  done: '#7cc98f',
  verify: '#e0b35c'
} as const

export const TOKEN_COLORS = {
  plain: COLORS.text,
  comment: '#7f8485',
  string: '#a5d6a0',
  keyword: '#c49bff',
  number: '#f0a878',
  call: '#8ab8ff'
} as const

export const mono = (size: number): string => `${size}px "JetBrains Mono", Menlo, Consolas, monospace`
export const ui = (size: number, weight = 500): string =>
  `${weight} ${size}px Inter, system-ui, sans-serif`
export const clamp = (value: number, min = 0, max = 1): number => Math.max(min, Math.min(max, value))
export const lerp = (from: number,
  to: number,
  t: number): number => from + (to - from) * clamp(t)
export const easeOutCubic = (t: number): number => 1 - (1 - clamp(t)) ** 3
export const easeInOutCubic = (t: number): number => {
  const u = clamp(t)
  return u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2
}

/** Tekrarlanabilir 0 ≤ n < 1 dizisi. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function withClip(ctx: CanvasRenderingContext2D,
  rect: Rect,
  draw: () => void): void {
  ctx.save()
  try {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.width, rect.height)
    ctx.clip()
    draw()
  } finally {
    ctx.restore()
  }
}

export function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string = COLORS.text,
  font: string = ui(13),
  align: CanvasTextAlign = 'left'
): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.font = font
  ctx.textAlign = align
  ctx.fillText(text, x, y)
  ctx.restore()
}

export function drawBackground(ctx: CanvasRenderingContext2D,
  frame: SceneFrame, dots = false): void {
  ctx.fillStyle = COLORS.base
  ctx.fillRect(0, 0, frame.width, frame.height)
  if (!dots) {
    return
  }
  ctx.fillStyle = COLORS.dot
  for (let x = 14; x < frame.width; x += 26) {
    for (let y = 14; y < frame.height; y += 26) {
      ctx.fillRect(x, y, 1.5, 1.5)
    }
  }
}

export function drawPanel(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  fill: string = COLORS.card,
  border: string = COLORS.border, radius = 8
): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(rect.x, rect.y, rect.width, rect.height, radius)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = border
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

/** Yatay bağlantı eğrisi; hareketi çağıran sahne yönetir. */
export function drawEdge(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  color: string = COLORS.edge, width = 1.3
): void {
  ctx.save()
  const middle = (from.x + to.x) / 2
  ctx.beginPath()
  ctx.moveTo(from.x, from.y)
  ctx.bezierCurveTo(middle, from.y, middle, to.y, to.x, to.y)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
  ctx.restore()
}

/** İmleç hasarı fiziksel canvas koordinatlarıyla bildirilir. */
const caretObservers = new WeakMap<CanvasRenderingContext2D, (rect: Rect) => void>()
export function observeCaret(ctx: CanvasRenderingContext2D, observer?: (rect: Rect) => void): void {
  if (observer) caretObservers.set(ctx, observer)
  else caretObservers.delete(ctx)
}

/** Sabit kare için still=true; now yalnızca yanıp sönmeyi belirler. */
export function drawCaret(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  now: number, still = false,
  color: string = COLORS.strong
): void {
  const observer = caretObservers.get(ctx)
  if (observer && !still) {
    const transform = ctx.getTransform()
    const corners = [[x, y], [x + 1.5, y], [x, y + height], [x + 1.5, y + height]]
      .map(([px, py]) => transform.transformPoint({ x: px, y: py }))
    const left = Math.floor(Math.min(...corners.map(p => p.x))) - 2
    const top = Math.floor(Math.min(...corners.map(p => p.y))) - 2
    observer({ x: left, y: top,
      width: Math.ceil(Math.max(...corners.map(p => p.x))) - left + 2,
      height: Math.ceil(Math.max(...corners.map(p => p.y))) - top + 2 })
  }
  if (!still && Math.floor(now / 500) % 2 !== 0) {
    return
  }
  ctx.save()
  ctx.fillStyle = color
  ctx.fillRect(x, y, 1.5, height)
  ctx.restore()
}
