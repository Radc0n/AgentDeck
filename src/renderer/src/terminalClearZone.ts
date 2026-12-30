/** Ajanların giriş satırı: Claude `❯`, Codex `›`, kutulu arayüzler `│ >`. */
const PROMPT_PATTERN = /^[\s│┃║]*[❯›>](?:\s|$)/
const RULE_PATTERN = /^\s*[─━═╰└┗▔▁]{3,}/
/** Çizgisiz `❯` ya da numaralı satır giriş değil, bir seçim menüsünün seçili satırıdır. */
const MENU_ROW_PATTERN = /^[\s│┃║]*(?:❯|[›>]\s*\d+[.)]\s)/
/** Komut ve dosya önerileri girişin üstünde ya da altında açılır; seçebilmek için görünmeleri gerekir. */
const SUGGESTION_PATTERN = /^[\s│┃║]*[❯›>]\s*(?:\/|(?:.*\s)?@\S*[\s│┃║]*$)/
const FALLBACK_ROWS = 5

/** Görünür kalan satırlar; `end` dahil değildir. */
export interface TerminalBand {
  start: number
  end: number
}

interface BandInput {
  rows: readonly string[]
  cursorRow: number
  isShell: boolean
  needsAttention: boolean
}

/**
 * Köşedeki terminalde yalnızca yazılan satır görünür; logo, çizgi, durum satırı ve
 * çalışma animasyonu dışarıda kalır. Ajan cevap bekliyorsa bütün terminal açılır.
 */
export function terminalQuietBand({
  rows,
  cursorRow,
  isShell,
  needsAttention
}: BandInput): TerminalBand {
  const count = rows.length
  if (needsAttention || count === 0) {
    return { start: 0, end: count }
  }
  const cursor = Math.min(count - 1, Math.max(0, cursorRow))
  if (isShell) {
    return { start: cursor, end: cursor + 1 }
  }
  const prompt = rows.findLastIndex((row) => PROMPT_PATTERN.test(row))
  if (prompt < 0) {
    // Tanınmayan arayüzde kullanıcı kör kalmasın
    const start = Math.max(0, count - FALLBACK_ROWS)
    return { start: Math.min(start, cursor), end: count }
  }
  const ruleAbove = prompt > 0 && RULE_PATTERN.test(rows[prompt - 1])
  if (prompt > 0 && !ruleAbove && MENU_ROW_PATTERN.test(rows[prompt])) {
    return { start: 0, end: count }
  }
  if (SUGGESTION_PATTERN.test(rows[prompt])) {
    let start = prompt
    while (ruleAbove && start > 0 && (start === prompt || rows[start - 1].trim() !== '')) {
      start -= 1
    }
    // Çizginin üstünde öneri yoksa çizgiyi de gösterme
    return { start: start === prompt - 1 ? prompt : start, end: count }
  }
  const after = rows.slice(prompt + 1)
  const rule = after.findIndex((row) => RULE_PATTERN.test(row))
  const blank = after.findIndex((row) => row.trim() === '')
  const length = rule >= 0 ? rule : blank >= 0 ? blank : after.length
  return { start: prompt, end: prompt + 1 + length }
}
