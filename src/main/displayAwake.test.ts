import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDisplayAwake, type DisplayBlocker } from './displayAwake'

let dir: string
let file: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'display-awake-'))
  file = join(dir, 'power-settings.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function fakeBlocker(): DisplayBlocker & { active: Set<number> } {
  const active = new Set<number>()
  let next = 0
  return {
    active,
    start: () => {
      active.add(next)
      return next++
    },
    stop: (id) => void active.delete(id)
  }
}

describe('createDisplayAwake', () => {
  it('açıp kapatır, tekrar açmak ikinci bir engel bırakmaz', () => {
    const blocker = fakeBlocker()
    const display = createDisplayAwake(() => file, blocker)
    expect(display.setEnabled(true)).toBe(true)
    display.setEnabled(true)
    expect(blocker.active.size).toBe(1)
    expect(display.setEnabled(false)).toBe(false)
    expect(blocker.active.size).toBe(0)
  })

  it('tercih uygulama yeniden açılınca geri gelir', () => {
    createDisplayAwake(() => file, fakeBlocker()).setEnabled(true)
    const reopened = createDisplayAwake(() => file, fakeBlocker())
    expect(reopened.isEnabled()).toBe(false)
    reopened.restore()
    expect(reopened.isEnabled()).toBe(true)
  })

  it('dosya yoksa veya bozuksa kapalı kalır', () => {
    const display = createDisplayAwake(() => file, fakeBlocker())
    for (const content of [null, '{bozuk', 'null', '{"keepDisplayOn":"evet"}']) {
      if (content !== null) writeFileSync(file, content)
      display.restore()
      expect(display.isEnabled()).toBe(false)
    }
  })
})
