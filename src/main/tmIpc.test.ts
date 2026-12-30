import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { IPC_CHANNELS } from '../shared/ipc'
import { TM_IPC_CHANNELS } from '../shared/tmBoard'

const state = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, request?: unknown) => unknown>(),
  terminals: new Set<string>(),
  data: null as ((id: string, data: string) => void) | null,
  exit: null as ((id: string, code: number) => void) | null,
  root: '',
  run: {} as Record<string, unknown>,
  send: vi.fn(),
  sound: vi.fn(),
  toast: vi.fn(),
  toasts: [] as { title: string; closed: boolean; click: () => void }[],
  spawn: vi.fn(),
  classify: vi.fn(),
  windowFocused: false,
  frame: {}
}))
vi.mock('electron', () => ({
  app: { getPath: () => state.root, dock: { setBadge: vi.fn(), getBadge: () => '', bounce: vi.fn() } },
  BrowserWindow: { getAllWindows: () => [{ isDestroyed: () => false, isMinimized: () => false, show: vi.fn(), focus: vi.fn(), isFocused: () => state.windowFocused, webContents: { isDestroyed: () => false, send: state.send, id: 1 } }] },
  Notification: Object.assign(state.toast, { isSupported: () => true }),
  clipboard: {}, dialog: {}, shell: {},
  ipcMain: { handle: (channel: string, handler: (event: unknown, request?: unknown) => unknown) => state.handlers.set(channel, handler) }
}))
vi.mock('./ptyManager', () => ({
  onData: (handler: (id: string, data: string) => void) => { state.data = handler; return () => {} },
  onExit: (handler: (id: string, code: number) => void) => { state.exit = handler; return () => {} },
  onSpawnError: vi.fn(),
  hasTerminal: (id: string) => state.terminals.has(id),
  spawnTerminal: (id: string, spec: unknown) => { state.spawn(id, spec); state.terminals.add(id) },
  kill: (id: string) => state.terminals.delete(id)
}))
vi.mock('./tmBoardWatcher', () => ({ TmBoardWatcher: class {
  resolveRun() { return state.run }
} }))
vi.mock('./sessionStore', () => ({ loadWorkspace: () => ({ projects: [] }), saveWorkspace: vi.fn() }))
vi.mock('./terminalEnv', () => ({ buildTerminalEnv: () => ({ PATH: state.root }) }))
vi.mock('./attentionSound', () => ({ playAttentionSound: state.sound }))
vi.mock('./grokNotifications', () => ({ ensureGrokNotificationConfig: vi.fn() }))
vi.mock('./ptyOutput', async importOriginal => {
  const actual = await importOriginal<typeof import('./ptyOutput')>()
  return { ...actual, classifyPtyOutput: (data: string) => { state.classify(data); return actual.classifyPtyOutput(data) } }
})

const event = { sender: { id: 1, mainFrame: state.frame }, senderFrame: state.frame }
function invoke(channel: string, request: unknown): unknown {
  return state.handlers.get(channel)!(event, request)
}
function open(terminalId = 'viewer'): unknown {
  return invoke(TM_IPC_CHANNELS.OPEN_AGENT_TERMINAL, { terminalId, runId: 'demo-20261221', agent: 'worker' })
}
beforeAll(async () => {
  vi.useFakeTimers()
  state.root = mkdtempSync(join(tmpdir(), 'tm-ipc-'))
  writeFileSync(join(state.root, 'python3'), '')
  chmodSync(join(state.root, 'python3'), 0o700)
  writeFileSync(join(state.root, 'run_agent.py'), '# synthetic runner\n')
  state.run = { registry: { repo: state.root, run_dir: state.root, runner: join(state.root, 'run_agent.py') }, agents: [{ name: 'worker' }] }
  const { registerIpcHandlers, trustRenderer } = await import('./ipc')
  trustRenderer({ id: 1, once: vi.fn() } as unknown as Parameters<typeof trustRenderer>[0])
  registerIpcHandlers()
})
beforeEach(() => {
  vi.clearAllMocks()
  state.toasts.length = 0
  state.toast.mockImplementation(function (options: { title: string }) {
    const listeners = new Map<string, () => void>()
    const record = { title: options.title, closed: false, click: () => listeners.get('click')?.() }
    state.toasts.push(record)
    return {
      once: (name: string, listener: () => void) => listeners.set(name, listener),
      show: vi.fn(),
      close: () => { record.closed = true }
    }
  })
  state.spawn.mockReset()
})
afterEach(() => {
  for (const terminalId of [...state.terminals]) invoke(IPC_CHANNELS.TERMINAL_KILL, { terminalId })
})
afterAll(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  rmSync(state.root, { recursive: true, force: true })
})

