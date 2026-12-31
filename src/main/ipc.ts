import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  powerSaveBlocker,
  shell,
  type IpcMainInvokeEvent,
  type WebContents
} from 'electron'
import { appendFileSync, accessSync, constants, statSync, realpathSync } from 'fs'
import { homedir } from 'os'
import { basename, delimiter, isAbsolute, join, resolve, sep } from 'path'
import { TM_IPC_CHANNELS, type TmIpcChannel, type TmOpenTerminalResult } from '../shared/tmBoard'
import { TmBoardWatcher } from './tmBoardWatcher'
import { buildTerminalEnv } from './terminalEnv'
import {
  IPC_CHANNELS,
  type IpcChannel,
  type AddProjectResult,
  type AttentionChangedEvent,
  type ClipboardReadResult,
  type CreateTerminalRequest,
  type CreateTerminalResult,
  type FocusProjectEvent,
  type FocusTerminalEvent,
  type TerminalBellEvent,
  type TerminalReplyReadyEvent,
  type TerminalDataEvent,
  type TerminalExitEvent,
  type TerminalSessionTitleEvent,
  type TerminalSpawnErrorEvent
} from '../shared/ipc'
import type { TerminalProfile, Workspace } from '../shared/types'
import {
  applyAttentionEvent,
  applyCliNotify,
  createAttentionContext,
  dismissAttention,
  evaluateAttentionTimeout,
  shouldNotifyIdleChrome,
  shouldNotifyTitleComplete,
  type AttentionContext,
  type AttentionEvent
} from './attentionMonitor'
import { stripRealBell } from './bellDetect'
import { advanceTitleSpinner, classifyPtyOutput, looksLikeAgentIdle } from './ptyOutput'
import {
  MAX_CLIPBOARD_TEXT_LENGTH,
  validateAttentionDismissRequest,
  validateClipboardWriteRequest,
  validateCreateTerminalRequest,
  validateProjectPath,
  validateTerminalIdRequest,
  validateTerminalRenameRequest,
  validateTerminalResizeRequest,
  validateTerminalWriteRequest,
  validateWorkspace,
  validatePowerToggle,
  validateTmOpenAgentTerminalRequest,
  validateTmNewRunTerminalRequest
} from './ipcValidation'
import { playAttentionSound } from './attentionSound'
import { ClaudeTitleSync } from './claudeTitleSync'
import { createDisplayAwake } from './displayAwake'
import { readSleepState, runCommand, setSleepDisabled } from './sleepControl'
import { readWindowsSleepState, setWindowsSleepDisabled } from './windowsSleep'
import { ensureGrokNotificationConfig } from './grokNotifications'
import {
  buildAttentionNotice,
  buildMarkedUnreadNotice,
  dockBadgeText,
  type TerminalLabel
} from './attentionNotice'
import { AttentionToasts } from './attentionToasts'
import { resolveProfile } from './profiles'
import { askAndInstallSkills } from './skillSetup'
import * as ptyManager from './ptyManager'
import { loadWorkspace, saveWorkspace } from './sessionStore'

const trustedRendererIds = new Set<number>()
const attentionByTerminal = new Map<string, AttentionContext>()
const tmViewerTerminals = new Set<string>()
// Her terminalin profili. Bildirim (needsAttention) yalnızca ajan profilli terminallere
// (grok/claude/cursor/codex/antigravity/opencode/custom) izin verilir; düz "shell" başıboş bir bell (\x07)
// gönderse bile noktayı yakmamalı.
const terminalProfiles = new Map<string, TerminalProfile>()
// Bildirimde gösterilecek sekme/proje adları (terminal oluşturulurken renderer'dan gelir).
const terminalLabels = new Map<string, { label?: string; projectName?: string }>()
// Pencere başlığında ajan spinner'ı dönüyor mu (Claude / Codex / Grok tur sinyali).
const titleSpinning = new Map<string, boolean>()
const toasts = new AttentionToasts(traceAttention)
const lastCompletionSoundAt = new Map<string, number>()
const COMPLETION_SOUND_GAP_MS = 1_500
const attachedTerminals = new Set<string>()
let focusedTerminalId: string | null = null
const pendingReattachTerminals = new Set<string>()
const terminalOutputBuffers = new Map<string, string>()
const MAX_TERMINAL_BUFFER_CHARS = 512_000
let attentionTimer: ReturnType<typeof setInterval> | null = null
let ptyCallbacksRegistered = false

