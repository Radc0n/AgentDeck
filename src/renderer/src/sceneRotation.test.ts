import { describe, expect, it } from 'vitest'
import { SCENES } from './scene/registry'
import { mixedSceneKind, nextSceneKind, SCENE_ROTATION_MS } from './sceneRotation'
import { parseScenePrefs, useSceneStore } from './store/scene'

const start = 1000

describe('sahne seçimi', () => {
  it('yedi sahnede sırayla döner', () => {
    SCENES.forEach((entry, i) => expect(nextSceneKind(entry.kind)).toBe(SCENES[(i + 1) % SCENES.length].kind))
  })
  it('eski ve yeni tercihleri okur, yabancı alanları varsayılana döndürür', () => {
    for (const { kind } of SCENES) {
      expect(parseScenePrefs(JSON.stringify({ enabled: true, kind, mixed: true, side: 'right' })))
        .toEqual({ kind, mixed: true, side: 'right' })
    }
    expect(parseScenePrefs('{"kind":"code"}').kind).toBe('code')
    expect(parseScenePrefs('{"kind":"flow"}').kind).toBe('flow')
    expect(parseScenePrefs('{"kind":"unknown","mixed":"true","enabled":1}'))
      .toEqual({ kind: 'flow', mixed: false, side: 'left' })
  })
  it('süre dolmadan ve Karışık kapalıyken geçmez', () => {
    expect(mixedSceneKind('flow', true, start, start + SCENE_ROTATION_MS - 1)).toBe('flow')
    expect(mixedSceneKind('flow', false, start, start + SCENE_ROTATION_MS)).toBe('flow')
    expect(mixedSceneKind('flow', true, start, start - 1)).toBe('flow')
  })
  it('tam eşikte başka bir sahne seçer, mevcut sahneyi seçmez', () => {
    for (const { kind } of SCENES) {
      for (const random of [0, 0.5, 0.999999]) {
        expect(mixedSceneKind(kind, true, start, start + SCENE_ROTATION_MS, () => random)).not.toBe(kind)
      }
    }
  })
  it('enter eylemi gelene kadar bekler, değişimden sonra süreyi yeniler', () => {
    const original = useSceneStore.getState()
    try {
      useSceneStore.setState({ kind: 'flow', mixed: true, lastChangedAt: start })
      expect(useSceneStore.getState().kind).toBe('flow')
      useSceneStore.getState().onSceneEnter(start + SCENE_ROTATION_MS - 1)
      expect(useSceneStore.getState().kind).toBe('flow')
      useSceneStore.getState().onSceneEnter(start + SCENE_ROTATION_MS)
      const changed = useSceneStore.getState()
      expect(changed.kind).not.toBe('flow')
      expect(changed.lastChangedAt).toBe(start + SCENE_ROTATION_MS)
      changed.onSceneEnter(start + SCENE_ROTATION_MS + 1)
      expect(useSceneStore.getState().kind).toBe(changed.kind)
    } finally { useSceneStore.setState(original) }
  })
  it('Karışık açılınca ve aynı sahne seçilince saati yeniler', () => {
    const original = useSceneStore.getState()
    try {
      useSceneStore.setState({ mixed: false, lastChangedAt: 0 })
      useSceneStore.getState().setMixed(true)
      const started = useSceneStore.getState().lastChangedAt
      expect(started).toBeGreaterThan(0)
      useSceneStore.getState().onSceneEnter(started + 1)
      useSceneStore.setState({ lastChangedAt: 0 })
      useSceneStore.getState().setKind(useSceneStore.getState().kind)
      expect(useSceneStore.getState().lastChangedAt).toBeGreaterThan(0)
    } finally { useSceneStore.setState(original) }
  })

})
