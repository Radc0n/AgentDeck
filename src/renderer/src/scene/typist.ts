import type { SceneInput } from './types'

interface TypistText {
  /** Yalnızca kurgusal, önceden hazırlanmış metin. */
  text: string
  /** Düzenleme sahnesinde değişmeden kalan satır. */
  initial?: string
  /** initial içindeki ekleme noktası; Unicode karakter sayısı. */
  caret?: number
}

export interface Typist {
  readonly text: string
  /** Unicode karakter sayısı; Array.from(text) ile kullanılabilir. */
  readonly caret: number
  readonly index: number
  readonly complete: boolean
  readonly canAdvance: boolean
  /** char ve space sıradaki kurgu karakterini açar; enter etkisizdir. */
  input(kind: SceneInput): void
  /** Yalnızca tamamlanan metinden sonrakine geçer; sonda false döner. */
  advance(): boolean
}

/** İlerleme otomatik değildir; sahne isterse enter ile advance çağırır. */
export function createTypist(texts: readonly (string | TypistText)[]): Typist {
  let index = 0
  let script: string[] = []
  let prefix: string[] = []
  let suffix: string[] = []
  let count = 0

  const load = (): void => {
    const entry = texts[index]
    const item = typeof entry === 'string' ? { text: entry } : entry
    const initial = Array.from(item?.initial ?? '')
    const caret = Math.max(0, Math.min(initial.length, Math.floor(item?.caret ?? initial.length)))
    prefix = initial.slice(0, caret)
    suffix = initial.slice(caret)
    script = Array.from((item?.text ?? '').replace(/\r\n?/g, '\n'))
    count = 0
    // İlk satırın girintisi de ücretsizdir.
    while (script[count] === ' ' || script[count] === '\t') {
      count += 1
    }
  }
  load()

  return {
    get text() {
      return [...prefix, ...script.slice(0, count), ...suffix].join('')
    },
    get caret() {
      return prefix.length + count
    },
    get index() {
      return index
    },
    get complete() {
      return count === script.length
    },
    get canAdvance() {
      return count === script.length && index + 1 < texts.length
    },
    input(kind) {
      if (kind === 'backspace') {
        count = Math.max(0, count - 1)
      } else if ((kind === 'char' || kind === 'space') && count < script.length) {
        const next = script[count++]
        // Satır sonu tek adım; sonraki girinti aynı anda görünür.
        if (next === '\n') {
          while (script[count] === ' ' || script[count] === '\t') {
            count += 1
          }
        }
      }
    },
    advance() {
      if (count !== script.length || index + 1 >= texts.length) {
        return false
      }
      index += 1
      load()
      return true
    }
  }
}