export const displayAwake = createDisplayAwake(
  () => join(app.getPath('userData'), 'power-settings.json'),
  {
    start: () => powerSaveBlocker.start('prevent-display-sleep'),
    stop: (id) => powerSaveBlocker.stop(id)
  }
)

const claudeTitleSync = new ClaudeTitleSync(
  () => join(app.getPath('userData'), 'claude-title-sync'),
  (terminalId, title) => {
    terminalLabels.set(terminalId, { ...terminalLabels.get(terminalId), label: title })
    const payload: TerminalSessionTitleEvent = { terminalId, title }
    sendToRenderer(IPC_CHANNELS.TERMINAL_SESSION_TITLE, payload)
  }
)

export function trustRenderer(webContents: WebContents): void {
  const rendererId = webContents.id
  trustedRendererIds.add(rendererId)
  webContents.once('destroyed', () => {
    trustedRendererIds.delete(rendererId)
  })
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (
    !trustedRendererIds.has(event.sender.id) ||
    event.senderFrame !== event.sender.mainFrame
  ) {
    throw new Error('Yetkisiz IPC isteği.')
  }
}

function secureHandle<TArgs extends unknown[], TResult>(
  channel: IpcChannel | TmIpcChannel,
  listener: (event: IpcMainInvokeEvent, ...args: TArgs) => TResult
): void {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event)
    return listener(event, ...(args as TArgs))
  })
}

/** Tanı: AGENTDECK_TRACE_ATTENTION=<dosya> dikkat olaylarını o dosyaya yazar. */
function traceAttention(line: string): void {
  const target = process.env.AGENTDECK_TRACE_ATTENTION
  if (!target) {
    return
  }
  try {
    appendFileSync(target, `${new Date().toISOString()} ${line}\n`)
  } catch {
    // tanı yolu; uygulamayı etkilemesin
  }
}

function isAgentTerminal(terminalId: string): boolean {
  if (tmViewerTerminals.has(terminalId)) return false
  const profile = terminalProfiles.get(terminalId)
  return (
    profile === 'grok' ||
    profile === 'claude' ||
    profile === 'cursor' ||
    profile === 'codex' ||
    profile === 'antigravity' ||
    profile === 'opencode' ||
    profile === 'custom'
  )
}

function getRendererWebContents(): Electron.WebContents | null {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window || window.isDestroyed()) {
    return null
  }
  return window.webContents
}

function sendToRenderer<T>(channel: string, payload: T): void {
  const webContents = getRendererWebContents()
  if (!webContents || webContents.isDestroyed()) {
    return
  }
  webContents.send(channel, payload)
}

function emitAttentionChanged(event: AttentionChangedEvent): void {
  sendToRenderer(IPC_CHANNELS.ATTENTION_CHANGED, event)
}

function sendSpawnError(terminalId: string, message: string): void {
  const payload: TerminalSpawnErrorEvent = { terminalId, message }
  sendToRenderer(IPC_CHANNELS.TERMINAL_SPAWN_ERROR, payload)
}

function isWindowFocused(): boolean {
  const window = BrowserWindow.getAllWindows()[0]
  return !!window && !window.isDestroyed() && window.isFocused()
}

/** macOS'ta Dock zıplar, Windows'ta görev çubuğu düğmesi yanıp söner. */
function bounceDockIfBackground(): void {
  if (isWindowFocused()) {
    return
  }
  if (process.platform === 'darwin') {
    app.dock?.bounce('informational')
  } else if (process.platform === 'win32') {
    BrowserWindow.getAllWindows()[0]?.flashFrame(true)
  }
}

/** macOS Dock / Windows görev çubuğu ikonunda yanıt bekleyen ajan sayısı. */
function updateDockBadge(): void {
  let pending = 0
  for (const [terminalId, ctx] of attentionByTerminal) {
    if (ctx.state === 'needsAttention' && isAgentTerminal(terminalId)) {
      pending += 1
    }
  }
  if (process.platform === 'darwin' && app.dock) {
    app.dock.setBadge(dockBadgeText(pending))
    traceAttention(`dock badge="${app.dock.getBadge()}"`)
  } else if (process.platform === 'win32') {
    const window = BrowserWindow.getAllWindows()[0]
    if (!window || window.isDestroyed()) {
      return
    }
    window.setOverlayIcon(pending > 0 ? overlayDot() : null, dockBadgeText(pending))
    if (pending === 0) {
      window.flashFrame(false)
    }
  }
}

/** Görev çubuğu rozeti: 16x16 turuncu nokta (BGRA). */
function overlayDot(): Electron.NativeImage {
  const size = 16
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (Math.hypot(x - 7.5, y - 7.5) <= 7) {
        pixels.set([0x1a, 0x8c, 0xff, 0xff], (y * size + x) * 4)
      }
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size })
}

