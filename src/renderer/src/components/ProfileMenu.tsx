import { Fragment, useLayoutEffect, useRef } from 'react'
import { PROFILE_OPTIONS, type SelectableProfile } from '../hooks/useAddTerminal'
import { ProfileIcon } from './ProfileIcon'

const ANCHOR_GAP_PX = 6
const VIEWPORT_PADDING_PX = 8

interface ProfileMenuProps {
  /** Menünün, içinde durduğu + sarmalayıcısının hangi kenarına hizalanacağı */
  align: 'start' | 'end'
  disabled: boolean
  onSelect: (profile: SelectableProfile) => void
}

export function ProfileMenu({ align, disabled, onSelect }: ProfileMenuProps): React.JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current
    const anchor = menu?.parentElement
    if (!menu || !anchor) {
      return
    }

    // offsetWidth/Height: açılış animasyonunun transform'u ölçümü bozmasın
    const place = (): void => {
      const rect = anchor.getBoundingClientRect()
      const left = align === 'start' ? rect.left : rect.right - menu.offsetWidth
      const top = rect.bottom + ANCHOR_GAP_PX
      const maxLeft = window.innerWidth - menu.offsetWidth - VIEWPORT_PADDING_PX
      const maxTop = window.innerHeight - menu.offsetHeight - VIEWPORT_PADDING_PX
      menu.style.left = `${Math.max(VIEWPORT_PADDING_PX, Math.min(left, maxLeft))}px`
      menu.style.top = `${Math.max(VIEWPORT_PADDING_PX, Math.min(top, maxTop))}px`
    }

    // Popover üst katmanda çizilir; terminal alanının overflow'u menüyü kesmez
    menu.showPopover()
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [align])

  return (
    <div
      ref={menuRef}
      className="profile-menu"
      popover="manual"
      role="menu"
      aria-label="Terminal profili"
    >
      {PROFILE_OPTIONS.map((option) => (
        <Fragment key={option.profile}>
          {option.profile === 'shell' ? (
            <div className="profile-menu__separator" role="separator" />
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="profile-menu__item"
            disabled={disabled}
            onClick={() => onSelect(option.profile)}
          >
            <ProfileIcon profile={option.profile} size={22} className="profile-menu__icon" />
            {option.label}
          </button>
        </Fragment>
      ))}
    </div>
  )
}
