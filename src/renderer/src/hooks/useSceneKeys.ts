import { useEffect } from 'react'
import { sendSceneInput, setActiveScene } from '../scene/engine'
import { nextSceneKind } from '../sceneRotation'
import {
  compositionSceneInput,
  classifySceneKey,
  sceneShortcut,
  shouldTabFocusTerminal,
  shouldTypingFocusTerminal
} from '../sceneKeys'
import { useSceneStore } from '../store/scene'
import { useWorkspaceStore } from '../store/workspace'

const POPUP_SELECTOR = '[role="dialog"], [role="menu"], [role="listbox"]'
const FIELD_SELECTOR = 'input, textarea, select, [contenteditable="true"]'
const TERMINAL_INPUT_SELECTOR = '.terminal-workspace__pane--active .xterm-helper-textarea'

function isBoardVisible(): boolean {
  const { activeProjectId, viewModeByProjectId } = useWorkspaceStore.getState()
  return viewModeByProjectId[activeProjectId] === 'board'
}

function handleShortcut(event: KeyboardEvent): boolean {
  const shortcut = sceneShortcut(event, navigator.platform.startsWith('Mac'))
  if (!shortcut) {
    return false
  }
  if (event.repeat) return true
  const scene = useSceneStore.getState()
  if (shortcut === 'toggle-scene') {
    const { activeProjectId, setViewMode } = useWorkspaceStore.getState()
    // Board üstteyken kısayol görünmez bir ayarı değiştirmesin; sahneyi öne getirir
    const show = isBoardVisible() || !scene.enabled
    setViewMode(activeProjectId, 'terminals')
    scene.setEnabled(show)
  } else if (!scene.enabled || isBoardVisible()) {
    return false
  } else if (shortcut === 'next-kind') {
    scene.setKind(nextSceneKind(scene.kind))
  } else {
    scene.toggleEnlarged()
  }
  return true
}

function readFocusContext(): { inTerminal: boolean; inFieldOrPopup: boolean } {
  const focused = document.activeElement
  const inTerminal = focused?.closest('.xterm') != null
  return {
    inTerminal,
    inFieldOrPopup:
      document.querySelector(POPUP_SELECTOR) !== null ||
      (!inTerminal && focused?.closest(FIELD_SELECTOR) != null)
  }
}

function focusActiveTerminal(): boolean {
  if (isBoardVisible()) {
    return false
  }
  const input = document.querySelector<HTMLTextAreaElement>(TERMINAL_INPUT_SELECTOR)
  input?.focus({ preventScroll: true })
  return input !== null
}

function handleTab(event: KeyboardEvent): boolean {
  const focusTerminal = shouldTabFocusTerminal({
    key: event.key,
    hasModifier: event.shiftKey || event.ctrlKey || event.metaKey || event.altKey,
    ...readFocusContext()
  })
  return focusTerminal && focusActiveTerminal()
}

/** Olay durdurulmaz: tarayıcı harfi yeni odağa, yani terminale yazar. */
function handleTyping(event: KeyboardEvent): void {
  const input = classifySceneKey(event, navigator.platform.startsWith('Mac'))
  if (input === 'char' && shouldTypingFocusTerminal({ input, ...readFocusContext() })) {
    focusActiveTerminal()
  }
}

/** Sahne kısayolları; fareye gitmeden terminale geçiren Tab ve harf tuşları. */
export function useSceneKeys(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (handleShortcut(event) || handleTab(event)) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      handleTyping(event)
      const scene = useSceneStore.getState()
      if (!scene.enabled || isBoardVisible() || !document.activeElement?.closest('.xterm')) return
      const kind = classifySceneKey(event, navigator.platform.startsWith('Mac'))
      if (!kind) return
      setActiveScene(scene.kind)
      const accepted = sendSceneInput(kind)
      if (accepted && kind === 'enter') scene.onSceneEnter()
    }
    const handleCompositionEnd = (event: CompositionEvent): void => {
      const scene = useSceneStore.getState()
      if (!scene.enabled || isBoardVisible() || !(event.target instanceof Element) ||
          !event.target.closest('.xterm')) return
      const kind = compositionSceneInput(event.data.length > 0)
      if (kind) {
        setActiveScene(scene.kind)
        sendSceneInput(kind)
      }
    }
    window.addEventListener('compositionend', handleCompositionEnd, true)
    // capture: xterm tuşu PTY'ye yazmadan önce karar verilir
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('compositionend', handleCompositionEnd, true)
    }
  }, [])
}