function bringWindowToFront(): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window || window.isDestroyed()) {
    return
  }
  if (window.isMinimized()) {
    window.restore()
  }
  window.show()
  window.focus()
}

function focusProjectFromNotification(projectId: string): void {
  bringWindowToFront()
  const payload: FocusProjectEvent = { projectId }
  sendToRenderer(IPC_CHANNELS.FOCUS_PROJECT, payload)
}

function focusTerminalFromNotification(terminalId: string): void {
  bringWindowToFront()
  const payload: FocusTerminalEvent = { terminalId }
  sendToRenderer(IPC_CHANNELS.FOCUS_TERMINAL, payload)
}

/**
 * İkinci bir AgentDeck süreci açılmak istendiğinde (ör. macOS bildirim tıklaması aynı
 * bundle ID'li başka bir .app kopyasını başlattığında) mevcut pencereye dön. Tıklama
 * bilgisi yeni sürece gittiği için hangi toast'a tıklandığını bilemeyiz; en son
 * bildirilen ve hâlâ bakılmamış terminale odaklanırız.
 */
export function focusFromSecondInstance(): void {
  const lastKey = toasts.keys().at(-1)
  traceAttention(`second-instance: lastToast=${lastKey ?? '-'}`)
  if (lastKey?.startsWith(terminalToastKey(''))) {
    focusTerminalFromNotification(lastKey.slice(terminalToastKey('').length))
  } else if (lastKey?.startsWith(projectToastKey(''))) {
    focusProjectFromNotification(lastKey.slice(projectToastKey('').length))
  } else {
    bringWindowToFront()
  }
}

const terminalToastKey = (terminalId: string): string => `terminal:${terminalId}`
const projectToastKey = (projectId: string): string => `project:${projectId}`

/**
 * Toast, sekmedeki okunmadı işaretiyle birlikte yaşar: işaret yanınca açılır,
 * sönünce kapanır. Pencere odakta olsa da gösterilir; kullanıcı o terminale
 * bakıyorsa zaten needsAttention'a geçilmez.
 */
function showTerminalToast(terminalId: string): void {
  // Toast gösterilemezse Dock zıplaması yedek.
  bounceDockIfBackground()
  const profile = terminalProfiles.get(terminalId)
  toasts.show(
    terminalToastKey(terminalId),
    buildAttentionNotice(profile ? { profile, ...terminalLabels.get(terminalId) } : undefined),
    {
      onClick: () => {
        focusTerminalFromNotification(terminalId)
        dismissAttentionForTerminals([terminalId])
      },
      onFailed: bounceDockIfBackground
    }
  )
}

/** Elle "okunmadı" işaretlenen projelerin toast'larını kayıtlı duruma eşitler. */
function syncMarkedUnreadToasts(workspace: Workspace): void {
  const marked = workspace.projects.filter((project) => project.markedUnread === true)
  const wanted = new Set(marked.map((project) => projectToastKey(project.id)))
  for (const key of toasts.keys()) {
    if (key.startsWith(projectToastKey('')) && !wanted.has(key)) {
      toasts.clear(key)
    }
  }
  for (const project of marked) {
    toasts.show(projectToastKey(project.id), buildMarkedUnreadNotice(project.name), {
      onClick: () => focusProjectFromNotification(project.id)
    })
  }
}

function applyAgentNotify(terminalId: string): void {
  if (process.env.AGENTDECK_TRACE_ATTENTION) {
    traceAttention(`${terminalId.slice(0, 8)} notify windowFocused=${isWindowFocused()} focusedTerminal=${focusedTerminalId === terminalId}`)
  }
  const current = attentionByTerminal.get(terminalId) ?? createAttentionContext()
  const looking = focusedTerminalId === terminalId && isWindowFocused()
  const { context: next, ring } = applyCliNotify(current, {
    suppressNotify: looking
  })
  updateAttentionState(terminalId, next)
  if (ring) {
    const payload: TerminalReplyReadyEvent = { terminalId }
    sendToRenderer(IPC_CHANNELS.TERMINAL_REPLY_READY, payload)
    playCompletionSound(terminalId)
  }
}

function resetAttentionSession(): void {
  for (const [terminalId, ctx] of attentionByTerminal) {
    if (ctx.state === 'idle' && !ctx.hasUserEngaged) {
      continue
    }
    updateAttentionState(terminalId, createAttentionContext())
  }
}

