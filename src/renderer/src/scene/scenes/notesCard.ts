import {
  COLORS,
  clamp,
  drawCaret,
  drawPanel,
  label,
  lerp,
  mono,
  ui,
  withClip,
  type Rect
} from '../theme'
import type { SceneFrame } from '../types'
import { NOTE_CLUSTERS } from './notesData'
import type { NotesModel } from './notesModel'

interface TextSpan {
  readonly text: string
  readonly width: number
  readonly isLink: boolean
  readonly isBracket: boolean
}

interface WrappedLine {
  readonly spans: TextSpan[]
  readonly caretX: number | null
}

export interface CardLayoutCache {
  key: string
  lines: WrappedLine[]
  tagWidths: Map<string, number>
}

export function createCardLayoutCache(): CardLayoutCache {
  return { key: '', lines: [], tagWidths: new Map() }
}

function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return !(
    a.x + a.width + pad <= b.x ||
    b.x + b.width + pad <= a.x ||
    a.y + a.height + pad <= b.y ||
    b.y + b.height + pad <= a.y
  )
}

/** Not kartını aktif düğümün hemen yanına, terminalden uzak biçimde yerleştirir. */
export function computeCardRect(
  frame: SceneFrame,
  nodeX?: number,
  nodeY?: number,
  preferLeft = false
): Rect {
  const dockOnLeft = frame.dock.x + frame.dock.width * 0.5 < frame.width * 0.5
  const compact = frame.width < 1000 || frame.height < 600
  const margin = compact ? 16 : 24
  const topSafe = compact ? 64 : 74

  const width = compact
    ? clamp(Math.round(frame.width * 0.42), 255, 332)
    : clamp(Math.round(frame.width * 0.285), 388, 434)
  const height = compact
    ? clamp(Math.max(172, frame.height - frame.dock.height - margin * 2 - 20), 172, 218)
    : clamp(Math.round(frame.height * 0.29), 238, 254)

  const dockPad: Rect = {
    x: frame.dock.x - 14,
    y: frame.dock.y - 14,
    width: frame.dock.width + 28,
    height: frame.dock.height + 28
  }

  const fitsClean = (r: Rect): boolean =>
    r.x >= margin &&
    r.y >= topSafe &&
    r.x + r.width <= frame.width - margin &&
    r.y + r.height <= frame.height - margin &&
    !overlaps(r, dockPad)

  if (nodeX !== undefined && nodeY !== undefined) {
    const gap = compact ? 30 : 46
    const idealY = clamp(Math.round(nodeY - height * 0.46), topSafe, frame.height - height - margin)
    const rightCand: Rect = { x: Math.round(nodeX + gap), y: idealY, width, height }
    const leftCand: Rect = { x: Math.round(nodeX - width - gap), y: idealY, width, height }
    const rightUp: Rect = { x: rightCand.x, y: Math.min(idealY, Math.round(frame.dock.y - height - 16)), width, height }
    const leftUp: Rect = { x: leftCand.x, y: Math.min(idealY, Math.round(frame.dock.y - height - 16)), width, height }
    const aboveCand: Rect = {
      x: clamp(Math.round(nodeX - width * 0.5), margin, frame.width - width - margin),
      y: Math.round(nodeY - height - gap),
      width,
      height
    }
    const belowCand: Rect = {
      x: clamp(Math.round(nodeX - width * 0.5), margin, frame.width - width - margin),
      y: Math.round(nodeY + gap),
      width,
      height
    }

    const order = preferLeft
      ? [leftCand, leftUp, rightCand, rightUp, aboveCand, belowCand]
      : [rightCand, rightUp, leftCand, leftUp, aboveCand, belowCand]
    for (const cand of order) {
      if (fitsClean(cand)) return cand
    }
  }

  // Güvenli yedek konum: terminalin ters köşesi.
  const fx = dockOnLeft ? frame.width - width - margin : margin
  const fy = compact ? topSafe : clamp(Math.round(frame.height * 0.32), topSafe, frame.height - height - margin)
  const fallback: Rect = { x: fx, y: fy, width, height }
  if (!overlaps(fallback, dockPad)) return fallback
  return { x: fx, y: margin, width, height }
}

/** Satırı düz metin ve [[bağlantı]] parçalarına böler. */
function tokenizeLine(line: string): { text: string; isLink: boolean; isBracket: boolean }[] {
  const spans: { text: string; isLink: boolean; isBracket: boolean }[] = []
  let i = 0
  while (i < line.length) {
    const open = line.indexOf('[[', i)
    if (open < 0) {
      spans.push({ text: line.slice(i), isLink: false, isBracket: false })
      break
    }
    if (open > i) spans.push({ text: line.slice(i, open), isLink: false, isBracket: false })
    spans.push({ text: '[[', isLink: false, isBracket: true })
    const close = line.indexOf(']]', open + 2)
    if (close < 0) {
      const rest = line.slice(open + 2)
      if (rest.length > 0) spans.push({ text: rest, isLink: true, isBracket: false })
      break
    }
    const inner = line.slice(open + 2, close)
    if (inner.length > 0) spans.push({ text: inner, isLink: true, isBracket: false })
    spans.push({ text: ']]', isLink: false, isBracket: true })
    i = close + 2
  }
  return spans
}

