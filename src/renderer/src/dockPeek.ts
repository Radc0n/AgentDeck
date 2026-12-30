/** Farenin terminali açması için gereken yol (px); küçük titremeler sayılmaz. */
const PEEK_TRAVEL_PX = 12

/**
 * Köşedeki terminal fare oynatılınca açılır, yazmaya başlayınca yeniden silikleşir.
 * Yalnız `:hover` yetmiyordu: fare köşede unutulunca terminal hep parlak kalıyordu.
 */
export function createDockPeek(onChange: (open: boolean) => void) {
  let open = false
  let travel = 0
  let last: { x: number; y: number } | null = null

  const set = (next: boolean): void => {
    travel = 0
    if (next !== open) {
      open = next
      onChange(next)
    }
  }

  return {
    move(x: number, y: number): void {
      if (last) {
        travel += Math.abs(x - last.x) + Math.abs(y - last.y)
      }
      last = { x, y }
      if (!open && travel >= PEEK_TRAVEL_PX) {
        set(true)
      }
    },
    wheel: (): void => set(true),
    type: (): void => set(false),
    leave(): void {
      last = null
      set(false)
    }
  }
}
