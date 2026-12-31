import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { SetSleepDisabledResult, SleepState } from '../shared/ipc'
import type { CommandRunner } from './sleepControl'

/**
 * Windows karşılığı: etkin güç planında kapak eylemi "hiçbir şey yapma", boşta
 * uyku "asla". Kendi planını değiştirmek yönetici izni istemez. Önceki değerler
 * dosyada tutulur ve ayar kapatılınca geri yazılır.
 */
const SETTINGS = [
  ['SUB_BUTTONS', 'LIDACTION'],
  ['SUB_SLEEP', 'STANDBYIDLE']
] as const

/** [AC, DC] çiftleri, SETTINGS sırasıyla */
type PowerValues = [number, number][]

/** Windows varsayılanları; kayıt yoksa kapatırken bunlara dönülür: uyku, 30 dk. */
const FALLBACK: PowerValues = [
  [1, 1],
  [1800, 1800]
]

/** Çıktı sistem diline çevrilir; değişmeyen kısım sondaki iki onaltılık değerdir (AC, DC). */
export function parsePowerIndexes(output: string): [number, number] | null {
  const values = output.match(/0x[0-9a-f]+/gi)
  return values && values.length >= 2
    ? [Number(values[values.length - 2]), Number(values[values.length - 1])]
    : null
}

async function readValues(run: CommandRunner): Promise<PowerValues> {
  const values: PowerValues = []
  for (const [group, setting] of SETTINGS) {
    const result = await run('powercfg.exe', ['/qh', 'SCHEME_CURRENT', group, setting])
    const indexes = result.ok ? parsePowerIndexes(result.stdout) : null
    if (!indexes) {
      throw new Error('Güç ayarı okunamadı.')
    }
    values.push(indexes)
  }
  return values
}

async function writeValues(run: CommandRunner, values: PowerValues): Promise<boolean> {
  const commands: string[][] = SETTINGS.flatMap(([group, setting], index) => [
    ['/setacvalueindex', 'SCHEME_CURRENT', group, setting, String(values[index][0])],
    ['/setdcvalueindex', 'SCHEME_CURRENT', group, setting, String(values[index][1])]
  ])
  commands.push(['/setactive', 'SCHEME_CURRENT'])
  let ok = true
  for (const args of commands) {
    ok = (await run('powercfg.exe', args)).ok && ok
  }
  return ok
}

const isDisabled = (values: PowerValues): boolean =>
  values.every(([ac, dc]) => ac === 0 && dc === 0)

export async function readWindowsSleepState(run: CommandRunner): Promise<SleepState> {
  return { supported: true, sleepDisabled: isDisabled(await readValues(run)) }
}

export async function setWindowsSleepDisabled(
  disabled: boolean,
  run: CommandRunner,
  backupFile: string
): Promise<SetSleepDisabledResult> {
  const current = await readValues(run)
  let wanted: PowerValues = SETTINGS.map(() => [0, 0])
  if (disabled) {
    if (!isDisabled(current)) {
      writeFileSync(backupFile, JSON.stringify(current))
    }
  } else {
    try {
      wanted = JSON.parse(readFileSync(backupFile, 'utf8')) as PowerValues
    } catch {
      wanted = FALLBACK
    }
  }

  const applied = await writeValues(run, wanted)
  const state = await readWindowsSleepState(run)
  if (!applied || state.sleepDisabled !== disabled) {
    return { ...state, error: 'Uyku ayarı uygulanamadı.' }
  }
  if (!disabled) {
    rmSync(backupFile, { force: true })
  }
  return state
}
