import { useEffect, type RefObject } from 'react'
import { createDockPeek } from '../dockPeek'

/** Açık/kapalı bilgisi `data-peek` ile taşınır; terminaller yeniden render edilmez. */
export function useDockPeek(ref: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const element = ref.current
    if (!element || !enabled) {
      return
    }
    const peek = createDockPeek((open) => element.toggleAttribute('data-peek', open))
    const handleMove = (event: MouseEvent): void => peek.move(event.clientX, event.clientY)
    const handleKeyDown = (event: KeyboardEvent): void => {
      const inTerminal = event.target instanceof Element && event.target.closest('.xterm') !== null
      // Kopyalama gibi kısayollar okumayı bölmesin
      if (inTerminal && !event.metaKey && !event.ctrlKey && event.key !== 'Shift' && event.key !== 'Alt') {
        peek.type()
      }
    }
    element.addEventListener('mousemove', handleMove)
    element.addEventListener('wheel', peek.wheel, { capture: true, passive: true })
    element.addEventListener('mouseleave', peek.leave)
    element.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('blur', peek.leave)
    return () => {
      element.removeEventListener('mousemove', handleMove)
      element.removeEventListener('wheel', peek.wheel, true)
      element.removeEventListener('mouseleave', peek.leave)
      element.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('blur', peek.leave)
      element.removeAttribute('data-peek')
    }
  }, [ref, enabled])
}
