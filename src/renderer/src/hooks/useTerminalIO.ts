import type { Terminal } from '@xterm/xterm'
import { useEffect, useRef } from 'react'
import { playAttentionSound } from '../attentionSound'
import { sniffModes } from '../terminalDebug'
import { isTurnStartingInput } from '../terminalInput'

export function useTerminalIO(
  terminalId: string,
  terminal: Terminal | null,
  active = true
): void {
  const focusedRef = useRef(false)

  useEffect(() => {
    if (active) {
      return
    }

    focusedRef.current = false
    void window.agentdeck.reportTerminalBlur({ terminalId })
  }, [active, terminalId])

  useEffect(() => {
    if (!terminal) {
      return
    }

    let liveEnabled = false
    let attachSettled = false
    const pendingLive: string[] = []

    const unsubData = window.agentdeck.onTerminalData((event) => {
      if (event.terminalId !== terminalId) {
        return
      }

      sniffModes(terminalId, event.data)

      if (!liveEnabled) {
        pendingLive.push(event.data)
        return
      }

      terminal.write(event.data)
    })

    void window.agentdeck.attachTerminal({ terminalId }).then(({ data, reattach }) => {
      const settleAttach = (): void => {
        if (attachSettled) {
          return
        }
        attachSettled = true

        if (data) {
          terminal.write(data)
        }

        liveEnabled = true
        for (const chunk of pendingLive) {
          terminal.write(chunk)
        }
        pendingLive.length = 0

        if (reattach) {
          void window.agentdeck.resizeTerminal({
            terminalId,
            cols: terminal.cols,
            rows: terminal.rows,
            force: true
          })
        }
      }

      // Buffer'ı fit() sonrası doğru boyutta yaz — aksi halde TUI bozulur veya ekran boş kalır.
      const fitDisposable = terminal.onResize(() => {
        if (attachSettled) {
          return
        }
        settleAttach()
      })

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!attachSettled) {
            settleAttach()
          }
          fitDisposable.dispose()
        })
      })
    })

    const unsubBell = window.agentdeck.onTerminalBell?.((event) => {
      if (event.terminalId !== terminalId) {
        return
      }
      // Bu oturumun bell'i — xterm parse'ına bırakma (dev'de onBell kaçabiliyor).
      playAttentionSound()
    })

    const unsubExit = window.agentdeck.onTerminalExit((event) => {
      if (event.terminalId !== terminalId) {
        return
      }

      const signalPart =
        event.signal !== undefined ? `, sinyal: ${event.signal}` : ''
      terminal.writeln(
        `\r\n\x1b[33m[İşlem sonlandı — çıkış kodu: ${event.exitCode}${signalPart}]\x1b[0m`
      )
    })

    const reportFocus = (): void => {
      focusedRef.current = true
      void window.agentdeck.reportTerminalFocus({ terminalId })
    }

    const reportBlur = (): void => {
      focusedRef.current = false
      void window.agentdeck.reportTerminalBlur({ terminalId })
    }

    const element = terminal.element

    const dataDisposable = terminal.onData((data) => {
      void window.agentdeck.writeTerminal({ terminalId, data })
      if (!attachSettled || !isTurnStartingInput(data)) {
        return
      }
      // Yeni sekmede xterm odağı dinleyiciler bağlanmadan alabiliyor; focus olayı
      // hiç gelmez ve yazı "kullanıcı sormadı" sayılıp bildirim kaybolur.
      // Klavye girdisi geldiyse gerçek DOM odağına bak.
      if (!focusedRef.current && element?.contains(document.activeElement)) {
        reportFocus()
      }
      if (focusedRef.current) {
        void window.agentdeck.reportTerminalUserInput({ terminalId })
      }
    })
    element?.addEventListener('focus', reportFocus, true)
    element?.addEventListener('blur', reportBlur, true)
    element?.addEventListener('mousedown', reportFocus)

    return () => {
      focusedRef.current = false
      void window.agentdeck.reportTerminalBlur({ terminalId })
      void window.agentdeck.detachTerminal({ terminalId })
      unsubData()
      unsubBell?.()
      unsubExit()
      dataDisposable.dispose()
      element?.removeEventListener('focus', reportFocus, true)
      element?.removeEventListener('blur', reportBlur, true)
      element?.removeEventListener('mousedown', reportFocus)
    }
  }, [terminalId, terminal])
}
