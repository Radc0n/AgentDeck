export type AttentionState = 'idle' | 'busy' | 'needsAttention'

export type AttentionEvent =
  | 'output'
  | 'activity'
  | 'bell'
  | 'focus'
  | 'userInput'
  | 'turnStart'
  | 'turnEnd'

export interface AttentionContext {
  state: AttentionState
  /** Sessizlik saati (ajan çıktısı veya soğumadaki TUI gürültüsü). */
  lastOutputAt: number | null
  /** Son kullanıcı girdisi zamanı. */
  lastUserInputAt: number | null
  /** Son ajan çıktısı zamanı (userInput ile karıştırılmaz). */
  lastAgentOutputAt: number | null
  /** Kullanıcı terminale yazdıktan sonra gelen çıktı "aktif oturum" sayılır. */
  hasUserEngaged: boolean
  /** Bu oturumda yanıt bildirimi gösterildi mi (focus ile sıfırlanır). */
  responseNotified: boolean
  /** Kullanıcı bu terminale en az bir kez yazdı (okundu sayılınca sıfırlanmaz). */
  everEngaged: boolean
  /** Başlık spinner'ı dönüyor ve bu tur henüz bildirilmedi. */
  turnActive: boolean
  /** Son odak zamanı; sekme dönüşündeki TUI yeniden çizimini yoksaymak için. */
  lastFocusAt: number | null
}

export interface AttentionConfig {
  /** Ajan çıktısı bu süre sustuktan sonra busy göstergesi iner. Tur bitişi değildir. */
  busyTimeoutMs: number
  /** Odak sonrası TUI gürültüsünün yeni tur sayılmayacağı süre. */
  focusCooldownMs: number
}

export interface AttentionTimeoutOptions {
  /** Kullanıcı bu terminale bakıyorsa sezgisel rozet üretilmesin. */
  suppressNotify?: boolean
}

export const DEFAULT_ATTENTION_CONFIG: AttentionConfig = {
  busyTimeoutMs: 3_000,
  focusCooldownMs: 2_500
}

export function createAttentionContext(): AttentionContext {
  return {
    state: 'idle',
    lastOutputAt: null,
    lastUserInputAt: null,
    lastAgentOutputAt: null,
    hasUserEngaged: false,
    responseNotified: false,
    everEngaged: false,
    turnActive: false,
    lastFocusAt: null
  }
}

function resolveConfig(config: Partial<AttentionConfig> = {}): AttentionConfig {
  return {
    ...DEFAULT_ATTENTION_CONFIG,
    ...config
  }
}

function agentRespondedAfterUserInput(ctx: AttentionContext): boolean {
  return (
    ctx.lastUserInputAt !== null &&
    ctx.lastAgentOutputAt !== null &&
    ctx.lastAgentOutputAt >= ctx.lastUserInputAt
  )
}

/**
 * Antigravity gibi sürekli çizilen TUI'lerde idle footer, ajan yanıtladıktan
 * sonra tur bitişidir. Kullanıcı henüz yazıyorken veya ajan suskunken ding yok.
 */
export function shouldNotifyIdleChrome(ctx: AttentionContext): boolean {
  return (
    ctx.state === 'busy' &&
    !ctx.responseNotified &&
    ctx.hasUserEngaged &&
    agentRespondedAfterUserInput(ctx)
  )
}

/**
 * Başlık spinner'ı bitti (Claude / Codex / Grok). Busy→idle poll'u uzun
 * düşünmede önce davranmış olabilir; spinner'ın kendisi ajanın çalıştığının
 * kanıtı olduğundan busy şartı yok.
 */
export function shouldNotifyTitleComplete(ctx: AttentionContext): boolean {
  return (
    ctx.state !== 'needsAttention' &&
    !ctx.responseNotified &&
    ctx.hasUserEngaged &&
    (ctx.turnActive || agentRespondedAfterUserInput(ctx))
  )
}

function inFocusCooldown(
  ctx: AttentionContext,
  now: number,
  config: AttentionConfig
): boolean {
  return ctx.lastFocusAt !== null && now - ctx.lastFocusAt < config.focusCooldownMs
}

export function dismissAttention(ctx: AttentionContext): AttentionContext {
  if (ctx.state === 'needsAttention') {
    // Ajan o sırada yeni bir tura başlamışsa o turun bitişi yine bildirilsin.
    return {
      ...createAttentionContext(),
      everEngaged: ctx.everEngaged,
      hasUserEngaged: ctx.turnActive,
      turnActive: ctx.turnActive
    }
  }
  return ctx
}