/** Metni kelime bazlı sarar ve genişlikleri önbelleğe alır. */
function wrapRichText(
  ctx: CanvasRenderingContext2D,
  text: string,
  caretIndex: number,
  maxWidth: number
): WrappedLine[] {
  const rawLines = text.split('\n')
  const result: WrappedLine[] = []
  let charOffset = 0

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const raw = rawLines[lineIdx]
    const rawLen = Array.from(raw).length
    const hasCaret = caretIndex >= charOffset && caretIndex <= charOffset + rawLen
    const localCaret = hasCaret ? caretIndex - charOffset : -1
    charOffset += rawLen + 1

    const tokens = tokenizeLine(raw)
    const pieces: { text: string; isLink: boolean; isBracket: boolean }[] = []
    for (const sp of tokens) {
      const parts = sp.text.split(/(\s+)/).filter((p) => p.length > 0)
      for (const p of parts) pieces.push({ text: p, isLink: sp.isLink, isBracket: sp.isBracket })
    }

    let current: TextSpan[] = []
    let lineWidth = 0
    let consumed = 0
    let caretPlaced: number | null = hasCaret && localCaret === 0 ? 0 : null

    if (pieces.length === 0) {
      result.push({ spans: [], caretX: hasCaret ? 0 : null })
      continue
    }

    for (let p = 0; p < pieces.length; p++) {
      const piece = pieces[p]
      const pieceLen = Array.from(piece.text).length
      const w = ctx.measureText(piece.text).width

      if (current.length > 0 && lineWidth + w > maxWidth && piece.text.trim().length > 0) {
        result.push({ spans: current, caretX: caretPlaced })
        current = []
        lineWidth = 0
        caretPlaced = null
      }

      if (hasCaret && localCaret > consumed && localCaret <= consumed + pieceLen) {
        const sub = Array.from(piece.text).slice(0, localCaret - consumed).join('')
        caretPlaced = lineWidth + ctx.measureText(sub).width
      }

      current.push({ text: piece.text, width: w, isLink: piece.isLink, isBracket: piece.isBracket })
      lineWidth += w
      consumed += pieceLen
    }

    result.push({ spans: current, caretX: caretPlaced })
  }

  return result
}

