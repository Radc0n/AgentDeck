import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'

/**
 * Uygulamayla gelen skill'leri kullanıcının ajanlarına kurar. Kural: kullanıcının
 * dosyasına dokunma. Bizim kurmadığımız bir skill klasörü (ya da symlink) olduğu
 * gibi kalır; bizim kurduklarımızda yalnız değiştirilmemiş dosyalar güncellenir.
 * Hiçbir dosya silinmez.
 */

export interface SkillInstallState {
  consent: boolean | null
  /** Hedef dosyanın mutlak yolu → bizim yazdığımız içeriğin özeti */
  files: Record<string, string>
}

export interface SkillInstallResult {
  installed: string[]
  skipped: string[]
}

export function skillTargets(home: string = homedir()): string[] {
  // Skill metinleri run_agent.py'yi ~/.claude/skills altında çağırır; o hedef hep vardır.
  const targets = [join(home, '.claude', 'skills')]
  if (existsSync(join(home, '.codex'))) {
    targets.push(join(home, '.codex', 'skills'))
  }
  return targets
}

export function readInstallState(stateFile: string): SkillInstallState {
  try {
    const raw = JSON.parse(readFileSync(stateFile, 'utf8')) as Partial<SkillInstallState>
    return {
      consent: typeof raw.consent === 'boolean' ? raw.consent : null,
      files: raw.files ?? {}
    }
  } catch {
    return { consent: null, files: {} }
  }
}

export function writeInstallState(stateFile: string, state: SkillInstallState): void {
  mkdirSync(dirname(stateFile), { recursive: true })
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state))
  renameSync(`${stateFile}.tmp`, stateFile)
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__pycache__' || entry.name === '.DS_Store') {
      return []
    }
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return listFiles(path)
    }
    return entry.isFile() ? [path] : []
  })
}

const hashFile = (path: string): string =>
  createHash('sha256').update(readFileSync(path)).digest('hex')

function exists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

/** macOS araçlarına (swift, sips, brew) bağlı olanlar Windows'a kurulmaz. */
const MAC_ONLY = new Set(['logo_creator', 'review_security'])

export function skillNames(
  sourceDir: string,
  platform: NodeJS.Platform = process.platform
): string[] {
  return readdirSync(sourceDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !(platform === 'win32' && MAC_ONLY.has(entry.name)))
    .map((entry) => entry.name)
}

/** Bu skill klasörünü biz mi kurduk (ya da hiç yok mu)? */
function isOurs(skillDir: string, state: SkillInstallState): boolean {
  if (!exists(skillDir)) {
    return true
  }
  return (
    !lstatSync(skillDir).isSymbolicLink() &&
    Object.keys(state.files).some((file) => file.startsWith(`${skillDir}${sep}`))
  )
}

/** Sorulacak bir şey var mı: en az bir hedefte en az bir skill eksik. */
export function hasMissingSkills(sourceDir: string, targets: string[]): boolean {
  return targets.some((target) =>
    skillNames(sourceDir).some((name) => !exists(join(target, name)))
  )
}

export function installSkills(
  sourceDir: string,
  targets: string[],
  state: SkillInstallState
): SkillInstallResult {
  const installed = new Set<string>()
  const skipped = new Set<string>()

  for (const target of targets) {
    for (const name of skillNames(sourceDir)) {
      const skillDir = join(target, name)
      if (!isOurs(skillDir, state)) {
        skipped.add(name)
        continue
      }
      const skillSource = join(sourceDir, name)
      for (const source of listFiles(skillSource)) {
        const destination = join(skillDir, relative(skillSource, source))
        const wanted = hashFile(source)
        if (exists(destination)) {
          const current = hashFile(destination)
          if (current === wanted) {
            state.files[destination] = wanted
            continue
          }
          if (current !== state.files[destination]) {
            continue // kullanıcı değiştirmiş
          }
        }
        mkdirSync(dirname(destination), { recursive: true })
        copyFileSync(source, destination)
        state.files[destination] = wanted
      }
      installed.add(name)
    }
  }

  return { installed: [...installed], skipped: [...skipped] }
}
