import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import {
  hasMissingSkills,
  installSkills,
  readInstallState,
  skillNames,
  skillTargets,
  writeInstallState
} from './skillInstaller'

const sourceDir = (): string =>
  join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'skills')
const stateFile = (): string => join(app.getPath('userData'), 'skills-install.json')

function install(): string {
  const state = readInstallState(stateFile())
  state.consent = true
  try {
    const { installed, skipped } = installSkills(sourceDir(), skillTargets(), state)
    const lines = [installed.length > 0 ? `Kurulu: ${installed.join(', ')}` : 'Yeni kurulan yok.']
    if (skipped.length > 0) {
      lines.push(`Sende zaten olanlara dokunulmadı: ${skipped.join(', ')}`)
    }
    return lines.join('\n')
  } finally {
    writeInstallState(stateFile(), state)
  }
}

/** Kullanıcıya sorar; onaylarsa kurar. Sonuç metni döner, vazgeçerse null. */
export async function askAndInstallSkills(window: BrowserWindow): Promise<string | null> {
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    buttons: ['Kur', 'Şimdi değil'],
    defaultId: 1,
    cancelId: 1,
    message: 'AgentDeck skill’leri ajanlarına kurulsun mu?',
    detail: [
      `${skillNames(sourceDir()).join(', ')};`,
      '~/.claude/skills klasörüne (Codex varsa ~/.codex/skills’e de) kopyalanır.',
      '',
      'Dikkat: Terminal Manager başka ajanlar başlatır. Dosya yazan ajanlar izin sormadan çalışır ',
      '(--dangerously-skip-permissions) ve senin kotanı kullanır.',
      '',
      process.platform === 'win32' ? 'Windows’ta ayrıca Git for Windows gerekir.' : '',
      'python3 ve kullanacağın ajan CLI’ları (claude, codex, agy) gerekir.'
    ].join('\n')
  })
  if (response !== 0) {
    const state = readInstallState(stateFile())
    writeInstallState(stateFile(), { ...state, consent: state.consent ?? false })
    return null
  }
  return install()
}

/** Açılışta: onay verilmişse sessizce güncelle, hiç sorulmamışsa bir kez sor. */
export async function setUpSkillsOnLaunch(window: BrowserWindow): Promise<void> {
  if (process.platform !== 'darwin' && process.platform !== 'win32') {
    return
  }
  const { consent } = readInstallState(stateFile())
  if (consent === true) {
    install()
  } else if (consent === null && hasMissingSkills(sourceDir(), skillTargets())) {
    await askAndInstallSkills(window)
  }
}