function dismissAttentionForTerminals(terminalIds: string[]): void {
  for (const terminalId of terminalIds) {
    const ctx = attentionByTerminal.get(terminalId)
    if (!ctx) {
      continue
    }
    const next = dismissAttention(ctx)
    if (next.state !== ctx.state) {
      updateAttentionState(terminalId, next)
    }
  }
}

function updateAttentionState(terminalId: string, next: AttentionContext): void {
  const previous = attentionByTerminal.get(terminalId)
  attentionByTerminal.set(terminalId, next)
  if (process.env.AGENTDECK_TRACE_ATTENTION && previous?.state !== next.state) {
    traceAttention(`${terminalId.slice(0, 8)} ${previous?.state} -> ${next.state} engaged=${next.hasUserEngaged} notified=${next.responseNotified}`)
  }

  if (!previous || previous.state !== next.state) {
    emitAttentionChanged({ terminalId, state: next.state })
    updateDockBadge()

    if (next.state === 'needsAttention') {
      showTerminalToast(terminalId)
    } else {
      toasts.clear(terminalToastKey(terminalId))
    }
  }
}

/** Bu terminalin xterm'ine BEL yazdır — ses CLI/terminal bell'inden gelir. */
function ringTerminal(terminalId: string): void {
  const payload: TerminalBellEvent = { terminalId }
  sendToRenderer(IPC_CHANNELS.TERMINAL_BELL, payload)
}

/**
 * Tamamlanma sesi. Grok kancası AgentDeck PTY içinde sessiz kalıyor;
 * Windows ve macOS'ta main process çalar (sistem sesi).
 */
function playCompletionSound(terminalId: string): void {
  const now = Date.now()
  const previous = lastCompletionSoundAt.get(terminalId) ?? 0
  if (now - previous < COMPLETION_SOUND_GAP_MS) {
    return
  }
  lastCompletionSoundAt.set(terminalId, now)

  if (process.platform === 'win32' || process.platform === 'darwin') {
    traceAttention(`${terminalId.slice(0, 8)} sound`)
    playAttentionSound(traceAttention)
    return
  }
  ringTerminal(terminalId)
}

function appendTerminalOutput(terminalId: string, data: string): void {
  const merged = (terminalOutputBuffers.get(terminalId) ?? '') + data
  terminalOutputBuffers.set(
    terminalId,
    merged.length > MAX_TERMINAL_BUFFER_CHARS
      ? merged.slice(merged.length - MAX_TERMINAL_BUFFER_CHARS)
      : merged
  )
}

function sendTerminalData(terminalId: string, data: string): void {
  const payload: TerminalDataEvent = { terminalId, data: stripRealBell(data) }
  sendToRenderer(IPC_CHANNELS.TERMINAL_DATA, payload)
}

function handleAttentionEvent(terminalId: string, event: AttentionEvent): void {
  if (process.env.AGENTDECK_TRACE_ATTENTION && event !== 'output' && event !== 'activity') {
    traceAttention(`${terminalId.slice(0, 8)} event=${event} profile=${terminalProfiles.get(terminalId)}`)
  }
  const current = attentionByTerminal.get(terminalId) ?? createAttentionContext()
  const next = applyAttentionEvent(current, event, Date.now())
  updateAttentionState(terminalId, next)
}

