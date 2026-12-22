import { describe, expect, it } from 'vitest'
import {
  validateAttentionDismissRequest,
  validateClipboardWriteRequest,
  validateCreateTerminalRequest,
  validateTerminalRenameRequest,
  validateTerminalResizeRequest,
  validateTerminalWriteRequest,
  validateWorkspace,
  validateTmOpenAgentTerminalRequest,
  validateTmNewRunTerminalRequest
} from './ipcValidation'

describe('IPC validation', () => {
  it('geçerli terminal yazma isteğini kabul eder', () => {
    expect(validateTerminalWriteRequest({ terminalId: 'term-1', data: 'hello' })).toEqual({
      terminalId: 'term-1',
      data: 'hello'
    })
  })

  it('geçersiz terminal kimliğini reddeder', () => {
    expect(() =>
      validateTerminalWriteRequest({ terminalId: '../term', data: 'hello' })
    ).toThrow('Terminal kimliği geçersiz.')
  })

  it('terminal yeniden adlandırmada adı kırpar, boş adı reddeder', () => {
    expect(validateTerminalRenameRequest({ terminalId: 'term-1', label: '  Backend  ' })).toEqual({
      terminalId: 'term-1',
      label: 'Backend'
    })
    expect(() => validateTerminalRenameRequest({ terminalId: 'term-1', label: '   ' })).toThrow(
      'Terminal adı geçersiz.'
    )
    expect(() =>
      validateTerminalRenameRequest({ terminalId: 'term-1', label: 'x'.repeat(201) })
    ).toThrow('Terminal adı geçersiz.')
  })

  it('aşırı terminal boyutunu reddeder', () => {
    expect(() =>
      validateTerminalResizeRequest({ terminalId: 'term-1', cols: 5000, rows: 24 })
    ).toThrow('Terminal boyutu geçersiz.')
  })

  it('özel olmayan profile komut eklenmesini reddeder', () => {
    expect(() =>
      validateCreateTerminalRequest({
        id: 'term-1',
        profile: 'shell',
        cwd: process.cwd(),
        command: 'whoami'
      })
    ).toThrow('özel komut kabul etmiyor')
  })

  it('opencode profilini kabul eder', () => {
    expect(
      validateCreateTerminalRequest({
        id: 'term-1',
        profile: 'opencode',
        cwd: process.cwd()
      })
    ).toMatchObject({
      id: 'term-1',
      profile: 'opencode'
    })
  })

  it('dikkat terminal listesini tekilleştirir', () => {
    expect(
      validateAttentionDismissRequest({ terminalIds: ['term-1', 'term-1', 'term-2'] })
    ).toEqual({ terminalIds: ['term-1', 'term-2'] })
  })

  it('boş pano metnini kabul eder, null baytı ve aşırı uzun metni reddeder', () => {
    expect(validateClipboardWriteRequest({ text: '' })).toEqual({ text: '' })
    expect(validateClipboardWriteRequest({ text: 'kopya' })).toEqual({ text: 'kopya' })
    expect(() => validateClipboardWriteRequest({ text: 'a\0b' })).toThrow('Pano metni geçersiz.')
    expect(() => validateClipboardWriteRequest({ text: 'x'.repeat(1_048_577) })).toThrow(
      'Pano metni geçersiz.'
    )
  })

  it('temel çalışma alanı şeklini doğrular', () => {
    const workspace = {
      schemaVersion: 1,
      projects: [],
      activeProjectId: '',
      globalNotebooks: []
    }
    expect(validateWorkspace(workspace)).toBe(workspace)
  })
})

describe('terminal manager request validation', () => {
  it('accepts only validated ids and strips renderer command/path extras', () => {
    expect(validateTmOpenAgentTerminalRequest({ terminalId: 'term-1', runId: 'demo-20261221', agent: 'worker', command: 'bad', cwd: '/bad' })).toEqual({ terminalId: 'term-1', runId: 'demo-20261221', agent: 'worker' })
    expect(validateTmNewRunTerminalRequest({ terminalId: 'term-1', projectId: 'project-1', path: '/bad' })).toEqual({ terminalId: 'term-1', projectId: 'project-1' })
  })
  it('rejects traversal, malformed ids, overlong ids, and missing objects', () => {
    for (const patch of [{ terminalId: '../bad' }, { runId: '../bad' }, { runId: 'a'.repeat(65) }, { agent: '../worker' }, { agent: '-worker' }]) {
      expect(() => validateTmOpenAgentTerminalRequest({ terminalId: 'term-1', runId: 'demo-20261221', agent: 'worker', ...patch })).toThrow()
    }
    expect(() => validateTmOpenAgentTerminalRequest(null)).toThrow()
    expect(() => validateTmNewRunTerminalRequest({ terminalId: 'term-1', projectId: '/tmp/path' })).toThrow()
  })
})
