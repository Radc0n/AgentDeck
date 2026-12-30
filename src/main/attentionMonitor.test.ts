import { describe, expect, it } from 'vitest'
import {
  applyAttentionEvent,
  applyCliNotify,
  createAttentionContext,
  evaluateAttentionTimeout,
  shouldNotifyIdleChrome,
  shouldNotifyTitleComplete
} from './attentionMonitor'

describe('attentionMonitor', () => {
  it('kullanıcı etkileşimi olmadan bell yok sayılır', () => {
    const ctx = createAttentionContext()

    const next = applyAttentionEvent(ctx, 'bell', 1_000)

    expect(next).toEqual(ctx)
    expect(next.state).toBe('idle')
  })

  it('kullanıcı yazdıktan sonra bell needsAttention durumuna geçirir', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)

    const next = applyAttentionEvent(ctx, 'bell', 1_000)

    expect(next.state).toBe('needsAttention')
    expect(next.responseNotified).toBe(true)
  })

  it('bu tur zaten bildirildiyse bell tekrar yakmaz', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'bell', 1_000)
    expect(ctx.responseNotified).toBe(true)

    const next = applyAttentionEvent(ctx, 'bell', 13_000)

    expect(next.state).toBe('needsAttention')
    expect(next.responseNotified).toBe(true)
  })

  it('kullanıcı etkileşimi olmadan gelen çıktı idle kalır', () => {
    const ctx = createAttentionContext()

    const next = applyAttentionEvent(ctx, 'output', 1_000)

    expect(next.state).toBe('idle')
    expect(next.hasUserEngaged).toBe(false)
  })

  it('kullanıcı yazdıktan sonra ajan yanıt verirse zaman aşımı idle döner, bildirim yok', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)

    const next = evaluateAttentionTimeout(ctx, 12_000, { busyTimeoutMs: 10_000 })

    expect(next.state).toBe('idle')
    expect(next.responseNotified).toBe(false)
    expect(next.hasUserEngaged).toBe(true)
  })

  it('kullanıcı yazdı ama ajan yanıt vermediyse zaman aşımı idle döner', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)

    const next = evaluateAttentionTimeout(ctx, 12_000, { busyTimeoutMs: 10_000 })

    expect(next.state).toBe('idle')
    expect(next.hasUserEngaged).toBe(true)
    expect(next.lastUserInputAt).toBe(500)
  })

  it('ajan geç yanıt verirse ilk token ve sonraki bell hâlâ sayılır', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = evaluateAttentionTimeout(ctx, 12_000, { busyTimeoutMs: 10_000 })
    expect(ctx.state).toBe('idle')
    expect(ctx.hasUserEngaged).toBe(true)

    ctx = applyAttentionEvent(ctx, 'output', 13_000)
    expect(ctx.state).toBe('busy')
    expect(ctx.lastAgentOutputAt).toBe(13_000)

    const notified = applyAttentionEvent(ctx, 'bell', 13_100)
    expect(notified.state).toBe('needsAttention')
  })

  it('needsAttention iken gelen çıktı rozeti söndürmez', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)
    ctx = applyAttentionEvent(ctx, 'bell', 1_100)
    expect(ctx.state).toBe('needsAttention')

    const next = applyAttentionEvent(ctx, 'output', 13_000)

    expect(next.state).toBe('needsAttention')
  })

  it('odaklı terminalde sezgisel zaman aşımı rozet yakmaz ve bel kilidi koymaz', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)

    const next = evaluateAttentionTimeout(ctx, 12_000, { busyTimeoutMs: 10_000 })

    expect(next.state).toBe('idle')
    expect(next.responseNotified).toBe(false)
    expect(next.hasUserEngaged).toBe(true)
  })

  it('zaman aşımı dolmadan busy kalır', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)

    const next = evaluateAttentionTimeout(ctx, 5_000, { busyTimeoutMs: 10_000 })

    expect(next.state).toBe('busy')
  })

  it('odaklı CLI notify rozet yakmaz ama bell çalar', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)

    const { context, ring } = applyCliNotify(ctx, { suppressNotify: true })

    expect(ring).toBe(true)
    expect(context.state).toBe('idle')
    expect(context.responseNotified).toBe(true)
  })

  it('oturum açılış notify bell çalmaz', () => {
    const { context, ring } = applyCliNotify(createAttentionContext())

    expect(ring).toBe(false)
    expect(context.state).toBe('idle')
  })

  it('focus needsAttention durumunu temizler ve soğuma zamanını yazar', () => {
    let needsAttention = createAttentionContext()
    needsAttention = applyAttentionEvent(needsAttention, 'userInput', 400)
    needsAttention = applyAttentionEvent(needsAttention, 'bell', 1_000)

    const next = applyAttentionEvent(needsAttention, 'focus', 2_000)

    expect(next).toEqual({
      ...createAttentionContext(),
      everEngaged: true,
      lastFocusAt: 2_000
    })
  })

  it('focus devam eden busy oturumunu korur', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)

    const next = applyAttentionEvent(ctx, 'focus', 1_500)

    expect(next.state).toBe('busy')
    expect(next.hasUserEngaged).toBe(true)
    expect(next.lastUserInputAt).toBe(500)
    expect(next.lastFocusAt).toBe(1_500)
  })

  it('focus sonrası zaman aşımı değerlendirmesi idle kalır', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 400)
    ctx = applyAttentionEvent(ctx, 'bell', 1_000)
    ctx = applyAttentionEvent(ctx, 'focus', 2_000)

    const next = evaluateAttentionTimeout(ctx, 99_000, { busyTimeoutMs: 1_000 })

    expect(next.state).toBe('idle')
  })

  it('odak soğumasında focus sonrası yazılan gerçek yanıt sayılır', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'focus', 1_000)
    ctx = applyAttentionEvent(ctx, 'userInput', 1_100)
    ctx = applyAttentionEvent(ctx, 'output', 1_400, { focusCooldownMs: 2_500 })

    expect(ctx.state).toBe('busy')
    expect(ctx.lastAgentOutputAt).toBe(1_400)
    expect(ctx.lastUserInputAt).toBe(1_100)
  })

  it('odak soğuması sırasındaki çıktı sahte ajan yanıtı sayılmaz', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 800)
    ctx = applyAttentionEvent(ctx, 'focus', 1_000)

    const duringCooldown = applyAttentionEvent(ctx, 'output', 1_200, {
      focusCooldownMs: 2_500
    })

    expect(duringCooldown.state).toBe('busy')
    expect(duringCooldown.lastAgentOutputAt).toBe(800)
    expect(duringCooldown.lastOutputAt).toBe(1_200)
  })

  it('varsayılan 3 sn sessizlikten sonra idle olur, bildirim üretmez', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)

    expect(evaluateAttentionTimeout(ctx, 3_500).state).toBe('busy')
    const idle = evaluateAttentionTimeout(ctx, 4_000)
    expect(idle.state).toBe('idle')
    expect(idle.responseNotified).toBe(false)
  })

  it('activity sessizlik saatini yeniler ama ajan yanıtı sayılmaz', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)
    ctx = applyAttentionEvent(ctx, 'activity', 3_500)

    expect(ctx.state).toBe('busy')
    expect(ctx.lastOutputAt).toBe(3_500)
    expect(ctx.lastAgentOutputAt).toBe(1_000)
    expect(evaluateAttentionTimeout(ctx, 5_500).state).toBe('busy')
    const idle = evaluateAttentionTimeout(ctx, 6_500)
    expect(idle.state).toBe('idle')
    expect(idle.responseNotified).toBe(false)
  })

  it('düşünme/araç sessizliği sahte bildirim üretmez; sonraki bell hâlâ çalar', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 500)
    ctx = applyAttentionEvent(ctx, 'output', 1_000)
    ctx = evaluateAttentionTimeout(ctx, 4_500)

    expect(ctx.state).toBe('idle')
    expect(ctx.responseNotified).toBe(false)

    ctx = applyAttentionEvent(ctx, 'output', 20_000)
    expect(ctx.state).toBe('busy')

    ctx = evaluateAttentionTimeout(ctx, 24_000)
    expect(ctx.state).toBe('idle')
    expect(ctx.responseNotified).toBe(false)

    const notified = applyAttentionEvent(ctx, 'bell', 40_000)
    expect(notified.state).toBe('needsAttention')
    expect(notified.responseNotified).toBe(true)
  })

  it('idle iken activity yok sayılır', () => {
    const ctx = createAttentionContext()
    const next = applyAttentionEvent(ctx, 'activity', 1_000)
    expect(next).toEqual(ctx)
  })

  it('idle chrome yalnızca ajan yanıtladıktan sonra bildirim üretir', () => {
    let composing = createAttentionContext()
    composing = applyAttentionEvent(composing, 'userInput', 500)
    expect(shouldNotifyIdleChrome(composing)).toBe(false)

    composing = applyAttentionEvent(composing, 'activity', 800)
    expect(shouldNotifyIdleChrome(composing)).toBe(false)

    let answered = applyAttentionEvent(composing, 'output', 1_200)
    expect(shouldNotifyIdleChrome(answered)).toBe(true)

    answered = applyAttentionEvent(answered, 'bell', 1_300)
    expect(shouldNotifyIdleChrome(answered)).toBe(false)
  })

  it('sekmeden dönünce odak soğuması hayalet rozet üretmez', () => {
    let ctx = createAttentionContext()
    ctx = applyAttentionEvent(ctx, 'userInput', 100)
    ctx = applyAttentionEvent(ctx, 'output', 200)
    ctx = applyAttentionEvent(ctx, 'focus', 10_000)
    ctx = applyAttentionEvent(ctx, 'output', 10_100, { focusCooldownMs: 2_500 })

    const next = evaluateAttentionTimeout(ctx, 21_000, { busyTimeoutMs: 10_000 })

    expect(next.state).toBe('idle')
  })

  it('başlık spinner bitişi yalnız kullanıcı sorup ajan yanıtlayınca bildirir', () => {
    const fresh = createAttentionContext()
    expect(shouldNotifyTitleComplete(fresh)).toBe(false)

    let ctx = applyAttentionEvent(fresh, 'userInput', 100)
    expect(shouldNotifyTitleComplete(ctx)).toBe(false)

    ctx = applyAttentionEvent(ctx, 'output', 200)
    expect(shouldNotifyTitleComplete(ctx)).toBe(true)

    // Uzun düşünmede poll busy → idle indirmiş olabilir; yine bildirilir.
    const idled = evaluateAttentionTimeout(ctx, 10_000)
    expect(idled.state).toBe('idle')
    expect(shouldNotifyTitleComplete(idled)).toBe(true)

    const rung = applyCliNotify(idled).context
    expect(shouldNotifyTitleComplete(rung)).toBe(false)
  })
})

