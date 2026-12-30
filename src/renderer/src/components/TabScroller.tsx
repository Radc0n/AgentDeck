import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hiddenEdges, revealDelta, wheelToHorizontal } from '../tabScroll'

interface TabScrollerProps {
  className: string
  label: string
  /** Değişince `data-tab-active` taşıyan sekme görünür alana kayar */
  activeKey: string | null
  children: React.ReactNode
}

interface HiddenUnread {
  left: string | null
  right: string | null
}

type Side = keyof HiddenUnread

function scrollToTab(view: HTMLElement, tab: Element, smooth: boolean): void {
  const delta = revealDelta(view.getBoundingClientRect(), tab.getBoundingClientRect())
  if (delta === 0) {
    return
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  view.scrollBy({ left: delta, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' })
}

function findHiddenUnread(view: HTMLElement): { left: Element | null; right: Element | null } {
  const tabs = [...view.querySelectorAll('[data-tab-unread]')]
  const edges = hiddenEdges(
    view.getBoundingClientRect(),
    tabs.map((tab) => tab.getBoundingClientRect())
  )
  return {
    left: edges.left === null ? null : tabs[edges.left],
    right: edges.right === null ? null : tabs[edges.right]
  }
}

/**
 * Yatay kayan sekme şeridi. Sekmeler durumlarını öznitelikle bildirir:
 * `data-tab-active` seçili olan, `data-tab-unread="ad"` bildirim bekleyen.
 */
export function TabScroller({
  className,
  label,
  activeKey,
  children
}: TabScrollerProps): React.JSX.Element {
  const viewRef = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState<HiddenUnread>({ left: null, right: null })

  const measure = useCallback((): void => {
    const view = viewRef.current
    if (!view) {
      return
    }
    const tabs = findHiddenUnread(view)
    const left = tabs.left?.getAttribute('data-tab-unread') ?? null
    const right = tabs.right?.getAttribute('data-tab-unread') ?? null
    setHidden((current) =>
      current.left === left && current.right === right ? current : { left, right }
    )
  }, [])

  // Sekme eklenmesi, ad değişmesi ve yeni bildirim hep render ile gelir
  useLayoutEffect(measure)

  useEffect(() => {
    const view = viewRef.current
    const tab = view?.querySelector('[data-tab-active]')
    if (view && tab) {
      scrollToTab(view, tab, true)
    }
  }, [activeKey])

  useEffect(() => {
    const view = viewRef.current
    if (!view) {
      return
    }

    // React wheel dinleyicisi pasif; preventDefault için elle bağlanır
    const handleWheel = (event: WheelEvent): void => {
      const delta = wheelToHorizontal(event)
      if (delta !== 0 && view.scrollWidth > view.clientWidth) {
        event.preventDefault()
        view.scrollLeft += delta
      }
    }

    let width = view.clientWidth
    const resizeObserver = new ResizeObserver(() => {
      const narrowed = view.clientWidth < width
      width = view.clientWidth
      const tab = view.querySelector('[data-tab-active]')
      if (narrowed && tab) {
        scrollToTab(view, tab, false)
      }
      measure()
    })

    view.addEventListener('wheel', handleWheel, { passive: false })
    view.addEventListener('scroll', measure, { passive: true })
    resizeObserver.observe(view)
    return () => {
      view.removeEventListener('wheel', handleWheel)
      view.removeEventListener('scroll', measure)
      resizeObserver.disconnect()
    }
  }, [measure])

  const revealUnread = (side: Side): void => {
    const view = viewRef.current
    const tab = view ? findHiddenUnread(view)[side] : null
    if (view && tab) {
      scrollToTab(view, tab, true)
    }
  }

  const renderEdge = (side: Side): React.JSX.Element | null => {
    const name = hidden[side]
    if (name === null) {
      return null
    }
    const text = `${name}: okunmamış bildirim`
    return (
      <button
        type="button"
        className={`tab-scroll__edge tab-scroll__edge--${side}`}
        title={text}
        aria-label={`${text}, sekmeye kaydır`}
        onClick={() => revealUnread(side)}
      />
    )
  }

  return (
    <div className={`tab-scroll ${className}`}>
      <div ref={viewRef} className="tab-scroll__view" role="tablist" aria-label={label}>
        {children}
      </div>
      {renderEdge('left')}
      {renderEdge('right')}
    </div>
  )
}
