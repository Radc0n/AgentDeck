import type { SceneInput } from './scene/types'

export type SceneShortcut = 'toggle-scene' | 'next-kind' | 'enlarge'

interface ShortcutKeyEvent {
  code: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}

const SHORTCUTS: Record<string, SceneShortcut> = {
  KeyS: 'toggle-scene',
  KeyD: 'next-kind',
  KeyE: 'enlarge'
}

/** macOS'ta ⌘⇧, diğerlerinde Ctrl+Shift ile S / D / E. */
export function sceneShortcut(event: ShortcutKeyEvent, isMac: boolean): SceneShortcut | null {
  const primary = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!primary || !event.shiftKey || event.altKey) {
    return null
  }
  return SHORTCUTS[event.code] ?? null
}

interface TabContext {
  key: string
  hasModifier: boolean
  /** Odak zaten terminalde: Tab, tamamlamaya (shell/Claude) gitmeli */
  inTerminal: boolean
  /** Odak bir yazı alanında ya da açık bir menü/panelde: Tab orada gezinir */
  inFieldOrPopup: boolean
}

/** Tab, yalnızca odak başka hiçbir yerde kullanılmıyorken terminale atlar. */
export function shouldTabFocusTerminal(context: TabContext): boolean {
  return (
    context.key === 'Tab' &&
    !context.hasModifier &&
    !context.inTerminal &&
    !context.inFieldOrPopup
  )
}

interface TypingContext {
  /** `classifySceneKey` sonucu; kısayol ve denetim tuşlarında null */
  input: SceneInput | null
  inTerminal: boolean
  inFieldOrPopup: boolean
}

/**
 * Odak boştayken basılan harf terminale gider. Boşluk ve Enter dışarıda kalır:
 * odak bir düğmedeyse o düğmeye basmaya devam etmeliler.
 */
export function shouldTypingFocusTerminal(context: TypingContext): boolean {
  return context.input === 'char' && !context.inTerminal && !context.inFieldOrPopup
}

interface SceneKeyEvent {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  isComposing?: boolean
  getModifierState?: (key: string) => boolean
}

/** Gerçek karakter burada kalır; çağırana yalnızca tür döner. */
export function classifySceneKey(event: SceneKeyEvent, isMac = true): SceneInput | null {
  if (event.isComposing || event.metaKey) return null
  const altGr = event.getModifierState?.('AltGraph') === true
  if (event.ctrlKey && !altGr) return null
  if (!isMac && event.altKey && !altGr) return null
  if (event.key === 'Enter') return event.shiftKey || event.altKey ? 'space' : 'enter'
  if (event.key === 'Backspace') return 'backspace'
  if (event.key === ' ') return 'space'
  return Array.from(event.key).length === 1 && event.key >= ' ' && event.key !== '\u007f'
    ? 'char' : null
}

export function compositionSceneInput(hasText: boolean): SceneInput | null {
  return hasText ? 'char' : null
}
