import { COLORS, drawPanel, label, mono, ui, withClip, type Rect } from '../theme'
import type { WorldModel } from './worldModel'

export function drawSideReadout(ctx: CanvasRenderingContext2D, m: WorldModel, side: Rect): void {
  drawPanel(ctx, side, '#111317', '#232830', 10)
  withClip(ctx, side, () => {
    const x = side.x + 18
    const right = side.x + side.width - 18
    const innerW = side.width - 36
    let y = side.y + 24

    // Kaynak bölge başlığı.
    const src = m.regions[m.sourceId]
    label(ctx, 'SOURCE REGION', x, y, COLORS.faint, mono(11))
    label(ctx, 'PRIMARY', right, y, '#565f6b', mono(11), 'right')
    y += 23
    ctx.fillStyle = COLORS.running
    ctx.beginPath()
    ctx.arc(x + 4, y - 4, 3.5, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, `${src.code}  ·  ${src.name}`, x + 15, y, COLORS.strong, ui(14, 600))

    y += 16
    ctx.fillStyle = '#1f242c'
    ctx.fillRect(x, y, innerW, 1)
    y += 20

    // Temel metrikler (2x2 düzen).
    const col2 = x + Math.floor(innerW * 0.54)
    label(ctx, 'REQUESTS', x, y, COLORS.faint, mono(11))
    label(ctx, 'AVG LATENCY', col2, y, COLORS.faint, mono(11))
    y += 23
    label(ctx, String(m.totalRequests), x, y, COLORS.strong, mono(18))
    label(ctx, m.avgLatencyMs > 0 ? `${m.avgLatencyMs} ms` : '—', col2, y, COLORS.text, mono(18))

    y += 24
    label(ctx, 'IN FLIGHT', x, y, COLORS.faint, mono(11))
    label(ctx, 'REGIONS', col2, y, COLORS.faint, mono(11))
    y += 20
    label(ctx, String(m.packets.length), x, y, m.packets.length > 0 ? COLORS.running : COLORS.muted, mono(14))
    label(ctx, `${m.activeIds.length} / ${m.regions.length}`, col2, y, COLORS.text, mono(14))

    y += 16
    ctx.fillStyle = '#1f242c'
    ctx.fillRect(x, y, innerW, 1)
    y += 20

    // En yoğun rota.
    label(ctx, 'BUSIEST ROUTE', x, y, COLORS.faint, mono(11))
    y += 21
    if (m.busiestRoute) {
      label(ctx, `${m.busiestRoute.fromCode} → ${m.busiestRoute.toCode}`, x, y, COLORS.running, mono(14))
      label(ctx, `${m.busiestRoute.count} req`, right, y, COLORS.muted, mono(12), 'right')
      y += 17
      label(ctx, `avg ${m.busiestRoute.avgLatencyMs} ms`, x, y, COLORS.faint, mono(11))
    } else {
      label(ctx, 'No active corridor', x, y, COLORS.muted, ui(12))
      y += 17
      label(ctx, 'mesh standing by', x, y, COLORS.faint, mono(11))
    }

    // Üst koridorlar (her zaman dengeli yer tutar).
    if (side.height >= 440) {
      y += 22
      ctx.fillStyle = '#1f242c'
      ctx.fillRect(x, y - 10, innerW, 1)
      label(ctx, 'TOP CORRIDORS', x, y + 6, COLORS.faint, mono(11))
      y += 24
      const maxCount = Math.max(1, m.topRoutes[0]?.count ?? 1)
      for (let i = 0; i < 4; i++) {
        const route = m.topRoutes[i]
        if (route) {
          label(ctx, `${route.fromCode} → ${route.toCode}`, x, y, COLORS.text, mono(11))
          label(ctx, `${route.count}`, right, y, COLORS.muted, mono(11), 'right')
          ctx.fillStyle = '#1d2128'
          ctx.fillRect(x, y + 6, innerW, 3)
          ctx.fillStyle = i === 0 ? COLORS.running : '#516c99'
          ctx.fillRect(x, y + 6, Math.max(4, innerW * (route.count / maxCount)), 3)
        } else {
          label(ctx, '—', x, y, '#434a54', mono(11))
          ctx.fillStyle = '#181c22'
          ctx.fillRect(x, y + 6, innerW, 3)
        }
        y += 24
      }
    }

    // Son akış günlüğü.
    y += 10
    if (y + 64 < side.y + side.height - 28) {
      ctx.fillStyle = '#1f242c'
      ctx.fillRect(x, y - 6, innerW, 1)
      label(ctx, 'RECENT FLOWS', x, y + 12, COLORS.faint, mono(11))
      label(ctx, 'SERVICE', right - 58, y + 12, '#4d545f', mono(11), 'right')
      let ly = y + 34
      const bottomLimit = side.y + side.height - 34
      if (m.logs.length === 0) {
        label(ctx, 'No recent flows', x, ly, COLORS.faint, ui(12))
      } else {
        for (const entry of m.logs) {
          if (ly > bottomLimit) break
          ctx.fillStyle = entry.recalled ? COLORS.verify : COLORS.running
          ctx.beginPath()
          ctx.arc(x + 3, ly - 4, 2.3, 0, Math.PI * 2)
          ctx.fill()
          label(ctx, `${entry.fromCode}→${entry.toCode}`, x + 12, ly, entry.recalled ? COLORS.faint : COLORS.text, mono(11))
          if (innerW >= 220) {
            label(ctx, entry.service, right - 58, ly, '#67707d', mono(11), 'right')
          }
          label(ctx, `${entry.latencyMs}ms`, right, ly, COLORS.muted, mono(11), 'right')
          ly += 24
        }
      }
    }

    // Alt durum satırı.
    const footY = side.y + side.height - 14
    ctx.fillStyle = '#1f242c'
    ctx.fillRect(x, footY - 18, innerW, 1)
    ctx.fillStyle = m.packets.length > 0 ? COLORS.running : COLORS.done
    ctx.beginPath()
    ctx.arc(x + 3, footY - 4, 2.5, 0, Math.PI * 2)
    ctx.fill()
    label(ctx, m.packets.length > 0 ? 'routing active' : 'mesh nominal', x + 12, footY, COLORS.muted, mono(11))
    label(ctx, `${m.recalledCount} recalled`, right, footY, COLORS.faint, mono(11), 'right')
  })
}