function ensurePtyCallbacks(): void {
  if (ptyCallbacksRegistered) {
    return
  }
  ptyCallbacksRegistered = true

  ptyManager.onData((terminalId, data) => {
    appendTerminalOutput(terminalId, data)

    if (attachedTerminals.has(terminalId)) {
      sendTerminalData(terminalId, data)
    }

    // Viewer output is displayed and buffered, but never enters attention handling.
    if (tmViewerTerminals.has(terminalId)) return

    claudeTitleSync.handleOutput(terminalId, data)

    const kind = classifyPtyOutput(data)
    if (kind === 'notify' && isAgentTerminal(terminalId)) {
      applyAgentNotify(terminalId)
    } else if (
      kind === 'activity' &&
      looksLikeAgentIdle(data) &&
      isAgentTerminal(terminalId)
    ) {
      const current = attentionByTerminal.get(terminalId) ?? createAttentionContext()
      if (shouldNotifyIdleChrome(current)) {
        applyAgentNotify(terminalId)
      } else {
        handleAttentionEvent(terminalId, 'activity')
      }
    } else if (kind === 'content') {
      handleAttentionEvent(terminalId, 'output')
    } else if (kind === 'activity') {
      handleAttentionEvent(terminalId, 'activity')
    }

    if (isAgentTerminal(terminalId)) {
      const wasSpinning = titleSpinning.get(terminalId) ?? false
      const { spinning, completed } = advanceTitleSpinner(wasSpinning, data)
      titleSpinning.set(terminalId, spinning)
      if (completed && !wasSpinning) {
        // Tur tek parçada başlayıp bitti
        handleAttentionEvent(terminalId, 'turnStart')
      }
      const current = attentionByTerminal.get(terminalId)
      if (completed && current && shouldNotifyTitleComplete(current)) {
        applyAgentNotify(terminalId)
      }
      if (spinning && (!wasSpinning || completed)) {
        handleAttentionEvent(terminalId, 'turnStart')
      } else if (completed) {
        handleAttentionEvent(terminalId, 'turnEnd')
      }
    }
  })

  ptyManager.onExit((terminalId, exitCode, signal) => {
    tmViewerTerminals.delete(terminalId)
    attentionByTerminal.delete(terminalId)
    terminalProfiles.delete(terminalId)
    terminalLabels.delete(terminalId)
    claudeTitleSync.forget(terminalId)
    titleSpinning.delete(terminalId)
    toasts.clear(terminalToastKey(terminalId))
    updateDockBadge()
    lastCompletionSoundAt.delete(terminalId)
    if (focusedTerminalId === terminalId) {
      focusedTerminalId = null
    }
    attachedTerminals.delete(terminalId)
    pendingReattachTerminals.delete(terminalId)
    terminalOutputBuffers.delete(terminalId)
    const payload: TerminalExitEvent = { terminalId, exitCode, signal }
    sendToRenderer(IPC_CHANNELS.TERMINAL_EXIT, payload)
  })

  ptyManager.onSpawnError((terminalId, message) => {
    sendSpawnError(terminalId, message)
  })
}

function startAttentionPolling(): void {
  if (attentionTimer) {
    return
  }

  // Yalnızca ajan terminallerini yokla: çıktı sustuğunda busy → idle.
  // Sessizlik bildirim üretmez; ding BEL / onay kartı / idle chrome ile gelir.
  attentionTimer = setInterval(() => {
    const now = Date.now()
    for (const [terminalId, context] of attentionByTerminal) {
      if (!isAgentTerminal(terminalId)) {
        continue
      }
      const next = evaluateAttentionTimeout(context, now)
      if (next.state !== context.state) {
        updateAttentionState(terminalId, next)
      } else {
        attentionByTerminal.set(terminalId, next)
      }
    }
  }, 400)
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

function spawnTerminalFromRequest(request: CreateTerminalRequest): void {
  if (request.profile === 'grok') {
    try {
      ensureGrokNotificationConfig()
    } catch {
      // Grok config yazılamazsa PTY yine açılsın.
    }
  }

  const spec = resolveProfile(request.profile, {
    cwd: request.cwd,
    command: request.command,
    claudeSettingsPath:
      request.profile === 'claude' ? claudeTitleSync.prepare(request.id) : null
  })
  ptyManager.spawnTerminal(request.id, spec)
  attentionByTerminal.set(request.id, createAttentionContext())
  terminalProfiles.set(request.id, request.profile)
  terminalLabels.set(request.id, {
    label: request.label,
    projectName: request.projectName
  })
}

export const tmBoardWatcher = new TmBoardWatcher((snapshot) => {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && trustedRendererIds.has(window.webContents.id)) {
      window.webContents.send(TM_IPC_CHANNELS.RUNS_CHANGED, snapshot)
    }
  }
})

function matchingProject(repo: string): string | null {
  const normalize = (path: string): string => {
    try {
      return realpathSync(resolve(path))
    } catch {
      return resolve(path)
    }
  }
  const normalizedRepo = normalize(repo)
  return loadWorkspace().projects.filter(p => {
    const path = normalize(p.path)
    return normalizedRepo === path || normalizedRepo.startsWith(path + sep)
  }).sort((a, b) => normalize(b.path).length - normalize(a.path).length)[0]?.id ?? null
}

function resolvePython(): string {
  const names = process.platform === 'win32' ? ['python3.exe', 'python.exe'] : ['python3']
  for (const name of names) {
    for (const path of (buildTerminalEnv().PATH ?? '').split(delimiter)) {
      // Microsoft Store'un sahte python'u yalnızca mağazayı açar.
      if (path.includes('WindowsApps')) continue
      const candidate = join(path, name)
      try {
        accessSync(candidate, constants.X_OK)
        if (statSync(candidate).isFile()) return candidate
      } catch {
        // Try the next PATH entry.
      }
    }
  }
  throw new Error('python3 bulunamadı.')
}