describe('cevap hazır olayı', () => {
  it('kullanıcı terminale bakarken de tur başına bir kez gönderilir', () => {
    state.windowFocused = true
    const terminalId = 'ajan'
    const readyCount = (): number =>
      state.send.mock.calls.filter(([channel]) => channel === IPC_CHANNELS.TERMINAL_REPLY_READY).length
    invoke(IPC_CHANNELS.TERMINAL_CREATE, { id: terminalId, cwd: state.root, profile: 'claude' })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, { terminalId })
    state.data!(terminalId, '\x07')
    expect(readyCount()).toBe(0)

    invoke(IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT, { terminalId })
    state.data!(terminalId, 'cevap')
    // Sessizlik tur bitişi değildir
    vi.advanceTimersByTime(10_000)
    expect(readyCount()).toBe(0)

    state.data!(terminalId, '\x07')
    state.data!(terminalId, '\x07')
    expect(readyCount()).toBe(1)
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.TERMINAL_REPLY_READY, { terminalId })
    state.windowFocused = false
  })
})

describe('okunana kadar kalan toast', () => {
  const terminalId = 'ajan'
  const spin = '\x1b]0;◐ iş\x07'
  const done = '\x1b]0;✳ iş\x07'
  const openToasts = (): string[] => state.toasts.filter(t => !t.closed).map(t => t.title)
  const start = (): void => {
    invoke(IPC_CHANNELS.TERMINAL_CREATE, { id: terminalId, cwd: state.root, profile: 'claude', label: 'Claude 1' })
  }
  const ask = (): void => {
    invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, { terminalId })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT, { terminalId })
    state.data!(terminalId, spin)
    state.data!(terminalId, 'cevap')
  }
  afterEach(() => { state.windowFocused = false })

  it('kendiliğinden kapanmaz, terminale bakılınca kapanır', () => {
    start()
    ask()
    invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, { terminalId })
    state.data!(terminalId, done)
    vi.advanceTimersByTime(3_600_000)
    expect(openToasts()).toEqual(['Claude 1'])
    invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, { terminalId })
    expect(openToasts()).toEqual([])
  })

  it('pencere odaktayken başka sekmedeki ajan için de çıkar, bakılan için çıkmaz', () => {
    state.windowFocused = true
    start()
    ask()
    state.data!(terminalId, done)
    expect(state.toasts).toHaveLength(0)
    ask()
    invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, { terminalId })
    state.data!(terminalId, done)
    expect(openToasts()).toEqual(['Claude 1'])
  })

  it('ajan kendiliğinden devam edip bitirince yeniden bildirir', () => {
    start()
    ask()
    invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, { terminalId })
    state.data!(terminalId, done)
    invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, { terminalId })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, { terminalId })
    state.data!(terminalId, spin)
    state.data!(terminalId, done)
    expect(openToasts()).toHaveLength(1)
    expect(state.toasts).toHaveLength(2)
  })

  it('hiç yazılmamış oturumun açılış başlığı bildirim üretmez', () => {
    start()
    state.data!(terminalId, spin)
    state.data!(terminalId, done)
    expect(state.toasts).toHaveLength(0)
  })

  it('tıklayınca terminali açar ve okundu sayar', () => {
    start()
    ask()
    invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, { terminalId })
    state.data!(terminalId, done)
    state.toasts[0].click()
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.FOCUS_TERMINAL, { terminalId })
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.ATTENTION_CHANGED, { terminalId, state: 'idle' })
  })

  it('elle okunmadı işaretlenen proje için tek toast açar, okununca kapatır', () => {
    const save = (markedUnread: boolean): unknown => invoke(IPC_CHANNELS.WORKSPACE_SAVE, {
      schemaVersion: 1,
      activeProjectId: 'p1',
      projects: [{ id: 'p1', name: 'Proje', path: state.root, terminals: [], savedCommands: [], markedUnread }]
    })
    save(true)
    save(true)
    expect(state.toasts).toHaveLength(1)
    expect(openToasts()).toEqual(['Proje'])
    state.toasts[0].click()
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.FOCUS_PROJECT, { projectId: 'p1' })
    save(false)
    expect(openToasts()).toEqual([])
  })
})

