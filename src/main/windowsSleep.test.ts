import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CommandRunner } from './sleepControl'
import { parsePowerIndexes, setWindowsSleepDisabled } from './windowsSleep'

describe('windowsSleep', () => {
  it('yerelleştirilmiş çıktıdan AC/DC değerlerini okur', () => {
    const output = 'Olası en küçük ayar: 0x00000000\nGeçerli AC: 0x00000001\nGeçerli DC: 0x00000708\n'
    expect(parsePowerIndexes(output)).toEqual([1, 1800])
    expect(parsePowerIndexes('yok')).toBeNull()
  })

  it('kapatınca önceki değerleri geri yükler', async () => {
    const values: Record<string, [number, number]> = { LIDACTION: [2, 1], STANDBYIDLE: [900, 300] }
    const run: CommandRunner = async (_file, args) => {
      const [verb, , , setting, value] = args
      if (verb === '/qh') {
        const [ac, dc] = values[setting]
        return { ok: true, stdout: `0x${ac.toString(16)} 0x${dc.toString(16)}`, stderr: '' }
      }
      if (verb === '/setacvalueindex') values[setting][0] = Number(value)
      if (verb === '/setdcvalueindex') values[setting][1] = Number(value)
      return { ok: true, stdout: '', stderr: '' }
    }
    const dir = mkdtempSync(join(tmpdir(), 'agentdeck-power-'))
    const backup = join(dir, 'backup.json')

    expect((await setWindowsSleepDisabled(true, run, backup)).sleepDisabled).toBe(true)
    expect((await setWindowsSleepDisabled(false, run, backup)).sleepDisabled).toBe(false)
    expect(values).toEqual({ LIDACTION: [2, 1], STANDBYIDLE: [900, 300] })
    rmSync(dir, { recursive: true })
  })
})
