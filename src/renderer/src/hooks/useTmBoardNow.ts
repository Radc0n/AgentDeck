import { useEffect, useState } from 'react'

/** Saniyede bir ilerleyen "şimdi"; ticking false iken durur (bitmiş run'lar için). */
export function useTmBoardNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    if (!ticking) {
      return
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [ticking])

  return now
}
