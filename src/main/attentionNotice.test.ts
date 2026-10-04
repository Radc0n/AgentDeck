import { describe, expect, it } from 'vitest'
import { buildAttentionNotice, dockBadgeText } from './attentionNotice'

describe('buildAttentionNotice', () => {
  it('sekme ve proje adını başlığa koyar', () => {
    expect(
      buildAttentionNotice({ profile: 'claude', label: 'Claude 2', projectName: 'AgentDeck' })
    ).toEqual({ title: 'Claude 2 · AgentDeck', body: 'Yanıt verdi, seni bekliyor.' })
  })

  it('sekme adı yoksa profil adına döner', () => {
    expect(buildAttentionNotice({ profile: 'grok' }).title).toBe('Grok')
  })

  it('proje adı yoksa yalnız ajan adını gösterir', () => {
    expect(buildAttentionNotice({ profile: 'codex', label: 'Codex 1' }).title).toBe('Codex 1')
  })

  it('bilinmeyen terminalde genel metin kullanır', () => {
    expect(buildAttentionNotice(undefined).title).toBe('AgentDeck')
  })
})

describe('dockBadgeText', () => {
  it('sayıyı yazar, sıfırda temizler', () => {
    expect(dockBadgeText(3)).toBe('3')
    expect(dockBadgeText(0)).toBe('')
  })
})
