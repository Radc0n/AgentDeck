import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef, useState } from 'react'
import type { Terminal, TerminalProfile } from '../global'
import { useTerminalIO } from '../hooks/useTerminalIO'
import { useSceneStore } from '../store/scene'
import { useWorkspaceStore } from '../store/workspace'
import { installClipboardPolicy } from '../terminalClipboard'
import { logGeometry } from '../terminalDebug'
import { isTurnStartingInput } from '../terminalInput'
import { DEFAULT_XTERM_OPTIONS, DOCKED_FONT_SIZE, DOCKED_TERMINAL_THEME } from '../terminalTheme'
import { terminalQuestion } from '../terminalQuestion'
import { terminalQuietBand } from '../terminalClearZone'
import { installWheelPolicy } from '../terminalWheel'

/** xterm'in ölçtüğü hücre yüksekliği (px) — public API'de yok. */
function readCellHeight(instance: XTerm): number {
  const core = (
    instance as unknown as {
      _core?: {
        _renderService?: {
          dimensions?: {
            css?: {
              cell?: {
                height?: number
              }
            }
          }
        }
      }
    }
  )._core
  return core?._renderService?.dimensions?.css?.cell?.height ?? 0
}

const PROFILE_LABELS: Record<TerminalProfile, string> = {
  grok: 'Grok',
  shell: 'Terminal',
  claude: 'Claude',
  cursor: 'Cursor',
  codex: 'Codex',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  custom: 'Özel'
}

interface TerminalViewProps {
  terminal: Terminal
  /** full: kart başlığı (eski grid); bare: sekme yüzeyi */
  chrome?: 'full' | 'bare'
  /** bare modda görünür pane — fit/odak için */
  active?: boolean
  onClose: () => void
  onDoubleClick?: () => void
}