function queueTmCommand(terminalId: string): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const finish = (write: boolean): void => {
    if (stopped) return
    stopped = true
    clearTimeout(quiet)
    clearTimeout(deadline)
    offData()
    offExit()
    if (write && ptyManager.hasTerminal(terminalId)) {
      try {
        ptyManager.write(terminalId, '/terminal_manager ')
      } catch {
        // The PTY may have closed while its exit event was pending.
      }
    }
  }
  const offData = ptyManager.onData((id) => {
    if (id !== terminalId) return
    clearTimeout(quiet)
    quiet = setTimeout(() => finish(true), 1500)
  })
  const offExit = ptyManager.onExit((id) => { if (id === terminalId) finish(false) })
  const deadline = setTimeout(() => finish(true), 15000)
  return () => finish(false)
}

export function registerIpcHandlers(): void {
  secureHandle(IPC_CHANNELS.WINDOW_GET_VISIBILITY, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    return !!window && window.isVisible() && !window.isMinimized()
  })
  ensurePtyCallbacks()
  startAttentionPolling()

  secureHandle(TM_IPC_CHANNELS.GET_RUNS, () => tmBoardWatcher.getSnapshot())
  secureHandle(TM_IPC_CHANNELS.OPEN_AGENT_TERMINAL, (_event, raw: unknown): TmOpenTerminalResult => {
    const request = validateTmOpenAgentTerminalRequest(raw)
    if (ptyManager.hasTerminal(request.terminalId)) throw new Error('Terminal zaten çalışıyor.')
    const run = tmBoardWatcher.resolveRun(request.runId)
    if (!run || !run.agents.some(a => a.name === request.agent)) throw new Error('Run veya ajan bulunamadı.')
    const fallback = join(homedir(), '.claude', 'skills', 'terminal_manager', 'run_agent.py')
    const validRunner = (path: string | undefined): path is string => {
      if (!path || !isAbsolute(path) || basename(path) !== 'run_agent.py') return false
      try { return statSync(path).isFile() } catch { return false }
    }
    const runner = validRunner(run.registry.runner) ? run.registry.runner : fallback
    if (!validRunner(runner)) throw new Error('run_agent.py bulunamadı.')
    const file = resolvePython()
    tmViewerTerminals.add(request.terminalId)
    try {
      ptyManager.spawnTerminal(request.terminalId, {
        file,
        args: [runner, 'watch', run.registry.run_dir, request.agent],
        cwd: run.registry.repo
      })
    } catch (error) {
      tmViewerTerminals.delete(request.terminalId)
      throw error
    }
    terminalProfiles.set(request.terminalId, 'shell')
    terminalLabels.set(request.terminalId, { label: `tm: ${request.agent}` })
    return { terminalId: request.terminalId, name: `tm: ${request.agent}`, profile: 'shell', cwd: run.registry.repo, projectId: matchingProject(run.registry.repo) }
  })
  secureHandle(TM_IPC_CHANNELS.NEW_RUN_TERMINAL, (_event, raw: unknown): TmOpenTerminalResult => {
    const request = validateTmNewRunTerminalRequest(raw)
    const project = loadWorkspace().projects.find(p => p.id === request.projectId)
    if (!project) throw new Error('Proje bulunamadı.')
    validateProjectPath(project.path, true)
    if (ptyManager.hasTerminal(request.terminalId)) throw new Error('Terminal zaten çalışıyor.')
    const cancel = queueTmCommand(request.terminalId)
    try {
      spawnTerminalFromRequest({
        id: request.terminalId,
        profile: 'claude',
        cwd: project.path,
        label: 'terminal_manager',
        projectName: project.name
      })
    } catch (error) {
      cancel()
      throw error
    }
    return { terminalId: request.terminalId, name: 'terminal_manager', profile: 'claude', cwd: project.path, projectId: project.id }
  })

  secureHandle(
    IPC_CHANNELS.TERMINAL_CREATE,
    (_event, rawRequest: unknown): CreateTerminalResult => {
      const request = validateCreateTerminalRequest(rawRequest)
      try {
        if (ptyManager.hasTerminal(request.id)) {
          if (tmViewerTerminals.has(request.id)) return { ok: true }
          if (!attentionByTerminal.has(request.id)) {
            attentionByTerminal.set(request.id, createAttentionContext())
          }
          terminalProfiles.set(request.id, request.profile)
          return { ok: true }
        }

        spawnTerminalFromRequest(request)
        return { ok: true }
      } catch (error) {
        const message = toErrorMessage(error, 'Terminal oluşturulamadı.')
        sendSpawnError(request.id, message)
        throw new Error(message)
      }
    }
  )

  secureHandle(IPC_CHANNELS.TERMINAL_ATTACH, (_event, rawRequest: unknown) => {
    const request = validateTerminalIdRequest(rawRequest)
    const reattach = pendingReattachTerminals.has(request.terminalId)
    if (reattach) {
      pendingReattachTerminals.delete(request.terminalId)
    }

    attachedTerminals.add(request.terminalId)
    return {
      data: stripRealBell(terminalOutputBuffers.get(request.terminalId) ?? ''),
      reattach
    }
  })

  secureHandle(IPC_CHANNELS.TERMINAL_DETACH, (_event, rawRequest: unknown): void => {
    const request = validateTerminalIdRequest(rawRequest)
    if (!attachedTerminals.delete(request.terminalId)) {
      return
    }

    if (ptyManager.hasTerminal(request.terminalId)) {
      pendingReattachTerminals.add(request.terminalId)
    }
  })

  secureHandle(IPC_CHANNELS.TERMINAL_WRITE, (_event, rawRequest: unknown): void => {
    const request = validateTerminalWriteRequest(rawRequest)
    try {
      ptyManager.write(request.terminalId, request.data)
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Terminal girdisi yazılamadı.'))
    }
  })

  secureHandle(IPC_CHANNELS.TERMINAL_RESIZE, (_event, rawRequest: unknown): void => {
    const request = validateTerminalResizeRequest(rawRequest)
    try {
      ptyManager.resize(request.terminalId, request.cols, request.rows, {
        force: request.force === true
      })
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Terminal boyutu değiştirilemedi.'))
    }
  })

  secureHandle(IPC_CHANNELS.TERMINAL_RENAME, (_event, rawRequest: unknown): void => {
    const request = validateTerminalRenameRequest(rawRequest)
    const current = terminalLabels.get(request.terminalId)
    if (!current && !ptyManager.hasTerminal(request.terminalId)) {
      return
    }
    terminalLabels.set(request.terminalId, { ...current, label: request.label })
    claudeTitleSync.setTitle(request.terminalId, request.label)
  })

  secureHandle(IPC_CHANNELS.TERMINAL_KILL, (_event, rawRequest: unknown): void => {
    const request = validateTerminalIdRequest(rawRequest)
    // PTY yoksa bile (crash sonrası) UI kapatabilsin; kill idempotent.
    try {
      ptyManager.kill(request.terminalId)
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Terminal kapatılamadı.'))
    } finally {
      tmViewerTerminals.delete(request.terminalId)
      attentionByTerminal.delete(request.terminalId)
      terminalProfiles.delete(request.terminalId)
      terminalLabels.delete(request.terminalId)
      claudeTitleSync.forget(request.terminalId)
      titleSpinning.delete(request.terminalId)
      toasts.clear(terminalToastKey(request.terminalId))
      updateDockBadge()
      if (focusedTerminalId === request.terminalId) {
        focusedTerminalId = null
      }
      attachedTerminals.delete(request.terminalId)
      pendingReattachTerminals.delete(request.terminalId)
      terminalOutputBuffers.delete(request.terminalId)
    }
  })

  secureHandle(IPC_CHANNELS.ATTENTION_RESET_SESSION, (): void => {
    resetAttentionSession()
  })

  secureHandle(
    IPC_CHANNELS.ATTENTION_DISMISS_TERMINALS,
    (_event, rawRequest: unknown): void => {
      const request = validateAttentionDismissRequest(rawRequest)
      dismissAttentionForTerminals(request.terminalIds)
    }
  )

  secureHandle(
    IPC_CHANNELS.TERMINAL_REPORT_FOCUS,
    (_event, rawRequest: unknown): void => {
      const request = validateTerminalIdRequest(rawRequest)
      const alreadyFocused = focusedTerminalId === request.terminalId
      focusedTerminalId = request.terminalId
      if (!attentionByTerminal.has(request.terminalId)) {
        return
      }
      // Aynı terminalde tekrarlayan mousedown soğumayı sıfırlamasın; yalnızca
      // ilk odak (veya rozeti temizlemek) focus olayı üretsin.
      if (alreadyFocused) {
        const current = attentionByTerminal.get(request.terminalId)
        if (current?.state === 'needsAttention') {
          handleAttentionEvent(request.terminalId, 'focus')
        }
        return
      }
      handleAttentionEvent(request.terminalId, 'focus')
    }
  )

  secureHandle(
    IPC_CHANNELS.TERMINAL_REPORT_BLUR,
    (_event, rawRequest: unknown): void => {
      const request = validateTerminalIdRequest(rawRequest)
      if (focusedTerminalId === request.terminalId) {
        focusedTerminalId = null
      }
    }
  )

  secureHandle(
    IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT,
    (_event, rawRequest: unknown): void => {
      const request = validateTerminalIdRequest(rawRequest)
      if (!attentionByTerminal.has(request.terminalId)) {
        return
      }
      handleAttentionEvent(request.terminalId, 'userInput')
    }
  )

  secureHandle(IPC_CHANNELS.WORKSPACE_LOAD, (): Workspace => {
    try {
      const workspace = loadWorkspace()
      syncMarkedUnreadToasts(workspace)
      return workspace
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Oturum yüklenemedi.'))
    }
  })

  secureHandle(IPC_CHANNELS.WORKSPACE_SAVE, (_event, rawWorkspace: unknown): void => {
    const workspace = validateWorkspace(rawWorkspace)
    try {
      saveWorkspace(workspace)
      syncMarkedUnreadToasts(workspace)
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Oturum kaydedilemedi.'))
    }
  })

  secureHandle(IPC_CHANNELS.SKILLS_INSTALL, async (event): Promise<string | null> => {
    const window = BrowserWindow.fromWebContents(event.sender)
    return window ? askAndInstallSkills(window) : null
  })

  secureHandle(IPC_CHANNELS.SLEEP_GET_STATE, () =>
    process.platform === 'win32' ? readWindowsSleepState(runCommand) : readSleepState()
  )

  secureHandle(IPC_CHANNELS.SLEEP_SET_DISABLED, (_event, rawDisabled: unknown) =>
    process.platform === 'win32'
      ? setWindowsSleepDisabled(
          validatePowerToggle(rawDisabled),
          runCommand,
          join(app.getPath('userData'), 'lid-settings.json')
        )
      : setSleepDisabled(validatePowerToggle(rawDisabled))
  )

  secureHandle(IPC_CHANNELS.DISPLAY_GET_AWAKE, () => displayAwake.isEnabled())

  secureHandle(IPC_CHANNELS.DISPLAY_SET_AWAKE, (_event, rawEnabled: unknown) =>
    displayAwake.setEnabled(validatePowerToggle(rawEnabled))
  )

  secureHandle(IPC_CHANNELS.PROJECT_ADD, async (): Promise<AddProjectResult> => {
    const parentWindow = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]

    const result = await dialog.showOpenDialog(parentWindow ?? undefined, {
      title: 'Proje klasörü seçin',
      properties: ['openDirectory']
    })

    if (result.canceled || result.filePaths.length === 0) {
      return { path: null }
    }

    const path = result.filePaths[0]
    return {
      path,
      name: basename(path)
    }
  })

  secureHandle(IPC_CHANNELS.PROJECT_CHECK_PATH, (_event, rawPath: unknown): boolean => {
    let path: string
    try {
      path = validateProjectPath(rawPath)
    } catch {
      return false
    }

    try {
      validateProjectPath(path, true)
      return true
    } catch {
      return false
    }
  })

  secureHandle(
    IPC_CHANNELS.PROJECT_REVEAL_IN_FOLDER,
    async (_event, rawPath: unknown): Promise<void> => {
      const path = validateProjectPath(rawPath, true)
      const errorMessage = await shell.openPath(path)
      if (errorMessage) {
        throw new Error(errorMessage)
      }
    }
  )

  secureHandle(IPC_CHANNELS.CLIPBOARD_READ, (): ClipboardReadResult => {
    let text = ''
    try {
      const raw = clipboard.readText()
      text = typeof raw === 'string' ? raw : ''
    } catch {
      text = ''
    }
    if (text.length > MAX_CLIPBOARD_TEXT_LENGTH) {
      text = text.slice(0, MAX_CLIPBOARD_TEXT_LENGTH)
    }

    let hasImage = false
    try {
      hasImage = clipboard.availableFormats().some((format) => format.startsWith('image/'))
    } catch {
      try {
        hasImage = !clipboard.readImage().isEmpty()
      } catch {
        hasImage = false
      }
    }

    return { text, hasImage }
  })

  secureHandle(IPC_CHANNELS.CLIPBOARD_WRITE, (_event, rawRequest: unknown): void => {
    const request = validateClipboardWriteRequest(rawRequest)
    try {
      clipboard.writeText(request.text)
    } catch (error) {
      throw new Error(toErrorMessage(error, 'Pano yazılamadı.'))
    }
  })
}
