import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import type { Terminal, TerminalProfile } from '../global'
import { useAddTerminal } from '../hooks/useAddTerminal'
import { useWorkspaceStore } from '../store/workspace'
import { traceForTerminal, type AgentHost } from '../tmAgentStrip'
import { ProfileIcon } from './ProfileIcon'
import { ProfileMenu } from './ProfileMenu'
import { TabScroller } from './TabScroller'

const PROFILE_LABELS: Record<TerminalProfile, string> = {
  grok: 'Grok',
  shell: 'Shell',
  claude: 'Claude',
  cursor: 'Cursor',
  codex: 'Codex',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  custom: 'Özel'
}

const DRAG_THRESHOLD_PX = 6
const MENU_VIEWPORT_PADDING_PX = 8

interface TabContextMenuState {
  terminalId: string
  x: number
  y: number
}

interface TerminalTabContextMenuProps {
  terminalName: string
  x: number
  y: number
  onRename: () => void
  onCloseTab: () => void
  onDismiss: () => void
}

function TerminalTabContextMenu({
  terminalName,
  x,
  y,
  onRename,
  onCloseTab,
  onDismiss
}: TerminalTabContextMenuProps): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onDismiss()
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onDismiss()
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('blur', onDismiss)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('blur', onDismiss)
    }
  }, [onDismiss])

  useEffect(() => {
    const menu = menuRef.current
    if (!menu) {
      return
    }
    const rect = menu.getBoundingClientRect()
    const maxLeft = window.innerWidth - rect.width - MENU_VIEWPORT_PADDING_PX
    const maxTop = window.innerHeight - rect.height - MENU_VIEWPORT_PADDING_PX
    menu.style.left = `${Math.max(MENU_VIEWPORT_PADDING_PX, Math.min(x, maxLeft))}px`
    menu.style.top = `${Math.max(MENU_VIEWPORT_PADDING_PX, Math.min(y, maxTop))}px`
  }, [x, y])

  return (
    <div
      ref={menuRef}
      className="project-context-menu"
      role="menu"
      aria-label={`${terminalName} sekme menüsü`}
      style={{ left: x, top: y }}
    >
      <button
        type="button"
        role="menuitem"
        className="project-context-menu__item"
        onClick={() => {
          onDismiss()
          onRename()
        }}
      >
        Yeniden adlandır
      </button>
      <div className="project-context-menu__separator" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="project-context-menu__item project-context-menu__item--danger"
        onClick={() => {
          onDismiss()
          onCloseTab()
        }}
      >
        Sekmeyi kapat
      </button>
    </div>
  )
}

interface AgentToggleProps {
  host: AgentHost
  open: boolean
  onToggle: () => void
}

