import { describe, expect, it } from 'vitest'
import { terminalQuietBand } from './terminalClearZone'

const RULE = '─'.repeat(40)
const band = (rows: string[], extra: Partial<Parameters<typeof terminalQuietBand>[0]> = {}) =>
  terminalQuietBand({ rows, cursorRow: 0, isShell: false, needsAttention: false, ...extra })

describe('köşedeki terminalin görünen satırları', () => {
  it('Claude’da logo, çizgi ve durum satırını dışarıda bırakır', () => {
    const rows = [' ▐▛███▛█   Claude Code', '', '✻ Working… (12s)', RULE, '❯ sepeti hızlandır', RULE,
      '  ⏵⏵ bypass permissions on']
    expect(band(rows)).toEqual({ start: 4, end: 5 })
  })
  it('eski mesajı değil en alttaki girişi, çok satırlıysa tamamını gösterir', () => {
    expect(band(['❯ eski mesaj', '⏺ cevap', RULE, '❯ birinci', '', '  üçüncü', RULE, 'durum']))
      .toEqual({ start: 3, end: 6 })
  })
  it('çizgisiz ve kutulu girişleri tanır', () => {
    expect(band(['• cevap', '› yazı', '  devamı', '', '  model · high'])).toEqual({ start: 1, end: 3 })
    expect(band(['╭────╮', '│ > yazı │', '╰────╯', 'durum'])).toEqual({ start: 1, end: 2 })
  })
  it('komut ve dosya önerilerini açık bırakır', () => {
    expect(band([RULE, '❯ /mo', RULE, '  /model', '  /mobile'])).toEqual({ start: 1, end: 5 })
    expect(band([RULE, '❯ şuna bak @src', RULE, '  src/main'])).toEqual({ start: 1, end: 4 })
    expect(band([RULE, '❯ a@b.com yaz', RULE, 'durum'])).toEqual({ start: 1, end: 2 })
  })
  it('girişin üstünde açılan önerileri boş satıra kadar gösterir', () => {
    expect(band(['⏺ cevap', '', '  ❯ /model', '    /mobile', RULE, '❯ /mo', RULE, 'durum']))
      .toEqual({ start: 2, end: 8 })
  })
  it('seçim menüsünde bütün seçenekleri gösterir', () => {
    expect(band([' Select model', '', ' ❯ 1. Default', '   2. Opus', '', ' Esc to exit']))
      .toEqual({ start: 0, end: 6 })
    expect(band(['Model', '› 1. gpt', '  2. mini'])).toEqual({ start: 0, end: 3 })
    expect(band([RULE, '❯ 1. madde yaz', RULE, 'durum'])).toEqual({ start: 1, end: 2 })
  })
  it('kabukta yalnızca imlecin satırını gösterir', () => {
    expect(band(['> paket@1.0 build', 'çıktı', 'alp %'], { isShell: true, cursorRow: 2 }))
      .toEqual({ start: 2, end: 3 })
    expect(band(['a', 'b'], { isShell: true, cursorRow: 90 })).toEqual({ start: 1, end: 2 })
    expect(band(['a', 'b'], { isShell: true, cursorRow: -9 })).toEqual({ start: 0, end: 1 })
  })
  it('soru beklerken hepsini, tanınmayan arayüzde son satırları açar', () => {
    expect(band(['a', '❯ 1. Yes', '2. No'], { needsAttention: true })).toEqual({ start: 0, end: 3 })
    expect(band(Array(20).fill('metin'), { cursorRow: 19 })).toEqual({ start: 15, end: 20 })
    expect(band([])).toEqual({ start: 0, end: 0 })
  })
})