describe('terminal manager viewer IPC', () => {
  it('rejects a terminal id that already runs before attempting another spawn', () => {
    open()
    state.spawn.mockClear()
    expect(() => open()).toThrow('Terminal zaten çalışıyor.')
    expect(state.spawn).not.toHaveBeenCalled()
  })
  it('displays and buffers viewer output without attention, sound, toast, or bell processing', () => {
    open()
    invoke(IPC_CHANNELS.TERMINAL_ATTACH, { terminalId: 'viewer' })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, { terminalId: 'viewer' })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT, { terminalId: 'viewer' })
    for (const data of ['synthetic progress', '\x07', '\x1b]777;notify;test;done\x07', '\x1b]0;✳ Working\x07', '\x1b]0;Done\x07', 'Allow this command?']) state.data!('viewer', data)
    vi.advanceTimersByTime(5000)
    expect(state.classify).not.toHaveBeenCalled()
    expect(state.sound).not.toHaveBeenCalled()
    expect(state.toast).not.toHaveBeenCalled()
    expect(state.send.mock.calls.some(([channel]) => channel === IPC_CHANNELS.ATTENTION_CHANGED || channel === IPC_CHANNELS.TERMINAL_BELL)).toBe(false)
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.TERMINAL_DATA, { terminalId: 'viewer', data: 'synthetic progress' })
    expect(state.send).toHaveBeenCalledWith(IPC_CHANNELS.TERMINAL_DATA, { terminalId: 'viewer', data: '' })
    expect(invoke(IPC_CHANNELS.TERMINAL_ATTACH, { terminalId: 'viewer' })).toMatchObject({ data: expect.stringContaining('synthetic progress') })
  })
  it('preserves the attention opt-out when createTerminal reattaches a running viewer', () => {
    open()
    invoke(IPC_CHANNELS.TERMINAL_CREATE, { id: 'viewer', cwd: state.root, profile: 'claude' })
    invoke(IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT, { terminalId: 'viewer' })
    state.data!('viewer', 'progress\x07')
    expect(state.classify).not.toHaveBeenCalled()
    expect(state.send.mock.calls.some(([channel]) => channel === IPC_CHANNELS.ATTENTION_CHANGED)).toBe(false)
  })
  it('removes the viewer opt-out on kill, exit, and failed spawn so ids can be reused', () => {
    for (const cleanup of ['kill', 'exit', 'failure']) {
      if (cleanup === 'failure') {
        state.spawn.mockImplementationOnce(() => { throw new Error('synthetic failure') })
        expect(() => open()).toThrow('synthetic failure')
      } else {
        open()
        if (cleanup === 'kill') invoke(IPC_CHANNELS.TERMINAL_KILL, { terminalId: 'viewer' })
        else { state.terminals.delete('viewer'); state.exit!('viewer', 0) }
      }
      invoke(IPC_CHANNELS.TERMINAL_CREATE, { id: 'viewer', cwd: state.root, profile: 'shell' })
      state.classify.mockClear()
      state.data!('viewer', 'ordinary shell output')
      expect(state.classify).toHaveBeenCalledOnce()
      invoke(IPC_CHANNELS.TERMINAL_KILL, { terminalId: 'viewer' })
    }
  })
})