/** "2/4" sayacı ve ok; hata varsa kırmızı "1 hata". */
function AgentToggle({ host, open, onToggle }: AgentToggleProps): React.JSX.Element {
  const summary = `${host.done}/${host.total} ajan bitti${host.errors > 0 ? `, ${host.errors} hata` : ''}`
  return (
    <button
      type="button"
      className={`terminal-tabs__agents${host.errors > 0 ? ' terminal-tabs__agents--error' : ''}`}
      aria-expanded={open}
      aria-label={`${summary}. Ajanları ${open ? 'gizle' : 'göster'}`}
      title={summary}
      onClick={onToggle}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {host.errors > 0 ? `${host.errors} hata` : `${host.done}/${host.total}`}
      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
        <path
          d={open ? 'M2.5 6.25 5 3.75l2.5 2.5' : 'M2.5 3.75 5 6.25l2.5-2.5'}
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}

interface TerminalTabsProps {
  projectId: string
  terminals: Terminal[]
  hosts: AgentHost[]
  /** Şu an kendisi ya da bir ajanı görünen host */
  shownHostKey: string | null
  openHostKey: string | null
  onToggleHost: (host: AgentHost) => void
  activeTerminalId: string | null
  onSelect: (terminalId: string) => void
  onClose: (terminalId: string) => void
}

function resolveTerminalInsertionSlot(
  clientX: number,
  tabRects: Array<{ left: number; width: number }>
): number {
  for (let i = 0; i < tabRects.length; i++) {
    const rect = tabRects[i]
    if (clientX < rect.left + rect.width / 2) {
      return i
    }
  }
  return tabRects.length
}

export function TerminalTabs({
  projectId,
  terminals,
  hosts,
  shownHostKey,
  openHostKey,
  onToggleHost,
  activeTerminalId,
  onSelect,
  onClose
}: TerminalTabsProps): React.JSX.Element {
  const attentionByTerminalId = useWorkspaceStore((state) => state.attentionByTerminalId)
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)
  const tmTraceByRunId = useWorkspaceStore((state) => state.tmTraceByRunId)
  const reorderTerminals = useWorkspaceStore((state) => state.reorderTerminals)
  const renameTerminal = useWorkspaceStore((state) => state.renameTerminal)
  const { canAdd, isAdding, addTerminalWithProfile } = useAddTerminal()
  const [menuOpen, setMenuOpen] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [insertionSlot, setInsertionSlot] = useState<number | null>(null)
  const addRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<(HTMLDivElement | null)[]>([])
  const dragStartRef = useRef<{ id: string; startX: number; didDrag: boolean } | null>(null)
  const [contextMenu, setContextMenu] = useState<TabContextMenuState | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const renameInputRef = useRef<HTMLInputElement>(null)
  // Enter/Escape sonrası input unmount olurken gelen blur ikinci kez commit etmesin
  const pendingRenameIdRef = useRef<string | null>(null)

  const sorted = [...terminals].sort((a, b) => a.order - b.order)

  useEffect(() => {
    if (!menuOpen) {
      return
    }

    const handlePointerDown = (event: PointerEvent): void => {
      if (!addRef.current?.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => window.removeEventListener('pointerdown', handlePointerDown)
  }, [menuOpen])

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus()
      renameInputRef.current.select()
    }
  }, [renamingId])

  // Sekme listeden düşerse (kapatıldı / proje değişti) düzenleme ve menü kapansın
  useEffect(() => {
    if (renamingId && !terminals.some((terminal) => terminal.id === renamingId)) {
      pendingRenameIdRef.current = null
      setRenamingId(null)
    }
    if (contextMenu && !terminals.some((terminal) => terminal.id === contextMenu.terminalId)) {
      setContextMenu(null)
    }
  }, [terminals, renamingId, contextMenu])

  const dismissContextMenu = useCallback(() => setContextMenu(null), [])

  const startRename = (terminal: Terminal): void => {
    setContextMenu(null)
    setMenuOpen(false)
    setRenameDraft(terminal.name)
    setRenamingId(terminal.id)
    pendingRenameIdRef.current = terminal.id
  }

  const cancelRename = (): void => {
    pendingRenameIdRef.current = null
    setRenamingId(null)
  }

  const commitRename = (): void => {
    const terminalId = pendingRenameIdRef.current
    if (!terminalId) {
      return
    }
    pendingRenameIdRef.current = null
    setRenamingId(null)

    const name = renameDraft.trim()
    const current = terminals.find((terminal) => terminal.id === terminalId)
    if (!current || !name || name === current.name || !projectId) {
      return
    }

    renameTerminal(projectId, terminalId, name)
    void window.agentdeck
      .renameTerminal({ terminalId, label: name })
      .catch((error) => console.error('Terminal adı güncellenemedi:', error))
  }

  const resetDrag = (): void => {
    dragStartRef.current = null
    setDraggingId(null)
    setInsertionSlot(null)
  }

  const measureRects = (): Array<{ left: number; width: number }> =>
    tabRefs.current
      .slice(0, sorted.length)
      .map((el) => {
        if (!el) {
          return null
        }
        const { left, width } = el.getBoundingClientRect()
        return { left, width }
      })
      .filter((rect): rect is { left: number; width: number } => rect !== null)

  const handlePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
    terminalId: string
  ): void => {
    if (event.button !== 0) {
      return
    }
    // Kapat düğmesi ve ad düzenleme kutusu drag başlatmasın
    if ((event.target as HTMLElement).closest('.terminal-tabs__close, .terminal-tabs__rename-input')) {
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    dragStartRef.current = { id: terminalId, startX: event.clientX, didDrag: false }
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragStartRef.current
    if (!drag) {
      return
    }

    if (!drag.didDrag && Math.abs(event.clientX - drag.startX) >= DRAG_THRESHOLD_PX) {
      drag.didDrag = true
      setDraggingId(drag.id)
      setMenuOpen(false)
    }

    if (drag.didDrag) {
      setInsertionSlot(resolveTerminalInsertionSlot(event.clientX, measureRects()))
    }
  }

  const handlePointerUp = (
    event: React.PointerEvent<HTMLDivElement>,
    terminalId: string
  ): void => {
    const drag = dragStartRef.current
    if (!drag) {
      return
    }

    if (drag.didDrag) {
      const fromIndex = sorted.findIndex((terminal) => terminal.id === drag.id)
      const toSlot = resolveTerminalInsertionSlot(event.clientX, measureRects())
      if (fromIndex !== -1 && projectId) {
        reorderTerminals(projectId, fromIndex, toSlot)
      }
    } else {
      onSelect(terminalId)
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    resetDrag()
  }

  const handlePointerCancel = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    resetDrag()
  }

  const isDragging = draggingId !== null

  return (
    <div className="terminal-tabs">
      {/* Sekmeler ayrı scroll; + overflow dışında kalsın ki profil menüsü kesilmesin */}
      <TabScroller
        className="terminal-tabs__list"
        label="Proje terminalleri"
        activeKey={`${activeTerminalId ?? ''}|${shownHostKey ?? ''}`}
      >
        {sorted.map((terminal, index) => {
          const host = hosts.find((entry) => entry.terminalId === terminal.id) ?? null
          const trace = host ? null : traceForTerminal(tmRuns, tmTraceByRunId, terminal.id)
          // Ajanı görünen ana sekme de etkin çizilir; hangisi olduğunu şerit gösterir
          const isActive =
            terminal.id === activeTerminalId || (host !== null && host.key === shownHostKey)
          const attention = attentionByTerminalId[terminal.id] ?? 'idle'
          const needsAttention = attention === 'needsAttention'
          const isItemDragging = draggingId === terminal.id
          const isRenaming = renamingId === terminal.id
          const tabClass = [
            'terminal-tabs__tab',
            isActive ? 'terminal-tabs__tab--active' : '',
            needsAttention ? 'terminal-tabs__tab--attention' : ''
          ]
            .filter(Boolean)
            .join(' ')

          return (
            <Fragment key={terminal.id}>
              {isDragging && insertionSlot === index ? (
                <div className="terminal-tabs__insertion-line" aria-hidden="true" />
              ) : null}
              <div
                ref={(element) => {
                  tabRefs.current[index] = element
                }}
                className={[
                  'terminal-tabs__item',
                  host ? 'terminal-tabs__item--host' : '',
                  isItemDragging ? 'terminal-tabs__item--dragging' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-tab-active={isActive ? '' : undefined}
                data-tab-unread={needsAttention ? terminal.name : undefined}
                onPointerDown={(event) => handlePointerDown(event, terminal.id)}
                onPointerMove={handlePointerMove}
                onPointerUp={(event) => handlePointerUp(event, terminal.id)}
                onPointerCancel={handlePointerCancel}
                onContextMenu={(event) => {
                  event.preventDefault()
                  if (isRenaming) {
                    return
                  }
                  setMenuOpen(false)
                  setContextMenu({ terminalId: terminal.id, x: event.clientX, y: event.clientY })
                }}
                onDoubleClick={(event) => {
                  if ((event.target as HTMLElement).closest('.terminal-tabs__close, .terminal-tabs__agents')) {
                    return
                  }
                  if (!isRenaming) {
                    startRename(terminal)
                  }
                }}
              >
                {isRenaming ? (
                  <div
                    role="tab"
                    id={`terminal-tab-${terminal.id}`}
                    aria-selected={isActive}
                    aria-controls={`terminal-panel-${terminal.id}`}
                    className={`${tabClass} terminal-tabs__tab--renaming`}
                  >
                    <ProfileIcon
                      profile={terminal.profile}
                      size={18}
                      className="terminal-tabs__profile"
                      label={PROFILE_LABELS[terminal.profile]}
                    />
                    <input
                      ref={renameInputRef}
                      className="terminal-tabs__rename-input"
                      value={renameDraft}
                      maxLength={80}
                      aria-label="Sekme adı"
                      spellCheck={false}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitRename()
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          cancelRename()
                        }
                      }}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    role="tab"
                    id={`terminal-tab-${terminal.id}`}
                    aria-selected={isActive}
                    aria-controls={`terminal-panel-${terminal.id}`}
                    tabIndex={isActive ? 0 : -1}
                    className={tabClass}
                    title={`${terminal.name} — yeniden adlandırmak için çift tıkla veya sağ tıkla`}
                  >
                    <ProfileIcon
                      profile={terminal.profile}
                      size={18}
                      className="terminal-tabs__profile"
                      label={PROFILE_LABELS[terminal.profile]}
                    />
                    <span className="terminal-tabs__name">{terminal.name}</span>
                    {trace ? (
                      <span
                        className={`terminal-tabs__trace${trace.ok ? '' : ' terminal-tabs__trace--error'}`}
                        aria-label={`Koşu bitti: ${trace.done}/${trace.total} ajan${trace.ok ? '' : ', hata var'}`}
                      >
                        {trace.ok ? '✓' : '✕'} {trace.done}/{trace.total}
                      </span>
                    ) : null}
                    {needsAttention ? (
                      <span className="terminal-tabs__dot" aria-label="Dikkat gerekli" />
                    ) : null}
                  </button>
                )}
                {host ? (
                  <AgentToggle
                    host={host}
                    open={host.key === openHostKey}
                    onToggle={() => onToggleHost(host)}
                  />
                ) : null}
                <button
                  type="button"
                  className="terminal-tabs__close"
                  aria-label={`${terminal.name} sekmesini kapat`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onClose(terminal.id)
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M18 6 6 18M6 6l12 12"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </Fragment>
          )
        })}

        {isDragging && insertionSlot === sorted.length ? (
          <div className="terminal-tabs__insertion-line" aria-hidden="true" />
        ) : null}

        {/* Başlatan sekmesi olmayan koşular kendi sekmesinde durur, koşu bitince kalkar */}
        {hosts
          .filter((host) => host.terminalId === null)
          .map((host) => {
            const isShown = host.key === shownHostKey
            return (
              <div
                key={host.key}
                className="terminal-tabs__item terminal-tabs__item--host terminal-tabs__item--run"
                data-tab-active={isShown ? '' : undefined}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isShown}
                  className={`terminal-tabs__tab${isShown ? ' terminal-tabs__tab--active' : ''}`}
                  title={`terminal_manager koşusu: ${host.title}`}
                  onClick={() => onToggleHost(host)}
                >
                  <ProfileIcon profile="shell" size={18} className="terminal-tabs__profile" />
                  <span className="terminal-tabs__name">{host.title}</span>
                </button>
                <AgentToggle
                  host={host}
                  open={host.key === openHostKey}
                  onToggle={() => onToggleHost(host)}
                />
              </div>
            )
          })}
      </TabScroller>

      <div className="terminal-tabs__add" ref={addRef}>
        <button
          type="button"
          className="terminal-tabs__add-btn"
          disabled={!canAdd || isAdding}
          aria-label="Yeni terminal sekmesi"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          title={canAdd ? 'Yeni terminal' : 'Önce bir proje seçin'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 5v14M5 12h14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        {menuOpen ? (
          <ProfileMenu
            align="start"
            disabled={isAdding}
            onSelect={(profile) => {
              setMenuOpen(false)
              void addTerminalWithProfile(profile)
            }}
          />
        ) : null}
      </div>

      <span className="terminal-tabs__meta" aria-hidden="true">
        {projectId ? `${sorted.length} oturum` : null}
      </span>

      {contextMenu
        ? (() => {
            const target = sorted.find((terminal) => terminal.id === contextMenu.terminalId)
            if (!target) {
              return null
            }
            return (
              <TerminalTabContextMenu
                terminalName={target.name}
                x={contextMenu.x}
                y={contextMenu.y}
                onDismiss={dismissContextMenu}
                onRename={() => startRename(target)}
                onCloseTab={() => onClose(target.id)}
              />
            )
          })()
        : null}
    </div>
  )
}
