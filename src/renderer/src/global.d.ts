import type { TmBoardApi } from '../../shared/tmBoard'

export type TerminalProfile =
  | 'grok'
  | 'shell'
  | 'claude'
  | 'cursor'
  | 'codex'
  | 'antigravity'
  | 'opencode'
  | 'custom'

export type AttentionState = 'idle' | 'busy' | 'needsAttention'

export interface SavedCommand {
  id: string
  label: string
  command: string
}

export interface Terminal {
  id: string
  name: string
  profile: TerminalProfile
  command?: string
  cwd: string
  order: number
  /** Board'un açtığı salt-okunur ajan sekmesi: çalışma alanına hiç kaydedilmez. */
  ephemeral?: boolean
}

export interface Notebook {
  id: string
  name: string
  content: string
  order: number
}

export interface Project {
  id: string
  name: string
  path: string
  terminals: Terminal[]
  savedCommands: SavedCommand[]
  pinned?: boolean
  /** true ise üst çubukta değil, "Diğer" rafında tutulur */
  other?: boolean
  /** Kullanıcı elle "okunmadı" işaretledi; proje açılınca kalkar */
  markedUnread?: boolean
  notes?: string
  notebooks?: Notebook[]
}

export interface Workspace {
  schemaVersion: number
  projects: Project[]
  activeProjectId: string
  globalNotes?: string
  globalNotebooks?: Notebook[]
  notesPanelOpen?: boolean
}

export interface CreateTerminalRequest {
  id: string
  profile: TerminalProfile
  cwd: string
  command?: string
  label?: string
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

export interface TerminalReplyReadyEvent {
  terminalId: string
}

export interface TerminalBellEvent {
  terminalId: string
}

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

export interface FocusTerminalEvent {
  terminalId: string
}

export interface FocusProjectEvent {
  projectId: string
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

export interface AgentDeckBridge {
  getWindowVisibility: () => Promise<boolean>
  onWindowVisibility: (callback: (visible: boolean) => void) => Unsubscribe
  createTerminal: (request: CreateTerminalRequest) => Promise<CreateTerminalResult>
  writeTerminal: (request: TerminalWriteRequest) => Promise<void>
  resizeTerminal: (request: TerminalResizeRequest) => Promise<void>
  killTerminal: (request: TerminalIdRequest) => Promise<void>
  renameTerminal: (request: TerminalRenameRequest) => Promise<void>
  attachTerminal: (request: TerminalIdRequest) => Promise<{ data: string; reattach: boolean }>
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

declare module '*.wav?url' {
  const src: string
  export default src
}

declare global {
  interface Window {
    agentdeck: AgentDeckBridge
    tmBoard: TmBoardApi
  }
}

export {}