export function applyAttentionEvent(
  ctx: AttentionContext,
  event: AttentionEvent,
  now: number,
  config: Partial<AttentionConfig> = {}
): AttentionContext {
  const resolved = resolveConfig(config)

  switch (event) {
    case 'output':
      if (ctx.state === 'needsAttention') {
        return ctx
      }
      if (!ctx.hasUserEngaged && ctx.state === 'idle') {
        return ctx
      }
      if (inFocusCooldown(ctx, now, resolved)) {
        const typedAfterFocus =
          ctx.lastUserInputAt !== null &&
          ctx.lastFocusAt !== null &&
          ctx.lastUserInputAt >= ctx.lastFocusAt
        if (!typedAfterFocus) {
          if (ctx.state === 'busy') {
            return {
              ...ctx,
              lastOutputAt: now
            }
          }
          return ctx
        }
      }
      return {
        ...ctx,
        state: 'busy',
        lastOutputAt: now,
        lastAgentOutputAt: now
      }

    case 'activity':
      // Başlık / progress: ajan hâlâ canlı. Yeni tur sayılmaz, sessizlik saati yenilenir.
      if (ctx.state !== 'busy') {
        return ctx
      }
      return {
        ...ctx,
        lastOutputAt: now
      }

    case 'userInput':
      return {
        ...ctx,
        state: 'busy',
        lastUserInputAt: now,
        hasUserEngaged: true,
        everEngaged: true,
        responseNotified: false
      }

    case 'turnStart':
      // Ajan yazı beklemeden de devam eder (arka plan işi bitti vb.); bu yeni bir turdur.
      // Hiç yazılmamış oturumun açılış spinner'ı sayılmaz.
      if (!ctx.everEngaged) {
        return ctx
      }
      if (ctx.state === 'needsAttention') {
        return { ...ctx, turnActive: true }
      }
      return { ...ctx, hasUserEngaged: true, responseNotified: false, turnActive: true }

    case 'turnEnd':
      return ctx.turnActive ? { ...ctx, turnActive: false } : ctx

    case 'bell':
      return applyCliNotify(ctx).context

    case 'focus': {
      const dismissed = dismissAttention(ctx)
      return {
        ...dismissed,
        lastFocusAt: now
      }
    }

    default: {
      const exhaustive: never = event
      throw new Error(`Bilinmeyen dikkat olayı: ${exhaustive}`)
    }
  }
}

/**
 * Busy oturumda ajan çıktısı sustuğunda idle'a in.
 * Sessizlik tur bitişi değildir — düşünme ve araç çağrıları token üretmez.
 * Bildirim yalnız BEL / onay kartı / idle chrome ile gelir; bu yol
 * responseNotified kilidi koymaz ki gerçek bitiş kaçmasın.
 */
export function evaluateAttentionTimeout(
  ctx: AttentionContext,
  now: number,
  config: Partial<AttentionConfig> = {}
): AttentionContext {
  const resolved = resolveConfig(config)

  if (ctx.state !== 'busy') {
    return ctx
  }

  const silenceAnchor = ctx.lastOutputAt ?? ctx.lastUserInputAt
  if (silenceAnchor === null) {
    return ctx
  }

  if (now - silenceAnchor < resolved.busyTimeoutMs) {
    return ctx
  }

  return {
    ...ctx,
    state: 'idle'
  }
}

/**
 * CLI BEL / OSC notify (Grok 777, OSC 9/99).
 * Kullanıcı sormadan veya bu tur zaten çaldıysa sessiz.
 * Bakıyorsa rozet yok, yine de terminal bell çalar.
 */
export function applyCliNotify(
  ctx: AttentionContext,
  options: AttentionTimeoutOptions = {}
): { context: AttentionContext; ring: boolean } {
  if (!ctx.hasUserEngaged || ctx.responseNotified) {
    return { context: ctx, ring: false }
  }

  if (options.suppressNotify) {
    return {
      context: {
        ...ctx,
        state: 'idle',
        responseNotified: true,
        turnActive: false
      },
      ring: true
    }
  }

  return {
    context: {
      ...ctx,
      state: 'needsAttention',
      responseNotified: true,
      turnActive: false
    },
    ring: true
  }
}
