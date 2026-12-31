import { TM_IPC_CHANNELS, type TmBoardApi, type TmRunsSnapshot } from '../shared/tmBoard'
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC_CHANNELS,
  type AgentDeckAPI,
  type AttentionChangedEvent,
  type AttentionDismissRequest,
  type CreateTerminalRequest,
  type CreateTerminalResult,
  type FocusProjectEvent,
  type FocusTerminalEvent,
  type TerminalBellEvent,
  type TerminalReplyReadyEvent,
  type TerminalDataEvent,
  type TerminalExitEvent,
  type TerminalIdRequest,
  type TerminalRenameRequest,
  type TerminalResizeRequest,
  type TerminalSessionTitleEvent,
  type TerminalSpawnErrorEvent,
  type TerminalWriteRequest,
  type ClipboardWriteRequest
} from '../shared/ipc'
import type { Workspace } from '../shared/types'

const agentdeck: AgentDeckAPI = {
  getWindowVisibility: async () =>
    (await ipcRenderer.invoke(IPC_CHANNELS.WINDOW_GET_VISIBILITY)) === true,
  onWindowVisibility: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: unknown): void => {
      if (typeof payload === 'boolean') {
        callback(payload)
      }
    }
    ipcRenderer.on(IPC_CHANNELS.WINDOW_VISIBILITY, listener)
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_VISIBILITY, listener)
  },
  createTerminal: (request: CreateTerminalRequest): Promise<CreateTerminalResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_CREATE, request),

  writeTerminal: (request: TerminalWriteRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_WRITE, request),

  resizeTerminal: (request: TerminalResizeRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_RESIZE, request),

  killTerminal: (request: TerminalIdRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_KILL, request),

  renameTerminal: (request: TerminalRenameRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_RENAME, request),

  attachTerminal: (request: TerminalIdRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_ATTACH, request),

  detachTerminal: (request: TerminalIdRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_DETACH, request),

  reportTerminalFocus: (request: TerminalIdRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_REPORT_FOCUS, request),

  reportTerminalBlur: (request: TerminalIdRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_REPORT_BLUR, request),

  reportTerminalUserInput: (request: TerminalIdRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_REPORT_USER_INPUT, request),

  resetAttentionSession: (): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.ATTENTION_RESET_SESSION),

  dismissAttentionForTerminals: (request) =>
    ipcRenderer.invoke(IPC_CHANNELS.ATTENTION_DISMISS_TERMINALS, request),

  loadWorkspace: (): Promise<Workspace> => ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_LOAD),

  saveWorkspace: (workspace: Workspace): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.WORKSPACE_SAVE, workspace),

  addProject: () => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_ADD),

  checkProjectPath: (path: string): Promise<boolean> =>
    ipcRenderer.invoke(IPC_CHANNELS.PROJECT_CHECK_PATH, path),

  revealProjectInFolder: (path: string): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.PROJECT_REVEAL_IN_FOLDER, path),

  readClipboard: () => ipcRenderer.invoke(IPC_CHANNELS.CLIPBOARD_READ),

  writeClipboard: (request: ClipboardWriteRequest): Promise<void> =>
    ipcRenderer.invoke(IPC_CHANNELS.CLIPBOARD_WRITE, request),

  installSkills: () => ipcRenderer.invoke(IPC_CHANNELS.SKILLS_INSTALL),

  getSleepState: () => ipcRenderer.invoke(IPC_CHANNELS.SLEEP_GET_STATE),

  setSleepDisabled: (disabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.SLEEP_SET_DISABLED, disabled),

  getDisplayAwake: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_GET_AWAKE),

  setDisplayAwake: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.DISPLAY_SET_AWAKE, enabled),

  onTerminalData: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalDataEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_DATA, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_DATA, listener)
    }
  },

  onTerminalExit: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalExitEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_EXIT, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_EXIT, listener)
    }
  },

  onTerminalSpawnError: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalSpawnErrorEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_SPAWN_ERROR, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_SPAWN_ERROR, listener)
    }
  },

  onTerminalBell: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalBellEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_BELL, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_BELL, listener)
    }
  },

  onTerminalReplyReady: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalReplyReadyEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_REPLY_READY, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_REPLY_READY, listener)
    }
  },

  onTerminalSessionTitle: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: TerminalSessionTitleEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.TERMINAL_SESSION_TITLE, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_SESSION_TITLE, listener)
    }
  },

  onAttentionChanged: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: AttentionChangedEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.ATTENTION_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ATTENTION_CHANGED, listener)
    }
  },

  onFocusTerminal: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: FocusTerminalEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.FOCUS_TERMINAL, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.FOCUS_TERMINAL, listener)
    }
  },

  onFocusProject: (callback) => {
    const listener = (_event: IpcRendererEvent, payload: FocusProjectEvent): void => {
      callback(payload)
    }
    ipcRenderer.on(IPC_CHANNELS.FOCUS_PROJECT, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.FOCUS_PROJECT, listener)
    }
  }
}

contextBridge.exposeInMainWorld('agentdeck', agentdeck)

const tmBoard: TmBoardApi = {
  getRuns: () => ipcRenderer.invoke(TM_IPC_CHANNELS.GET_RUNS),
  openAgentTerminal: request => ipcRenderer.invoke(TM_IPC_CHANNELS.OPEN_AGENT_TERMINAL, request),
  newRunTerminal: request => ipcRenderer.invoke(TM_IPC_CHANNELS.NEW_RUN_TERMINAL, request),
  onRunsChanged: callback => {
    const listener = (_event: IpcRendererEvent, snapshot: TmRunsSnapshot): void => callback(snapshot)
    ipcRenderer.on(TM_IPC_CHANNELS.RUNS_CHANGED, listener)
    return () => ipcRenderer.removeListener(TM_IPC_CHANNELS.RUNS_CHANGED, listener)
  }
}
contextBridge.exposeInMainWorld('tmBoard', tmBoard)
