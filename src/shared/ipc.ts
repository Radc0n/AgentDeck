import type { TerminalProfile, Workspace } from './types'

export type AttentionState = 'idle' | 'busy' | 'needsAttention'

export const IPC_CHANNELS = {
  WINDOW_VISIBILITY: 'agentdeck:window:visibility',
  WINDOW_GET_VISIBILITY: 'agentdeck:window:getVisibility',
  TERMINAL_CREATE: 'agentdeck:terminal:create',
  TERMINAL_WRITE: 'agentdeck:terminal:write',
  TERMINAL_RESIZE: 'agentdeck:terminal:resize',
  TERMINAL_KILL: 'agentdeck:terminal:kill',
  TERMINAL_RENAME: 'agentdeck:terminal:rename',
  TERMINAL_REPORT_FOCUS: 'agentdeck:terminal:reportFocus',
  TERMINAL_REPORT_BLUR: 'agentdeck:terminal:reportBlur',
  TERMINAL_REPORT_USER_INPUT: 'agentdeck:terminal:reportUserInput',
  WORKSPACE_LOAD: 'agentdeck:workspace:load',
  WORKSPACE_SAVE: 'agentdeck:workspace:save',
  PROJECT_ADD: 'agentdeck:project:add',
  TERMINAL_DATA: 'agentdeck:terminal:data',
  TERMINAL_ATTACH: 'agentdeck:terminal:attach',
  TERMINAL_DETACH: 'agentdeck:terminal:detach',
  TERMINAL_EXIT: 'agentdeck:terminal:exit',
  TERMINAL_SPAWN_ERROR: 'agentdeck:terminal:spawnError',
  TERMINAL_BELL: 'agentdeck:terminal:bell',
  TERMINAL_REPLY_READY: 'agentdeck:terminal:reply-ready',
  TERMINAL_SESSION_TITLE: 'agentdeck:terminal:sessionTitle',
  ATTENTION_CHANGED: 'agentdeck:attention:changed',
  FOCUS_TERMINAL: 'agentdeck:terminal:focus',
  FOCUS_PROJECT: 'agentdeck:project:focus',
  ATTENTION_RESET_SESSION: 'agentdeck:attention:resetSession',
  ATTENTION_DISMISS_TERMINALS: 'agentdeck:attention:dismissTerminals',
  PROJECT_CHECK_PATH: 'agentdeck:project:checkPath',
  PROJECT_REVEAL_IN_FOLDER: 'agentdeck:project:revealInFolder',
  CLIPBOARD_READ: 'agentdeck:clipboard:read',
  CLIPBOARD_WRITE: 'agentdeck:clipboard:write',
  SKILLS_INSTALL: 'skills:install',
  SLEEP_GET_STATE: 'agentdeck:sleep:getState',
  SLEEP_SET_DISABLED: 'agentdeck:sleep:setDisabled',
  DISPLAY_GET_AWAKE: 'agentdeck:display:getAwake',
  DISPLAY_SET_AWAKE: 'agentdeck:display:setAwake'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export interface CreateTerminalRequest {
  id: string
  profile: TerminalProfile
  cwd: string
  command?: string
  /** Bildirimde gösterilecek sekme adı (ör. "Claude 2"). */
  label?: string
  /** Bildirimde gösterilecek proje adı. */
  projectName?: string
}

export interface CreateTerminalResult {
  ok: true
}

export interface TerminalWriteRequest {
  terminalId: string
  data: string
}

export interface TerminalResizeRequest {
  terminalId: string
  cols: number
  rows: number
  force?: boolean
}

export interface TerminalIdRequest {
  terminalId: string
}

export interface TerminalRenameRequest {
  terminalId: string
  /** Sekmenin yeni adı; bildirimlerde de bu ad gösterilir. */
  label: string
}

export interface TerminalDataEvent {
  terminalId: string
  data: string
}

export interface TerminalExitEvent {
  terminalId: string
  exitCode: number
  signal?: number
}

export interface AttentionChangedEvent {
  terminalId: string
  state: AttentionState
}

export interface FocusTerminalEvent {
  terminalId: string
}

export interface FocusProjectEvent {
  projectId: string
}

/** Ajan turunu bitirdi ya da onay istedi; kullanıcı terminale bakıyor olsa da gönderilir. */
export interface TerminalReplyReadyEvent {
  terminalId: string
}

export interface TerminalBellEvent {
  terminalId: string
}

/** Claude'da `/rename` ile verilen oturum adı */
export interface TerminalSessionTitleEvent {
  terminalId: string
  title: string
}

export interface TerminalSpawnErrorEvent {
  terminalId: string
  message: string
}

export interface AddProjectResult {
  path: string | null
  name?: string
}

export type Unsubscribe = () => void

export interface TerminalAttachResult {
  data: string
  reattach: boolean
}

export interface AttentionDismissRequest {
  terminalIds: string[]
}

export interface ClipboardWriteRequest {
  text: string
}

export interface ClipboardReadResult {
  text: string
  hasImage: boolean
}

export interface SleepState {
  /** Yalnızca macOS'ta true. */
  supported: boolean
  /** true: Mac kapak kapalıyken de uyumuyor. */
  sleepDisabled: boolean
}

export interface SetSleepDisabledResult extends SleepState {
  /** Ayar değişmediyse kullanıcıya gösterilecek açıklama. */
  error?: string
}

export interface AgentDeckAPI {
  getWindowVisibility: () => Promise<boolean>
  onWindowVisibility: (callback: (visible: boolean) => void) => Unsubscribe
  createTerminal: (request: CreateTerminalRequest) => Promise<CreateTerminalResult>
  writeTerminal: (request: TerminalWriteRequest) => Promise<void>
  resizeTerminal: (request: TerminalResizeRequest) => Promise<void>
  killTerminal: (request: TerminalIdRequest) => Promise<void>
  renameTerminal: (request: TerminalRenameRequest) => Promise<void>
  attachTerminal: (request: TerminalIdRequest) => Promise<TerminalAttachResult>
  detachTerminal: (request: TerminalIdRequest) => Promise<void>
  reportTerminalFocus: (request: TerminalIdRequest) => Promise<void>
  reportTerminalBlur: (request: TerminalIdRequest) => Promise<void>
  reportTerminalUserInput: (request: TerminalIdRequest) => Promise<void>
  resetAttentionSession: () => Promise<void>
  dismissAttentionForTerminals: (request: AttentionDismissRequest) => Promise<void>
  loadWorkspace: () => Promise<Workspace>
  saveWorkspace: (workspace: Workspace) => Promise<void>
  addProject: () => Promise<AddProjectResult>
  checkProjectPath: (path: string) => Promise<boolean>
  revealProjectInFolder: (path: string) => Promise<void>
  readClipboard: () => Promise<ClipboardReadResult>
  writeClipboard: (request: ClipboardWriteRequest) => Promise<void>
  installSkills: () => Promise<string | null>
  getSleepState: () => Promise<SleepState>
  setSleepDisabled: (disabled: boolean) => Promise<SetSleepDisabledResult>
  getDisplayAwake: () => Promise<boolean>
  setDisplayAwake: (enabled: boolean) => Promise<boolean>
  onTerminalData: (callback: (event: TerminalDataEvent) => void) => Unsubscribe
  onTerminalExit: (callback: (event: TerminalExitEvent) => void) => Unsubscribe
  onTerminalSpawnError: (callback: (event: TerminalSpawnErrorEvent) => void) => Unsubscribe
  onTerminalBell: (callback: (event: TerminalBellEvent) => void) => Unsubscribe
  onTerminalReplyReady: (callback: (event: TerminalReplyReadyEvent) => void) => Unsubscribe
  onTerminalSessionTitle: (callback: (event: TerminalSessionTitleEvent) => void) => Unsubscribe
  onAttentionChanged: (callback: (event: AttentionChangedEvent) => void) => Unsubscribe
  onFocusTerminal: (callback: (event: FocusTerminalEvent) => void) => Unsubscribe
  onFocusProject: (callback: (event: FocusProjectEvent) => void) => Unsubscribe
}
