import type { TerminalProfile } from '../shared/types'

export interface TerminalLabel {
  profile: TerminalProfile
  /** Sekme adı, ör. "Claude 2". */
  label?: string
  projectName?: string
}

const PROFILE_NAMES: Record<TerminalProfile, string> = {
  grok: 'Grok',
  shell: 'Terminal',
  claude: 'Claude',
  cursor: 'Cursor',
  codex: 'Codex',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  custom: 'Komut'
}

export interface AttentionNotice {
  title: string
  body: string
}

/** Toast metni: hangi ajan, hangi projede yanıt verdi. */
export function buildAttentionNotice(info: TerminalLabel | undefined): AttentionNotice {
  if (!info) {
    return { title: 'AgentDeck', body: 'Bir terminal dikkatinizi bekliyor.' }
  }
  const agent = info.label?.trim() || PROFILE_NAMES[info.profile]
  const project = info.projectName?.trim()
  return {
    title: project ? `${agent} · ${project}` : agent,
    body: 'Yanıt verdi, seni bekliyor.'
  }
}

/** Elle "okunmadı" işaretlenen proje sekmesi için toast metni. */
export function buildMarkedUnreadNotice(projectName: string): AttentionNotice {
  return {
    title: projectName.trim() || 'AgentDeck',
    body: 'Okunmadı olarak işaretledin.'
  }
}

/** Dock rozeti: bekleyen ajan sayısı; 0 ise rozet temizlenir. */
export function dockBadgeText(pendingCount: number): string {
  return pendingCount > 0 ? String(pendingCount) : ''
}
