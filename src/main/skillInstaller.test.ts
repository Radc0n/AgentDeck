import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasMissingSkills, installSkills, skillTargets, type SkillInstallState } from './skillInstaller'

let root: string
let source: string
let target: string
let state: SkillInstallState

const write = (path: string, content: string): void => {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}
const read = (path: string): string => readFileSync(path, 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'agentdeck-skills-'))
  source = join(root, 'source')
  target = join(root, 'home', '.claude', 'skills')
  state = { consent: true, files: {} }
  write(join(source, 'demo', 'SKILL.md'), 'v1')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('installSkills', () => {
  it('eksik skill kurulur ve sonraki sürümde güncellenir', () => {
    expect(hasMissingSkills(source, [target])).toBe(true)
    installSkills(source, [target], state)
    write(join(source, 'demo', 'SKILL.md'), 'v2')
    installSkills(source, [target], state)
    expect(read(join(target, 'demo', 'SKILL.md'))).toBe('v2')
    expect(hasMissingSkills(source, [target])).toBe(false)
  })

  it('kullanıcının değiştirdiği dosyaya dokunmaz', () => {
    installSkills(source, [target], state)
    write(join(target, 'demo', 'SKILL.md'), 'benim')
    write(join(source, 'demo', 'SKILL.md'), 'v2')
    installSkills(source, [target], state)
    expect(read(join(target, 'demo', 'SKILL.md'))).toBe('benim')
  })

  it('bizim kurmadığımız klasörü ve symlink’i atlar', () => {
    write(join(target, 'demo', 'SKILL.md'), 'benim')
    expect(installSkills(source, [target], state).skipped).toEqual(['demo'])
    expect(read(join(target, 'demo', 'SKILL.md'))).toBe('benim')

    rmSync(join(target, 'demo'), { recursive: true })
    symlinkSync(join(root, 'yok'), join(target, 'demo'))
    expect(installSkills(source, [target], state).skipped).toEqual(['demo'])
  })

  it('Codex hedefi yalnız ~/.codex varsa eklenir', () => {
    const home = join(root, 'home')
    expect(skillTargets(home)).toHaveLength(1)
    mkdirSync(join(home, '.codex'), { recursive: true })
    expect(skillTargets(home)).toHaveLength(2)
  })
})
