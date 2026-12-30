import { tokenize, type Token } from '../highlight'
import type { Typist } from '../typist'
import type { CodeFileSpec, CodeHunkSpec } from './codeData'

export type LineKind = 'context' | 'removed' | 'added'

export interface RenderedLine {
  kind: LineKind
  number: number | null
  text: string
  tokens: readonly Token[]
}

export interface PaneView {
  name: string
  path: string
  lines: readonly RenderedLine[]
  addedCount: number
  removedCount: number
  caretLine: number | null
  caretCol: number
  scrollLine: number
  targetLine: number
}

export interface HunkRuntime {
  spec: CodeHunkSpec
  typist: Typist
  state: 'pending' | 'active' | 'done'
  typedKeys: number
}

export function emptyPane(): PaneView {
  return {
    name: '',
    path: '',
    lines: [],
    addedCount: 0,
    removedCount: 0,
    caretLine: null,
    caretCol: 0,
    scrollLine: 0,
    targetLine: 0
  }
}

const LANGUAGE_WORDS: Record<string, string> = {
  py: 'def|class|from|import|async|await|return|for|in|if|elif|else|raise|try|except|finally|with|as|pass|None|True|False|and|or|not|is|lambda',
  go: 'package|import|func|type|struct|interface|map|chan|var|const|if|else|for|range|return|defer|go|select|case|switch|default|nil|true|false|bool|int|string|error',
  rs: 'use|pub|fn|struct|enum|impl|trait|let|mut|const|if|else|match|for|in|loop|while|return|async|await|move|self|Self|true|false|where|mod|ref|type'
}

/** Dosya uzantısına göre anahtar sözcük ve yorumları ayırır. */
export function tokenizeCode(line: string, path: string): readonly Token[] {
  const extension = path.split('.').at(-1) ?? ''
  const words = LANGUAGE_WORDS[extension]
  if (!words) return tokenize(line)
  const pattern = new RegExp(
    '("(?:[^"\\\\]|\\\\.)*"|\x27(?:[^\x27\\\\]|\\\\.)*\x27)|(' +
    (extension === 'py' ? '#.*$' : '//.*$') +
    ')|\\b(' + words + ')\\b|\\b(\\d[\\d_]*)\\b|([A-Za-z_]\\w*)(?=\\()', 'g'
  )
  const tokens: Token[] = []
  let last = 0
  for (const match of line.matchAll(pattern)) {
    if (match.index > last) tokens.push({ kind: 'plain', text: line.slice(last, match.index) })
    tokens.push({ kind: match[1] ? 'string' : match[2] ? 'comment' : match[3] ? 'keyword' : match[4] ? 'number' : 'call', text: match[0] })
    last = match.index + match[0].length
  }
  if (last < line.length) tokens.push({ kind: 'plain', text: line.slice(last) })
  return tokens
}

export function createTokenCache(): (line: string, path?: string) => readonly Token[] {
  const cache = new Map<string, readonly Token[]>()
  return (line: string, path = '') => {
    const key = path + '|' + line
    const hit = cache.get(key)
    if (hit) return hit
    if (cache.size > 800) cache.clear()
    const tokens = tokenizeCode(line, path)
    cache.set(key, tokens)
    return tokens
  }
}

/** Dosya taban satırları ile aktif/tamamlanan blokları tek görünümde birleştirir. */
export function buildPaneView(
  file: CodeFileSpec,
  paneIndex: 0 | 1,
  hunks: readonly HunkRuntime[],
  scrollLine: number,
  targetLine: number,
  cachedTokens: (line: string, path?: string) => readonly Token[]
): PaneView {
  const paneHunks = hunks
    .filter((h) => h.spec.pane === paneIndex)
    .sort((a, b) => a.spec.anchorLine - b.spec.anchorLine)

  const byAnchor = new Map<number, HunkRuntime>()
  for (const h of paneHunks) byAnchor.set(h.spec.anchorLine, h)

  const lines: RenderedLine[] = []
  let lineNumber = 1
  let addedCount = 0
  let removedCount = 0
  let caretLine: number | null = null
  let caretCol = 0

  const emitHunk = (h: HunkRuntime): void => {
    const base = file.baseLines
    for (let r = 0; r < h.spec.removedCount; r += 1) {
      const text = base[h.spec.anchorLine + r] ?? ''
      lines.push({ kind: 'removed', number: null, text, tokens: cachedTokens(text, file.path) })
      removedCount += 1
    }
    const typedLines = h.typist.text.split('\n')
    const hasTyped = h.typedKeys > 0 || h.state === 'done'
    for (let t = 0; t < typedLines.length; t += 1) {
      const text = typedLines[t]
      lines.push({
        kind: hasTyped ? 'added' : 'context',
        number: lineNumber,
        text,
        tokens: cachedTokens(text, file.path)
      })
      if (h.state === 'active' && t === typedLines.length - 1) {
        caretLine = lines.length - 1
        caretCol = Array.from(text).length
      }
      lineNumber += 1
      if (hasTyped) addedCount += 1
    }
  }

  const baseLen = file.baseLines.length
  let i = 0
  while (i <= baseLen) {
    const hunk = byAnchor.get(i)
    if (hunk && hunk.state !== 'pending') {
      emitHunk(hunk)
      if (hunk.spec.removedCount > 0) {
        i += hunk.spec.removedCount
        continue
      }
    }
    if (i < baseLen) {
      const text = file.baseLines[i]
      lines.push({ kind: 'context', number: lineNumber, text, tokens: cachedTokens(text, file.path) })
      lineNumber += 1
    }
    i += 1
  }

  return {
    name: file.name,
    path: file.path,
    lines,
    addedCount,
    removedCount,
    caretLine,
    caretCol,
    scrollLine,
    targetLine
  }
}
