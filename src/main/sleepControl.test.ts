import { describe, expect, it } from 'vitest'
import {
  parseSleepDisabled,
  readSleepState,
  setSleepDisabled,
  setupScript,
  sudoersRule,
  type CommandResult,
  type CommandRunner
} from './sleepControl'

const ok = (stdout = ''): CommandResult => ({ ok: true, stdout, stderr: '' })
const fail = (stderr = ''): CommandResult => ({ ok: false, stdout: '', stderr })

/** sudo kuralı kurulu mu ve şifre penceresi ne döndürür: ikisini taklit eden sahte Mac. */
function fakeMac(options: { ruleInstalled: boolean; dialog?: CommandResult }) {
  const mac = { sleepDisabled: false, ruleInstalled: options.ruleInstalled, calls: [] as string[] }
  const run: CommandRunner = async (file, args) => {
    mac.calls.push(file)
    if (file === '/usr/bin/pmset') {
      return ok(`System-wide power settings:\n SleepDisabled\t\t${mac.sleepDisabled ? 1 : 0}\n`)
    }
    if (file === '/usr/bin/sudo') {
      if (!mac.ruleInstalled) return fail('sudo: a password is required')
      mac.sleepDisabled = args.at(-1) === '1'
      return ok()
    }
    const dialog = options.dialog ?? ok()
    if (dialog.ok) {
      mac.ruleInstalled = true
      mac.sleepDisabled = args.some((arg) => arg.endsWith('disablesleep 1'))
    }
    return dialog
  }
  return { mac, run }
}

describe('parseSleepDisabled', () => {
  it('pmset çıktısından durumu okur', () => {
    expect(parseSleepDisabled(' SleepDisabled\t\t1\nCurrently in use:\n sleep 1')).toBe(true)
    expect(parseSleepDisabled(' SleepDisabled\t\t0\n')).toBe(false)
  })

  it('satır yoksa uyku açık sayılır', () => {
    expect(parseSleepDisabled('Currently in use:\n sleep                1\n')).toBe(false)
  })
})

describe('sudoersRule', () => {
  it('yalnızca iki tam komuta izin verir', () => {
    expect(sudoersRule('alp')).toBe(
      'alp ALL=(root) NOPASSWD: /usr/bin/pmset -a disablesleep 0, /usr/bin/pmset -a disablesleep 1'
    )
  })

  it('kurala veya kabuğa sızabilecek kullanıcı adını reddeder', () => {
    for (const name of ["a'b", 'a b', 'ALL,x', '%admin', 'a\nb', '']) {
      expect(() => sudoersRule(name)).toThrow()
    }
  })
})

describe('setupScript', () => {
  it('kuralı yerine koymadan önce visudo ile doğrular', () => {
    const script = setupScript('alp', true)
    expect(script.startsWith('set -e')).toBe(true)
    expect(script.indexOf('visudo -cf')).toBeLessThan(script.indexOf('/bin/mv'))
    expect(script.endsWith('/usr/bin/pmset -a disablesleep 1')).toBe(true)
  })
})

describe('setSleepDisabled', () => {
  it('şifre penceresi yalnızca ilk seferde açılır', async () => {
    const { mac, run } = fakeMac({ ruleInstalled: false })
    expect(await setSleepDisabled(true, run, 'darwin', 'alp')).toEqual({
      supported: true,
      sleepDisabled: true
    })
    expect(await setSleepDisabled(false, run, 'darwin', 'alp')).toEqual({
      supported: true,
      sleepDisabled: false
    })
    expect(mac.calls.filter((file) => file === '/usr/bin/osascript')).toHaveLength(1)
  })

  it('kullanıcı vazgeçerse gerçek durumu ve açıklamayı döner', async () => {
    const { run } = fakeMac({
      ruleInstalled: false,
      dialog: fail('execution error: Kullanıcı iptal etti. (-128)')
    })
    expect(await setSleepDisabled(true, run, 'darwin', 'alp')).toEqual({
      supported: true,
      sleepDisabled: false,
      error: 'İzin verilmedi, ayar değişmedi.'
    })
  })

  it('komut başarılı görünse de ayar değişmediyse hata bildirir', async () => {
    const run: CommandRunner = async () => ok(' SleepDisabled 0\n')
    expect((await setSleepDisabled(true, run, 'darwin', 'alp')).error).toBeTruthy()
  })

  it('macOS dışında hiçbir komut çalıştırmaz', async () => {
    const { mac, run } = fakeMac({ ruleInstalled: true })
    expect((await setSleepDisabled(true, run, 'win32', 'alp')).supported).toBe(false)
    expect((await readSleepState(run, 'win32')).supported).toBe(false)
    expect(mac.calls).toEqual([])
  })
})
