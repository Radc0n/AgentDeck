interface Span {
  left: number
  right: number
}

/** Sekme, kenardaki bildirim noktasının (36px) altında kalmasın. */
const REVEAL_PADDING_PX = 36
/** Bildirim noktası sekmenin sağ ucunda durur; bu pay kadar içerideyse görünür sayılır. */
const DOT_INSET_PX = 12
const WHEEL_LINE_PX = 16

/** Sekmenin tamamı görünsün diye gereken kaydırma farkı; zaten görünüyorsa 0. */
export function revealDelta(view: Span, tab: Span): number {
  const viewWidth = view.right - view.left
  const padding = Math.max(
    0,
    Math.min(REVEAL_PADDING_PX, (viewWidth - (tab.right - tab.left)) / 2)
  )
  // Görünüme sığmayan sekmede ad sol başta olduğu için sol kenar önceliklidir
  if (tab.left < view.left || tab.right - tab.left > viewWidth) {
    return tab.left - padding - view.left
  }
  if (tab.right > view.right) {
    return tab.right + padding - view.right
  }
  return 0
}

/** Noktası görünmeyen sekmelerden her iki yönde en yakın olanların sırası. */
export function hiddenEdges(
  view: Span,
  tabs: Span[]
): { left: number | null; right: number | null } {
  let left: number | null = null
  let right: number | null = null
  tabs.forEach((tab, index) => {
    if (tab.right - DOT_INSET_PX < view.left) {
      left = index
    } else if (right === null && tab.right - 1 > view.right) {
      right = index
    }
  })
  return { left, right }
}

/** Dikey tekerlek hareketinin yatay karşılığı; yatay hareket ve zoom tarayıcıda kalır (0). */
export function wheelToHorizontal(event: {
  deltaX: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
}): number {
  if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
    return 0
  }
  return event.deltaMode === 1 ? event.deltaY * WHEEL_LINE_PX : event.deltaY
}
