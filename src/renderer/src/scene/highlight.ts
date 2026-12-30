export type TokenKind = 'plain' | 'comment' | 'string' | 'keyword' | 'number' | 'call'

export interface Token {
  kind: TokenKind
  text: string
}

const TOKEN_PATTERN =
  /(\/\/.*$)|('(?:[^'\\]|\\.)*'?)|\b(import|export|class|private|readonly|constructor|const|let|for|of|if|return|while|new|type|from|void|string|number|boolean|this|async|await|throw|try|finally|continue|undefined)\b|\b(\d[\d_]*)\b|([A-Za-z_]\w*)(?=\()/g

/** Gösteri kodu için yeterli, kaba bir TypeScript renklendirmesi. */
export function tokenize(line: string): Token[] {
  const tokens: Token[] = []
  let last = 0
  for (const match of line.matchAll(TOKEN_PATTERN)) {
    if (match.index > last) {
      tokens.push({ kind: 'plain', text: line.slice(last, match.index) })
    }
    const kind: TokenKind = match[1]
      ? 'comment'
      : match[2]
        ? 'string'
        : match[3]
          ? 'keyword'
          : match[4]
            ? 'number'
            : 'call'
    tokens.push({ kind, text: match[0] })
    last = match.index + match[0].length
  }
  if (last < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(last) })
  }
  return tokens
}
