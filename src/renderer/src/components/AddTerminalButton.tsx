import { useEffect, useRef, useState } from 'react'
import { PROFILE_OPTIONS, useAddTerminal } from '../hooks/useAddTerminal'
import { useWorkspaceStore } from '../store/workspace'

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

  const handleSelectProfile = (profile: (typeof PROFILE_OPTIONS)[number]['profile']): void => {
    setOpen(false)
    // Board açıkken yeni sekme görünsün
    if (activeProjectId) {
      setViewMode(activeProjectId, 'terminals')
    }
    void addTerminalWithProfile(profile)
  }

  return (
    <div className="add-terminal" ref={rootRef}>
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
        <div className="add-terminal__menu" role="menu" aria-label="Terminal profili">
          <p className="add-terminal__menu-title">Profil seçin</p>
          <div className="add-terminal__menu-options">
            {PROFILE_OPTIONS.map((option) => (
              <button
                key={option.profile}
                type="button"
                role="menuitem"
                className="btn btn--profile"
                disabled={isAdding}
                onClick={() => handleSelectProfile(option.profile)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
