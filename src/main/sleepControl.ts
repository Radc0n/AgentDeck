import { execFile } from 'node:child_process'
import { userInfo } from 'node:os'
import type { SetSleepDisabledResult, SleepState } from '../shared/ipc'

/**
 * macOS'ta kapak kapalıyken de uyanık kalmanın tek yolu `pmset disablesleep`;
 * powerSaveBlocker/caffeinate kapak kapanınca uykuyu engellemiyor. pmset root
 * istediği için ilk kullanımda macOS'un kendi şifre penceresiyle sudoers.d'ye
 * yalnızca aşağıdaki iki komuta izin veren bir kural yazılır; sonrası şifresizdir.
 */
const PMSET = '/usr/bin/pmset'
const SUDO = '/usr/bin/sudo'
const OSASCRIPT = '/usr/bin/osascript'
// sudo, adında nokta olan dosyaları okumaz: geçici dosya yarım kalsa da etkisizdir.
export const SUDOERS_FILE = '/etc/sudoers.d/agentdeck-sleep'
const SUDOERS_TEMP_FILE = '/etc/sudoers.d/.agentdeck-sleep.tmp'
const USERNAME_PATTERN = /^[A-Za-z_][A-Za-z0-9._-]{0,63}$/

export interface CommandResult {
  ok: boolean
  stdout: string
  stderr: string
}

export type CommandRunner = (file: string, args: string[]) => Promise<CommandResult>

export const runCommand: CommandRunner = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { encoding: 'utf8' }, (error, stdout, stderr) => {
      resolve({ ok: error === null, stdout, stderr: stderr || (error?.message ?? '') })
    })
  })

function pmsetArgs(disabled: boolean): string[] {
  return ['-a', 'disablesleep', disabled ? '1' : '0']
}

/** Ayar hiç değiştirilmemişse satır hiç basılmaz; bu da "uyku açık" demektir. */
export function parseSleepDisabled(pmsetOutput: string): boolean {
  return /^\s*SleepDisabled\s+1\s*$/m.test(pmsetOutput)
}

export function sudoersRule(username: string): string {
  if (!USERNAME_PATTERN.test(username)) {
    throw new Error('Kullanıcı adı sudoers kuralı için uygun değil.')
  }
  const commands = [false, true].map((value) => [PMSET, ...pmsetArgs(value)].join(' '))
  return `${username} ALL=(root) NOPASSWD: ${commands.join(', ')}`
}

/** Root olarak bir kez çalışır: kuralı doğrulayıp kurar ve istenen ayarı uygular. */
export function setupScript(username: string, disabled: boolean): string {
  return [
    'set -e',
    'umask 077',
    '/usr/bin/install -d -m 0755 -o root -g wheel /etc/sudoers.d',
    `trap '/bin/rm -f ${SUDOERS_TEMP_FILE}' EXIT`,
    `/usr/bin/printf '%s\\n' '${sudoersRule(username)}' > ${SUDOERS_TEMP_FILE}`,
    `/usr/sbin/chown root:wheel ${SUDOERS_TEMP_FILE}`,
    `/bin/chmod 0440 ${SUDOERS_TEMP_FILE}`,
    `/usr/sbin/visudo -cf ${SUDOERS_TEMP_FILE} >/dev/null`,
    `/bin/mv -f ${SUDOERS_TEMP_FILE} ${SUDOERS_FILE}`,
    [PMSET, ...pmsetArgs(disabled)].join(' ')
  ].join('\n')
}

function elevatedArgs(script: string): string[] {
  return [
    '-e',
    'on run argv',
    '-e',
    'do shell script (item 1 of argv) with prompt (item 2 of argv) with administrator privileges',
    '-e',
    'end run',
    script,
    'AgentDeck uyku ayarını değiştirebilmek için bir kez izin istiyor. Sonraki açıp kapamalarda şifre sorulmayacak.'
  ]
}

export async function readSleepState(
  run: CommandRunner = runCommand,
  platform: NodeJS.Platform = process.platform
): Promise<SleepState> {
  if (platform !== 'darwin') {
    return { supported: false, sleepDisabled: false }
  }
  const result = await run(PMSET, ['-g'])
  if (!result.ok) {
    throw new Error('Uyku ayarı okunamadı.')
  }
  return { supported: true, sleepDisabled: parseSleepDisabled(result.stdout) }
}

export async function setSleepDisabled(
  disabled: boolean,
  run: CommandRunner = runCommand,
  platform: NodeJS.Platform = process.platform,
  username: string = userInfo().username
): Promise<SetSleepDisabledResult> {
  if (platform !== 'darwin') {
    return { supported: false, sleepDisabled: false }
  }

  const direct = await run(SUDO, ['-n', PMSET, ...pmsetArgs(disabled)])
  if (!direct.ok) {
    const elevated = await run(OSASCRIPT, elevatedArgs(setupScript(username, disabled)))
    if (!elevated.ok) {
      // -128: kullanıcı şifre penceresini kapattı; metin sistem diline göre değişir.
      const error = elevated.stderr.includes('(-128)')
        ? 'İzin verilmedi, ayar değişmedi.'
        : 'Yönetici izni alınamadı, ayar değişmedi.'
      return { ...(await readSleepState(run, platform)), error }
    }
  }

  const state = await readSleepState(run, platform)
  return state.sleepDisabled === disabled ? state : { ...state, error: 'Uyku ayarı uygulanamadı.' }
}
