import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const NOTIFY_WAV_NAMES = [
  'Windows Notify System Generic.wav',
  'Windows Notify.wav',
  'Windows Background.wav',
  'notify.wav'
] as const

export function resolveWindowsNotifyWav(
  windir: string = process.env.WINDIR ?? 'C:\\Windows',
  exists: (path: string) => boolean = existsSync
): string | null {
  const mediaDir = join(windir, 'Media')
  for (const name of NOTIFY_WAV_NAMES) {
    const candidate = join(mediaDir, name)
    if (exists(candidate)) {
      return candidate
    }
  }
  return null
}

export function resolveWindowsPowerShell(
  windir: string = process.env.WINDIR ?? 'C:\\Windows'
): string {
  return join(windir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

export function windowsAttentionSoundCommand(wavPath: string | null): string {
  if (wavPath) {
    const escaped = wavPath.replaceAll("'", "''")
    return `(New-Object System.Media.SoundPlayer '${escaped}').PlaySync()`
  }
  return '[System.Media.SystemSounds]::Asterisk.Play(); Start-Sleep -Milliseconds 800'
}

export function windowsAttentionSoundSpawn(
  windir: string = process.env.WINDIR ?? 'C:\\Windows',
  exists: (path: string) => boolean = existsSync
): { file: string; args: string[] } {
  return {
    file: resolveWindowsPowerShell(windir),
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-NoLogo',
      '-WindowStyle',
      'Hidden',
      '-Command',
      windowsAttentionSoundCommand(resolveWindowsNotifyWav(windir, exists))
    ]
  }
}

const MAC_NOTIFY_SOUNDS = [
  '/System/Library/Sounds/Hero.aiff',
  '/System/Library/Sounds/Glass.aiff',
  '/System/Library/Sounds/Ping.aiff',
  '/System/Library/Sounds/Tink.aiff'
] as const

/** afplay -v: 1 normal; Hero 3'te arka plan sesinin içinden de duyuluyor, 4 cızırdıyor. */
export const MAC_NOTIFY_VOLUME = 3

export function resolveMacNotifySound(
  exists: (path: string) => boolean = existsSync
): string | null {
  for (const candidate of MAC_NOTIFY_SOUNDS) {
    if (exists(candidate)) {
      return candidate
    }
  }
  return null
}

export function macAttentionSoundSpawn(
  exists: (path: string) => boolean = existsSync
): { file: string; args: string[] } {
  const sound = resolveMacNotifySound(exists)
  if (sound) {
    return { file: '/usr/bin/afplay', args: ['-v', String(MAC_NOTIFY_VOLUME), sound] }
  }
  return { file: '/usr/bin/osascript', args: ['-e', 'beep'] }
}

export function unixAttentionSoundHookCommand(
  exists: (path: string) => boolean = existsSync
): string {
  const sound = resolveMacNotifySound(exists) ?? '/System/Library/Sounds/Hero.aiff'
  return `if [ "$AGENTDECK" = "1" ]; then exit 0; fi; /usr/bin/afplay -v ${MAC_NOTIFY_VOLUME} ${sound}`
}

function attentionSoundSpawn(
  platform: NodeJS.Platform = process.platform
): { file: string; args: string[] } | null {
  if (platform === 'win32') {
    return windowsAttentionSoundSpawn()
  }
  if (platform === 'darwin') {
    return macAttentionSoundSpawn()
  }
  return null
}

/**
 * Ajan needsAttention olunca sistem sesini main process'ten çalar.
 *
 * Renderer Web Audio (AudioContext) paketli Electron'da askıda kalabiliyor;
 * odak dışındayken de ses toast'a bırakılıyordu — Windows'ta Start Menu
 * kısayolu olmayan win-unpacked toast'ı sessiz/yok, macOS'ta da
 * paketli uygulamada autoplay güvenilir değil.
 */
export function playAttentionSound(trace: (line: string) => void = () => {}): void {
  const spec = attentionSoundSpawn()
  if (!spec) {
    return
  }

  const child = spawn(spec.file, spec.args, {
    windowsHide: true,
    stdio: 'ignore'
  })
  child.on('error', (error) => {
    // powershell/afplay yoksa veya spawn başarısızsa uygulamayı düşürme.
    trace(`sound error: ${error.message}`)
  })
  child.on('exit', (code) => {
    trace(`sound exit: ${spec.file} code=${code}`)
  })
  child.unref()
}
