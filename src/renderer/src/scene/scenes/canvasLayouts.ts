import { label, mono, ui } from '../theme'
import type { CanvasArtboard } from './canvasModel'

// Koyu masaüstünde parlamayan, yumuşatılmış açık taş tonları.
export const FRAME_PALETTE = {
  surface: '#d8dce2',
  header: '#cfd4dc',
  card: '#e4e7ec',
  input: '#eaedf2',
  border: '#b8bfc9',
  subtleBorder: '#c5cbd4',
  ink: '#1a1e24',
  mutedInk: '#545d69',
  faintInk: '#78818e',
  skeleton: '#c1c7d0',
  skeletonLight: '#cbd1da'
} as const

// Her yerleşim türüne özgü yapısal ürün bileşenlerini çizer.
export function drawArchetypeChrome(
  ctx: CanvasRenderingContext2D,
  frame: CanvasArtboard,
  ox: number,
  oy: number,
  completionRatio: number
): void {
  const pad = 20
  const fullW = frame.width - pad * 2
  const halfW = (fullW - 12) / 2
  const accent = frame.blueprint.accent

  if (frame.blueprint.archetype === 'chart') {
    // Sağ üst aralık seçici (7D | 30D | 90D).
    const segW = 114
    const segX = ox + frame.width - pad - segW
    const segY = oy + 65
    ctx.fillStyle = FRAME_PALETTE.header
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(segX, segY, segW, 24, 6)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.beginPath()
    ctx.roundRect(segX + 39, segY + 2, 36, 20, 4)
    ctx.fill()
    label(ctx, '7D', segX + 20, segY + 16, FRAME_PALETTE.faintInk, mono(11), 'center')
    label(ctx, '30D', segX + 57, segY + 16, FRAME_PALETTE.ink, mono(11), 'center')
    label(ctx, '90D', segX + 94, segY + 16, FRAME_PALETTE.faintInk, mono(11), 'center')

    // Ana grafik kartı.
    const cx = ox + pad
    const cy = oy + 102
    const ch = 122
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(cx, cy, fullW, ch, 8)
    ctx.fill()
    ctx.stroke()

    label(ctx, 'VELOCITY INDEX', cx + 14, cy + 20, FRAME_PALETTE.faintInk, mono(11))
    label(ctx, '+14.2%', cx + fullW - 14, cy + 20, accent, mono(11), 'right')

    // Yatay ızgara çizgileri.
    ctx.strokeStyle = '#d2d7df'
    ctx.lineWidth = 1
    for (let g = 0; g < 3; g++) {
      const gy = Math.round(cy + 36 + g * 28) + 0.5
      ctx.beginPath()
      ctx.moveTo(cx + 14, gy)
      ctx.lineTo(cx + fullW - 14, gy)
      ctx.stroke()
    }

    // 11 sakin grafik çubuğu.
    const heights = [0.42, 0.56, 0.48, 0.64, 0.58, 0.74, 0.68, 0.82, 0.77, 0.91, 0.86]
    const barBaseY = cy + ch - 14
    const maxBarH = 66
    const barGap = 7
    const barW = (fullW - 28 - barGap * (heights.length - 1)) / heights.length
    const growth = 0.55 + completionRatio * 0.45
    for (let i = 0; i < heights.length; i++) {
      const bx = cx + 14 + i * (barW + barGap)
      const bh = Math.round(heights[i] * maxBarH * growth)
      ctx.fillStyle = i >= heights.length - 2 ? accent : '#9aa6ba'
      ctx.beginPath()
      ctx.roundRect(bx, barBaseY - bh, barW, bh, 3)
      ctx.fill()
    }
    return
  }

  if (frame.blueprint.archetype === 'empty') {
    // Büyük sade editoryal illüstrasyon alanı.
    const ix = ox + pad
    const iy = oy + 68
    const ih = 140
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(ix, iy, fullW, ih, 10)
    ctx.fill()
    ctx.stroke()

    // Arka ince rehber çizgileri.
    ctx.save()
    ctx.strokeStyle = '#cfd5de'
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(ix + fullW * 0.5, iy + 14)
    ctx.lineTo(ix + fullW * 0.5, iy + ih - 14)
    ctx.moveTo(ix + 24, iy + ih * 0.5)
    ctx.lineTo(ix + fullW - 24, iy + ih * 0.5)
    ctx.stroke()
    ctx.setLineDash([])

    // Üst üste sade vektör kartlar (ürün estetiği).
    const midX = ix + fullW * 0.5
    const midY = iy + ih * 0.5
    ctx.fillStyle = '#cfd5df'
    ctx.beginPath()
    ctx.roundRect(midX - 78, midY - 30, 88, 62, 7)
    ctx.fill()

    ctx.fillStyle = '#d8dde5'
    ctx.strokeStyle = '#aeb6c4'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.roundRect(midX - 42, midY - 40, 114, 78, 8)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(midX - 28, midY - 26, 26, 8, 4)
    ctx.fill()
    ctx.fillStyle = '#aeb7c4'
    ctx.fillRect(midX - 28, midY - 10, 74, 6)
    ctx.fillStyle = '#c1c8d3'
    ctx.fillRect(midX - 28, midY + 2, 54, 5)
    ctx.fillStyle = '#c1c8d3'
    ctx.fillRect(midX - 28, midY + 13, 64, 5)

    // Köşe düğüm noktaları.
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(midX + 72, midY - 40, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }

  if (frame.blueprint.archetype === 'form') {
    // Tercih anahtarları kartı (üstte aktif toggle satırı, altta düzenlenebilir kural).
    const tx = ox + pad
    const ty = oy + 266
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(tx, ty, fullW, 40, 7)
    ctx.fill()
    ctx.stroke()
    const toggleLabel = frame.blueprint.slug === 'prefs'
      ? 'Sync design tokens on push'
      : 'Auto-mute calendar holds'
    label(ctx, toggleLabel, tx + 14, ty + 24, FRAME_PALETTE.ink, ui(12, 500))

    // Gerçekçi toggle anahtarı (açık).
    const swX = tx + fullW - 44
    const swY = ty + 11
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(swX, swY, 30, 18, 9)
    ctx.fill()
    ctx.fillStyle = '#eef2f7'
    ctx.beginPath()
    ctx.arc(swX + 21, swY + 9, 6.5, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  if (frame.blueprint.archetype === 'table') {
    // Tablo dış çerçevesi ve sütun başlık şeridi.
    const tx = ox + pad
    const ty = oy + 128
    const th = 220
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(tx, ty, fullW, th, 8)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = FRAME_PALETTE.header
    ctx.beginPath()
    ctx.roundRect(tx + 1, ty + 1, fullW - 2, 30, [7, 7, 0, 0])
    ctx.fill()
    ctx.fillStyle = FRAME_PALETTE.subtleBorder
    ctx.fillRect(tx, ty + 31, fullW, 1)

    label(ctx, 'ITEM / VALUE', tx + 14, ty + 20, FRAME_PALETTE.faintInk, mono(11))
    label(ctx, 'SCORE', tx + fullW - 14, ty + 20, FRAME_PALETTE.faintInk, mono(11), 'right')

    // Yatay satır ayırıcıları ve 4. sabit özet satırı.
    ctx.fillStyle = '#cfd5de'
    ctx.fillRect(tx + 12, ty + 78, fullW - 24, 1)
    ctx.fillRect(tx + 12, ty + 124, fullW - 24, 1)
    ctx.fillRect(tx + 12, ty + 170, fullW - 24, 1)

    ctx.fillStyle = '#8b95a5'
    ctx.beginPath()
    ctx.arc(tx + 18, ty + 195, 3, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, 'Baseline checks verified', tx + 29, ty + 199, FRAME_PALETTE.mutedInk, ui(11, 500))
    label(ctx, 'PASS', tx + fullW - 14, ty + 199, '#3f7d5c', mono(11), 'right')
    return
  }

  if (frame.blueprint.archetype === 'pricing') {
    // Sağ üst faturalama geçiş hapı.
    const tgW = 112
    const tgX = ox + frame.width - pad - tgW
    const tgY = oy + 65
    ctx.fillStyle = FRAME_PALETTE.header
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(tgX, tgY, tgW, 24, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.beginPath()
    ctx.roundRect(tgX + 54, tgY + 2, 56, 20, 10)
    ctx.fill()
    label(ctx, 'Mo', tgX + 26, tgY + 16, FRAME_PALETTE.faintInk, mono(11), 'center')
    label(ctx, 'Year', tgX + 82, tgY + 16, FRAME_PALETTE.ink, mono(11), 'center')

    // Sol kart: Team (sabit karşılaştırma kartı).
    const cardY = oy + 128
    const cardH = 226
    ctx.fillStyle = FRAME_PALETTE.card
    ctx.strokeStyle = FRAME_PALETTE.subtleBorder
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(ox + pad, cardY, halfW, cardH, 8)
    ctx.fill()
    ctx.stroke()

    label(ctx, 'TEAM', ox + pad + 14, cardY + 24, FRAME_PALETTE.faintInk, mono(11))
    label(ctx, '$14 / seat', ox + pad + 14, cardY + 52, FRAME_PALETTE.ink, ui(16, 600))
    const teamPerks = ['Up to 10 boards', 'Shared library', '30d history']
    for (let i = 0; i < teamPerks.length; i++) {
      label(ctx, `✓  ${teamPerks[i]}`, ox + pad + 14, cardY + 96 + i * 28, FRAME_PALETTE.mutedInk, ui(11, 500))
    }
    ctx.fillStyle = FRAME_PALETTE.header
    ctx.strokeStyle = FRAME_PALETTE.border
    ctx.beginPath()
    ctx.roundRect(ox + pad + 12, cardY + cardH - 46, halfW - 24, 32, 6)
    ctx.fill()
    ctx.stroke()
    label(ctx, 'Current plan', ox + pad + halfW * 0.5, cardY + cardH - 26, FRAME_PALETTE.mutedInk, ui(11, 600), 'center')

    // Sağ kart: Studio (vurgulu aktif kart).
    const rx = ox + pad + halfW + 12
    ctx.fillStyle = '#e7eaef'
    ctx.strokeStyle = accent
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.roundRect(rx, cardY, halfW, cardH, 8)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(rx + halfW - 64, cardY + 10, 52, 16, 8)
    ctx.fill()
    label(ctx, 'ACTIVE', rx + halfW - 38, cardY + 21, '#eef3fb', mono(11), 'center')
    return
  }

  if (frame.blueprint.archetype === 'thread') {
    // Sağ üst katılımcı avatar grubu.
    const avatars: readonly [string, string][] = [
      ['NV', '#3b69c4'],
      ['SL', '#3f7d5c'],
      ['TO', '#6d58b5']
    ]
    let ax = ox + frame.width - pad - 14
    for (let i = avatars.length - 1; i >= 0; i--) {
      ctx.fillStyle = avatars[i][1]
      ctx.strokeStyle = FRAME_PALETTE.surface
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(ax, oy + 78, 12, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      label(ctx, avatars[i][0], ax, oy + 82, '#eef3fb', mono(11), 'center')
      ax -= 20
    }
  }
}
