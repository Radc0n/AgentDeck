import { useEffect, useRef, useState } from 'react'
import { type SelectableProfile, useAddTerminal } from '../hooks/useAddTerminal'
import { useWorkspaceStore } from '../store/workspace'
import { ProfileMenu } from './ProfileMenu'

export function AddTerminalButton(): React.JSX.Element {
  const { canAdd, isAdding, addTerminalWithProfile } = useAddTerminal()
  const activeProjectId = useWorkspaceStore((state) => state.activeProjectId)
  const setViewMode = useWorkspaceStore((state) => state.setViewMode)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }

    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => window.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const handleSelectProfile = (profile: SelectableProfile): void => {
    setOpen(false)
    // Board açıkken yeni sekme görünsün
    if (activeProjectId) {
      setViewMode(activeProjectId, 'terminals')
    }
    void addTerminalWithProfile(profile)
  }

  return (
    <div ref={rootRef}>
      <button
        type="button"
        className={`top-bar__icon-btn${open ? ' top-bar__icon-btn--active' : ''}`}
        disabled={!canAdd || isAdding}
        title={canAdd ? 'Yeni terminal ekle' : 'Önce bir proje seçin'}
        aria-label="Yeni terminal ekle"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          className="top-bar__icon"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      {open ? (
        <ProfileMenu align="end" disabled={isAdding} onSelect={handleSelectProfile} />
      ) : null}
    </div>
  )
}
