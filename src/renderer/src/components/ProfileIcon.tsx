import antigravityIcon from '../assets/profiles/antigravity.png'
import claudeIcon from '../assets/profiles/claude.png'
import codexIcon from '../assets/profiles/codex.png'
import cursorIcon from '../assets/profiles/cursor.png'
import grokIcon from '../assets/profiles/grok.png'
import opencodeIcon from '../assets/profiles/opencode.png'
import shellIcon from '../assets/profiles/shell.png'
import type { TerminalProfile } from '../global'

const PROFILE_ICONS: Record<TerminalProfile, string> = {
  claude: claudeIcon,
  codex: codexIcon,
  antigravity: antigravityIcon,
  opencode: opencodeIcon,
  grok: grokIcon,
  cursor: cursorIcon,
  shell: shellIcon,
  custom: shellIcon
}

interface ProfileIconProps {
  profile: TerminalProfile
  size: number
  className: string
  /** Yanında profil adı yazmıyorsa ekran okuyucu için ver */
  label?: string
}

export function ProfileIcon({
  profile,
  size,
  className,
  label = ''
}: ProfileIconProps): React.JSX.Element {
  return (
    <img
      className={className}
      src={PROFILE_ICONS[profile]}
      alt={label}
      width={size}
      height={size}
      draggable={false}
    />
  )
}