export function drawBottomStrip(ctx: CanvasRenderingContext2D, m: WorldModel, strip: Rect): void {
  drawPanel(ctx, strip, '#111317', '#232830', 10)
  withClip(ctx, strip, () => {
    const padX = 18
    const splitX = strip.x + Math.floor(strip.width * 0.44)

    // Sol bölüm: gecikme profili çubukları.
    label(ctx, 'ROUTE LATENCY', strip.x + padX, strip.y + 24, COLORS.faint, mono(11))
    const latestMs = m.latencyHistory[m.latencyHistory.length - 1]
    label(ctx, latestMs ? `${latestMs} ms last` : 'idle', splitX - 18, strip.y + 24, COLORS.muted, mono(11), 'right')

    const chartX = strip.x + padX
    const chartW = splitX - chartX - 18
    const chartBottom = strip.y + strip.height - 22
    const chartH = Math.max(44, chartBottom - (strip.y + 44))

    ctx.save()
    ctx.strokeStyle = '#1d222a'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 4])
    const midY = Math.round(chartBottom - (120 / 240) * chartH) + 0.5
    ctx.beginPath()
    ctx.moveTo(chartX, midY)
    ctx.lineTo(chartX + chartW, midY)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(chartX, chartBottom + 0.5)
    ctx.lineTo(chartX + chartW, chartBottom + 0.5)
    ctx.stroke()
    ctx.restore()

    const bars = 26
    const gap = 3
    const barW = Math.max(3, (chartW - gap * (bars - 1)) / bars)
    for (let i = 0; i < bars; i++) {
      const bx = chartX + i * (barW + gap)
      const val = m.latencyHistory[i]
      if (val === undefined) {
        ctx.fillStyle = '#191d24'
        ctx.fillRect(bx, chartBottom - 4, barW, 4)
      } else {
        const h = Math.max(6, Math.min(chartH, (val / 240) * chartH))
        const isLatest = i === m.latencyHistory.length - 1
        ctx.fillStyle = isLatest ? COLORS.running : '#465874'
        ctx.fillRect(bx, chartBottom - h, barW, h)
      }
    }
    ctx.fillStyle = 'rgba(17, 19, 23, 0.84)'
    ctx.fillRect(chartX + chartW - 38, midY - 14, 38, 13)
    label(ctx, '120ms', chartX + chartW - 2, midY - 4, '#5a6370', mono(11), 'right')

    // Dikey ayırıcı.
    ctx.fillStyle = '#1f242c'
    ctx.fillRect(splitX, strip.y + 16, 1, strip.height - 32)

    // Sağ bölüm: aktif bölgeler trafik özeti.
    const rx = splitX + 18
    const rw = strip.x + strip.width - rx - 18
    label(ctx, 'EDGE REGIONS', rx, strip.y + 24, COLORS.faint, mono(11))
    label(ctx, `${m.activeIds.length} active POPs`, strip.x + strip.width - 18, strip.y + 24, '#565f6b', mono(11), 'right')

    const cols = rw >= 300 ? 3 : 2
    const colW = rw / cols
    const maxTraffic = Math.max(1, ...Array.from(m.regionTraffic))
    const ordered = [...m.activeIds].sort((a, b) => {
      if (a === m.sourceId) return -1
      if (b === m.sourceId) return 1
      return m.regionTraffic[b] - m.regionTraffic[a] || a - b
    })
    const shown = ordered.slice(0, cols * 5)
    for (let i = 0; i < shown.length; i++) {
      const id = shown[i]
      const reg = m.regions[id]
      const col = i % cols
      const row = Math.floor(i / cols)
      const cx = rx + col * colW
      const cy = strip.y + 46 + row * 25
      if (cy + 12 > strip.y + strip.height) break
      const isSrc = id === m.sourceId
      const count = m.regionTraffic[id]
      label(ctx, reg.code, cx, cy, isSrc ? COLORS.running : COLORS.text, mono(11))
      label(ctx, String(count), cx + colW - 14, cy, COLORS.muted, mono(11), 'right')
      ctx.fillStyle = '#1d2128'
      ctx.fillRect(cx, cy + 5, colW - 14, 2.5)
      if (count > 0) {
        ctx.fillStyle = isSrc ? COLORS.running : '#546b8c'
        ctx.fillRect(cx, cy + 5, Math.max(4, (colW - 14) * (count / maxTraffic)), 2.5)
      }
    }
  })
}