export function TerminalView({
  terminal,
  chrome = 'full',
  active = true,
  onClose,
  onDoubleClick
}: TerminalViewProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const xtermRef = useRef<XTerm | null>(null)
  const [xterm, setXterm] = useState<XTerm | null>(null)
  const [spawnError, setSpawnError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [replied, setReplied] = useState(false)
  const attention = useWorkspaceStore(
    (state) => state.attentionByTerminalId[terminal.id] ?? 'idle'
  )

  const compact = useSceneStore((state) => state.enabled && !state.enlarged)
  const dismissWaitingRef = useRef<() => void>(() => setWaiting(false))

  useEffect(() => {
    setWaiting(false)
    if (!xterm || !compact || terminal.profile === 'shell') {
      dismissWaitingRef.current = () => setWaiting(false)
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let lastCheck = -Infinity
    let dismissed = ''
    const readRows = (): string[] => {
      const buffer = xterm.buffer.active
      const rows: string[] = []
      for (let row = Math.max(0, xterm.rows - 30); row < xterm.rows; row++) {
        rows.push(buffer.getLine(buffer.viewportY + row)?.translateToString(true) ?? '')
      }
      return rows
    }
    dismissWaitingRef.current = () => {
      dismissed = readRows().join('\n')
      setWaiting(false)
    }
    const check = (): void => {
      timer = undefined
      lastCheck = performance.now()
      const rows = readRows()
      const question = terminalQuestion(rows)
      if (!question) dismissed = ''
      setWaiting(question && rows.join('\n') !== dismissed)
    }
    const schedule = (): void => {
      if (timer !== undefined) return
      const delay = Math.max(0, 200 - (performance.now() - lastCheck))
      timer = setTimeout(check, delay)
    }
    const listener = xterm.onWriteParsed(schedule)
    schedule()
    return () => {
      listener.dispose()
      if (timer !== undefined) clearTimeout(timer)
      dismissWaitingRef.current = () => setWaiting(false)
    }
  }, [xterm, compact, terminal.id, terminal.profile])

  // Cevap bitince köşedeki terminal açılır, yazmaya başlayınca yeniden silikleşir.
  // Büyütülünce ya da sahneden çıkınca okunmuş sayılır.
  useEffect(() => {
    if (!xterm || !compact) {
      return
    }
    const unsubscribe = window.agentdeck.onTerminalReplyReady((event) => {
      if (event.terminalId === terminal.id) {
        setReplied(true)
      }
    })
    const typing = xterm.onData((data) => {
      if (isTurnStartingInput(data)) {
        setReplied(false)
      }
    })
    return () => {
      unsubscribe()
      typing.dispose()
      setReplied(false)
    }
  }, [xterm, compact, terminal.id])

  useTerminalIO(terminal.id, xterm, active)

  useEffect(() => {
    const unsubSpawnError = window.agentdeck.onTerminalSpawnError((event) => {
      if (event.terminalId !== terminal.id) {
        return
      }

      setSpawnError(event.message)
    })

    return () => {
      unsubSpawnError()
    }
  }, [terminal.id])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    const instance = new XTerm({ ...DEFAULT_XTERM_OPTIONS })

    const fitAddon = new FitAddon()
    fitAddonRef.current = fitAddon
    xtermRef.current = instance

    instance.loadAddon(fitAddon)
    instance.open(container)
    // Tekerlek: mouse-tracking açık TUI'lerde bile scrollback terminalin olsun.
    installWheelPolicy(instance)
    // Seçince kopyala; Ctrl+V metni host panosundan yapıştır (TUI panoyu okuyamaz).
    const disposeClipboard = installClipboardPolicy(instance, {
      readClipboard: () => window.agentdeck.readClipboard(),
      writeClipboard: (text) => window.agentdeck.writeClipboard({ text }),
      writePty: (data) => window.agentdeck.writeTerminal({
        terminalId: terminal.id,
        data
      }),
      profile: terminal.profile
    })
    setXterm(instance)

    let fitFrame = 0

    const syncSize = (): void => {
      const rect = container.getBoundingClientRect()
      if (rect.width < 20 || rect.height < 20) {
        return
      }

      const beforeCols = instance.cols
      const beforeRows = instance.rows
      fitAddon.fit()

      const fittedRows = instance.rows
      const cellHeight = readCellHeight(instance)
      const screenEl = instance.element?.querySelector('.xterm-screen')
      const screenRect = screenEl?.getBoundingClientRect()
      if (screenRect && rect.height > 0) {
        const overflow = screenRect.height - rect.height
        if (overflow > 1 && cellHeight > 0) {
          const extraRows = Math.ceil(overflow / cellHeight)
          const correctedRows = Math.max(1, instance.rows - extraRows)
          if (correctedRows !== instance.rows) {
            instance.resize(instance.cols, correctedRows)
          }
        }
      }

      logGeometry(terminal.id, {
        fittedRows,
        finalRows: instance.rows,
        cols: instance.cols,
        containerHeight: rect.height,
        screenHeight: screenRect?.height ?? 0,
        cellHeight
      })

      if (instance.cols === beforeCols && instance.rows === beforeRows) {
        return
      }

      void window.agentdeck.resizeTerminal({
        terminalId: terminal.id,
        cols: instance.cols,
        rows: instance.rows
      })
    }

    const scheduleSyncSize = (): void => {
      cancelAnimationFrame(fitFrame)
      fitFrame = requestAnimationFrame(() => {
        syncSize()
      })
    }

    scheduleSyncSize()
    requestAnimationFrame(() => {
      scheduleSyncSize()
    })

    const resizeObserver = new ResizeObserver(() => {
      scheduleSyncSize()
    })
    resizeObserver.observe(container)
    const body = container.closest('.terminal-view__body')
    if (body instanceof HTMLElement) {
      resizeObserver.observe(body)
    }

    const refocusSync = (): void => {
      scheduleSyncSize()
    }
    instance.element?.addEventListener('focus', refocusSync, true)

    return () => {
      cancelAnimationFrame(fitFrame)
      resizeObserver.disconnect()
      disposeClipboard()
      instance.element?.removeEventListener('focus', refocusSync, true)
      fitAddonRef.current = null
      xtermRef.current = null
      instance.dispose()
      setXterm(null)
    }
  }, [terminal.id])

  // Sahne modunun köşesinde yazı küçülür. Kutu boyutu da değiştiği için fit'i ve
  // PTY bildirimini yukarıdaki ResizeObserver yapar.
  useEffect(() => {
    if (xterm) {
      xterm.options.fontSize = compact ? DOCKED_FONT_SIZE : DEFAULT_XTERM_OPTIONS.fontSize
    }
  }, [xterm, compact])

  useEffect(() => {
    if (!xterm) {
      return
    }
    xterm.options.theme = compact ? DOCKED_TERMINAL_THEME : DEFAULT_XTERM_OPTIONS.theme
  }, [xterm, compact])

  // İmleç olaylarını tek karede birleştir; React ve PTY boyutuna dokunma.
  useEffect(() => {
    const container = containerRef.current
    if (!xterm || !container || !compact || !active) {
      return
    }
    let frame = 0
    let previous = ''
    const update = (): void => {
      frame = 0
      const buffer = xterm.buffer.active
      const rows: string[] = []
      for (let row = 0; row < xterm.rows; row++) {
        rows.push(buffer.getLine(buffer.viewportY + row)?.translateToString(true) ?? '')
      }
      const cellHeight = readCellHeight(xterm) || DOCKED_FONT_SIZE * 1.2
      const band = terminalQuietBand({
        rows,
        cursorRow: buffer.baseY + buffer.cursorY - buffer.viewportY,
        isShell: terminal.profile === 'shell',
        needsAttention: waiting || replied
      })
      const signature = `${band.start}:${band.end}:${cellHeight}`
      if (signature === previous) {
        return
      }
      previous = signature
      container.style.setProperty('--dock-band-start', `${band.start * cellHeight}px`)
      container.style.setProperty('--dock-band-end', `${band.end * cellHeight}px`)
    }
    const schedule = (): void => {
      if (!frame) {
        frame = requestAnimationFrame(update)
      }
    }
    const listeners = [
      xterm.onCursorMove(schedule),
      xterm.onRender(schedule),
      xterm.onScroll(schedule),
      xterm.onResize(schedule)
    ]
    update()
    return () => {
      cancelAnimationFrame(frame)
      listeners.forEach((listener) => listener.dispose())
      container.style.removeProperty('--dock-band-start')
      container.style.removeProperty('--dock-band-end')
    }
  }, [xterm, compact, active, waiting, replied, terminal.profile])

  // Sekme görünür olunca yeniden fit + odak
  useEffect(() => {
    if (!active) {
      return
    }

    const instance = xtermRef.current
    const fitAddon = fitAddonRef.current
    const container = containerRef.current
    if (!instance || !fitAddon || !container) {
      return
    }

    const frame = requestAnimationFrame(() => {
      const rect = container.getBoundingClientRect()
      if (rect.width < 20 || rect.height < 20) {
        return
      }
      fitAddon.fit()
      // Boyut aynıysa ConPTY'ye WINCH gönderme — TUI tam ekran yenileyip
      // hayalet "ajan cevap verdi" döngüsü başlatır.
      void window.agentdeck.resizeTerminal({
        terminalId: terminal.id,
        cols: instance.cols,
        rows: instance.rows
      })
      instance.focus()
    })

    return () => cancelAnimationFrame(frame)
  }, [active, terminal.id, xterm])

  const attentionClass =
    chrome === 'full' && attention === 'needsAttention' ? ' terminal-view--attention' : ''
  const bareClass = chrome === 'bare' ? ' terminal-view--bare' : ''

  return (
    <article
      className={`terminal-view${bareClass}${attentionClass}${waiting ? ' terminal-view--waiting' : ''}${replied ? ' terminal-view--replied' : ''}`}
      onKeyDownCapture={() => dismissWaitingRef.current()}
      onCompositionEndCapture={() => dismissWaitingRef.current()}
      onDoubleClick={onDoubleClick}
      onContextMenu={
        onDoubleClick
          ? (event) => {
            event.preventDefault()
            onDoubleClick()
          }
          : undefined
      }
    >
      {chrome === 'full' ? (
        <header className="terminal-view__header">
          <span className={`terminal-view__profile terminal-view__profile--${terminal.profile}`}>
            {PROFILE_LABELS[terminal.profile]}
          </span>
          <span className="terminal-view__name">{terminal.name}</span>
          <button
            type="button"
            className="terminal-view__close"
            aria-label="Terminali kapat"
            onClick={(event) => {
              event.stopPropagation()
              onClose()
            }}
          >
            ✕
          </button>
        </header>
      ) : null}
      <div className="terminal-view__body">
        {spawnError ? (
          <div className="terminal-view__error" role="alert">
            <p className="terminal-view__error-title">Terminal başlatılamadı</p>
            <p className="terminal-view__error-message">{spawnError}</p>
          </div>
        ) : null}
        <div className="terminal-view__terminal">
          <div className="terminal-view__xterm-host" ref={containerRef} />
        </div>
      </div>
    </article>
  )
}
