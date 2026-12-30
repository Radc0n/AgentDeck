import { expect, it } from 'vitest'
import { tokenizeCode } from './codeView'

it('Python Go ve Rust sözcüklerini ve yorumlarını dosyaya göre renklendirir', () => {
  for (const [path, keyword, comment] of [['dag.py', 'def', '# note'], ['breaker.go', 'func', '// note'], ['cache.rs', 'fn', '// note']]) {
    expect(tokenizeCode(keyword + ' run() ' + comment, path)).toContainEqual({ kind: 'keyword', text: keyword })
    expect(tokenizeCode(keyword + ' run() ' + comment, path)).toContainEqual({ kind: 'comment', text: comment })
    expect(tokenizeCode('"hello"', path)).toEqual([{ kind: 'string', text: '"hello"' }])
  }
})
