import { describe, expect, it } from 'vitest'
import { compositionSceneInput, classifySceneKey, sceneShortcut, shouldTabFocusTerminal, shouldTypingFocusTerminal } from './sceneKeys'
import { parseScenePrefs } from './store/scene'

const key = { code: 'KeyS', metaKey: false, ctrlKey: false, shiftKey: true, altKey: false }

describe('sceneShortcut', () => {
  it('macOS ve diğerlerinde kendi ana tuşunu ister', () => {
    expect(sceneShortcut({ ...key, metaKey: true }, true)).toBe('toggle-scene')
    expect(sceneShortcut({ ...key, ctrlKey: true }, false)).toBe('toggle-scene')
    expect(sceneShortcut({ ...key, ctrlKey: true }, true)).toBeNull()
  })

  it('Shift olmadan ya da başka harfte karışmaz', () => {
    expect(sceneShortcut({ ...key, metaKey: true, shiftKey: false }, true)).toBeNull()
    expect(sceneShortcut({ ...key, metaKey: true, code: 'KeyV' }, true)).toBeNull()
  })
})

describe('shouldTabFocusTerminal', () => {
  const tab = { key: 'Tab', hasModifier: false, inTerminal: false, inFieldOrPopup: false }

  it('boştayken terminale geçer', () => {
    expect(shouldTabFocusTerminal(tab)).toBe(true)
  })

  it('terminaldeyken Tab tamamlamaya kalır', () => {
    expect(shouldTabFocusTerminal({ ...tab, inTerminal: true })).toBe(false)
  })

  it('yazı alanı, menü ve Shift+Tab eski davranışını korur', () => {
    expect(shouldTabFocusTerminal({ ...tab, inFieldOrPopup: true })).toBe(false)
    expect(shouldTabFocusTerminal({ ...tab, hasModifier: true })).toBe(false)
  })
})

describe('shouldTypingFocusTerminal', () => {
  const typing = { input: 'char' as const, inTerminal: false, inFieldOrPopup: false }

  it('odak boştayken harf terminale geçirir', () => {
    expect(shouldTypingFocusTerminal(typing)).toBe(true)
  })

  it('boşluk, Enter, silme ve kısayollar odağı taşımaz', () => {
    for (const input of ['space', 'enter', 'backspace', null] as const) {
      expect(shouldTypingFocusTerminal({ ...typing, input })).toBe(false)
    }
  })

  it('terminalde, yazı alanında ve açık menüde karışmaz', () => {
    expect(shouldTypingFocusTerminal({ ...typing, inTerminal: true })).toBe(false)
    expect(shouldTypingFocusTerminal({ ...typing, inFieldOrPopup: true })).toBe(false)
  })
})

describe('parseScenePrefs', () => {
  it('kaydı okur, açık kalmış sahneyi geri yüklemez, bozuk kayıtta varsayılana döner', () => {
    expect(parseScenePrefs('{"enabled":true,"kind":"code","side":"right"}')).toEqual({
      kind: 'code',
      side: 'right',
      mixed: false
    })
    const defaults = { kind: 'flow', side: 'left', mixed: false }
    expect(parseScenePrefs(null)).toEqual(defaults)
    expect(parseScenePrefs('{bozuk')).toEqual(defaults)
    expect(parseScenePrefs('null')).toEqual(defaults)
    expect(parseScenePrefs('{"kind":"x","side":3}')).toEqual(defaults)
  })
})

describe('classifySceneKey', () => {
  const event = { key: 'a', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }
  it('Türkçe, Option ve tekrar tuşlarında yalnızca türü döndürür', () => {
    for (const key of ['a', 'ş', 'ı', 'ğ', 'ü', 'ö', 'ç', 'İ', '🌍']) {
      expect(classifySceneKey({ ...event, key })).toBe('char')
      expect(classifySceneKey({ ...event, key, altKey: true })).toBe('char')
    }
    expect(classifySceneKey({ ...event, key: ' ' })).toBe('space')
    expect(classifySceneKey({ ...event, key: 'Backspace' })).toBe('backspace')
    const held = { ...event, key: 'ş', repeat: true }
    expect(classifySceneKey(held)).toBe('char')
  })
  it('Shift ve Option Enter satır göndermez', () => {
    expect(classifySceneKey({ ...event, key: 'Enter' })).toBe('enter')
    expect(classifySceneKey({ ...event, key: 'Enter', shiftKey: true })).toBe('space')
    expect(classifySceneKey({ ...event, key: 'Enter', altKey: true })).toBe('space')
  })
  it('kısayolları, bileşimi ve denetim tuşlarını dışarıda bırakır; AltGr yazısı geçer', () => {
    expect(classifySceneKey({ ...event, ctrlKey: true })).toBeNull()
    expect(classifySceneKey({ ...event, metaKey: true })).toBeNull()
    expect(classifySceneKey({ ...event, isComposing: true })).toBeNull()
    for (const key of ['Tab', 'Dead', 'ArrowUp', 'Escape', 'Delete', 'F1', '\n', '\u007f']) {
      expect(classifySceneKey({ ...event, key })).toBeNull()
    }
    expect(classifySceneKey({ ...event, key: '@', ctrlKey: true, altKey: true,
      getModifierState: (key) => key === 'AltGraph' })).toBe('char')
  })
})

it('IME yalnızca dolu bir tamamlamada bir tür üretir; Alt gezinmesi yazı değildir', () => {
  expect(compositionSceneInput(false)).toBeNull()
  expect(compositionSceneInput(true)).toBe('char')
  const event = { key: 'b', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false }
  expect(classifySceneKey(event, false)).toBeNull()
  expect(classifySceneKey(event, true)).toBe('char')
  expect(classifySceneKey({ ...event, getModifierState: () => true }, false)).toBe('char')
})