/** Aktif düğümle yanındaki not kartını bağlayan kısa kol. */
export function drawCardTether(
  ctx: CanvasRenderingContext2D,
  nodeX: number,
  nodeY: number,
  rect: Rect,
  alpha: number
): void {
  if (alpha <= 0.02) return
  const anchorX = nodeX < rect.x ? rect.x : nodeX > rect.x + rect.width ? rect.x + rect.width : clamp(nodeX, rect.x + 24, rect.x + rect.width - 24)
  const anchorY = nodeY < rect.y ? rect.y : nodeY > rect.y + rect.height ? rect.y + rect.height : clamp(nodeY, rect.y + 24, rect.y + rect.height - 24)
  const midX = lerp(nodeX, anchorX, 0.5)

  ctx.save()
  ctx.strokeStyle = `rgba(122, 167, 255, ${(0.52 * alpha).toFixed(3)})`
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(nodeX, nodeY)
  ctx.bezierCurveTo(midX, nodeY, midX, anchorY, anchorX, anchorY)
  ctx.stroke()

  ctx.fillStyle = `rgba(122, 167, 255, ${(0.85 * alpha).toFixed(3)})`
  ctx.beginPath()
  ctx.arc(anchorX, anchorY, 3, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Düğümden büyüyerek açılan Obsidian not kartını çizer. */
export function drawNoteCard(
  ctx: CanvasRenderingContext2D,
  frame: SceneFrame,
  model: NotesModel,
  rect: Rect,
  nodeX: number,
  nodeY: number,
  cache: CardLayoutCache
): void {
  const alpha = model.cardProgress
  if (alpha <= 0.02) return
  const node = model.nodes[model.activeId]
  if (!node) return
  const cluster = NOTE_CLUSTERS[node.cluster]

  ctx.save()
  // Kart açılırken doğrudan düğümün bulunduğu taraftan büyüyerek çıkar.
  const pivotX = clamp(nodeX, rect.x, rect.x + rect.width)
  const pivotY = clamp(nodeY, rect.y, rect.y + rect.height)
  const scale = 0.84 + 0.16 * alpha
  ctx.globalAlpha = alpha
  ctx.translate(pivotX, pivotY)
  ctx.scale(scale, scale)
  ctx.translate(-pivotX, -pivotY)

  drawPanel(ctx, rect, 'rgba(18, 20, 24, 0.96)', '#303744', 10)

  ctx.fillStyle = cluster.hub
  ctx.globalAlpha = alpha * 0.52
  ctx.fillRect(rect.x + 14, rect.y + 1, rect.width - 28, 1.5)
  ctx.globalAlpha = alpha

  const padX = 18
  const innerW = rect.width - padX * 2

  ctx.fillStyle = cluster.hub
  ctx.beginPath()
  ctx.arc(rect.x + padX + 4, rect.y + 22, 3.5, 0, Math.PI * 2)
  ctx.fill()
  label(ctx, `vault / ${cluster.folder}`, rect.x + padX + 15, rect.y + 26, COLORS.faint, mono(11))
  label(ctx, `${node.degree} links`, rect.x + rect.width - padX, rect.y + 26, COLORS.muted, mono(11), 'right')

  withClip(ctx, { x: rect.x + padX, y: rect.y + 34, width: innerW, height: 28 }, () => {
    label(ctx, node.title, rect.x + padX, rect.y + 53, COLORS.strong, ui(16, 600))
  })

  let tagX = rect.x + padX
  const tagY = rect.y + 66
  ctx.font = mono(11)
  for (let i = 0; i < node.tags.length; i++) {
    const tag = node.tags[i]
    let tw = cache.tagWidths.get(tag)
    if (tw === undefined) {
      tw = Math.ceil(ctx.measureText(tag).width) + 14
      cache.tagWidths.set(tag, tw)
    }
    if (tagX + tw > rect.x + rect.width - padX) break
    ctx.fillStyle = cluster.tagBg
    ctx.beginPath()
    ctx.roundRect(tagX, tagY, tw, 20, 5)
    ctx.fill()
    label(ctx, tag, tagX + 7, tagY + 14, cluster.tagText, mono(11))
    tagX += tw + 6
  }

  const bodyTop = rect.y + 98
  ctx.fillStyle = COLORS.border
  ctx.fillRect(rect.x + padX, bodyTop - 6, innerW, 1)

  const footerH = 30
  const bodyH = Math.max(48, rect.y + rect.height - footerH - bodyTop)
  const lineH = 20
  const bodyFont = ui(12.5, 400)

  const wrapW = innerW - 4
  const cacheKey = `${wrapW}|${model.activeCaret}|${model.activeText}`
  if (cache.key !== cacheKey) {
    ctx.font = bodyFont
    cache.lines = wrapRichText(ctx, model.activeText, model.activeCaret, wrapW)
    cache.key = cacheKey
  }

  withClip(ctx, { x: rect.x + padX - 2, y: bodyTop, width: innerW + 4, height: bodyH }, () => {
    ctx.font = bodyFont
    const lines = cache.lines
    const maxVisible = Math.max(1, Math.floor(bodyH / lineH))
    const caretLine = lines.findIndex((l) => l.caretX !== null)
    const scrollStart = caretLine >= maxVisible ? caretLine - maxVisible + 1 : 0

    for (let i = scrollStart; i < lines.length; i++) {
      const row = i - scrollStart
      const baselineY = bodyTop + 15 + row * lineH
      if (baselineY - 14 > bodyTop + bodyH) break

      let drawX = rect.x + padX
      const line = lines[i]
      for (let s = 0; s < line.spans.length; s++) {
        const sp = line.spans[s]
        ctx.fillStyle = sp.isLink ? COLORS.running : sp.isBracket ? COLORS.faint : COLORS.text
        ctx.fillText(sp.text, drawX, baselineY)
        if (sp.isLink) {
          ctx.fillStyle = 'rgba(122, 167, 255, 0.35)'
          ctx.fillRect(drawX, baselineY + 2, sp.width, 1)
        }
        drawX += sp.width
      }

      if (line.caretX !== null && model.phase === 'open') {
        drawCaret(ctx, rect.x + padX + line.caretX + 1, baselineY - 12, 14, frame.now, false, COLORS.running)
      }
    }
  })

  const footY = rect.y + rect.height - footerH
  ctx.fillStyle = COLORS.border
  ctx.fillRect(rect.x + padX, footY, innerW, 1)
  label(ctx, `${node.neighbors.length} backlinks`, rect.x + padX, footY + 19, COLORS.faint, mono(11))

  if (model.recentLinkBanner && model.recentLinkFade > 0.02) {
    ctx.save()
    ctx.globalAlpha = alpha * model.recentLinkFade
    label(ctx, model.recentLinkBanner, rect.x + rect.width - padX, footY + 19, COLORS.done, mono(11), 'right')
    ctx.restore()
  } else {
    label(ctx, `${cluster.folder}.md`, rect.x + rect.width - padX, footY + 19, COLORS.faint, mono(11), 'right')
  }

  ctx.restore()
}
