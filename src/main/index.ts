import { app, BrowserWindow, Menu, net, protocol, screen, session } from 'electron'
import { existsSync } from 'fs'
import { isAbsolute, join, relative, resolve } from 'path'
import { pathToFileURL } from 'url'
import { IPC_CHANNELS } from '../shared/ipc'
import { setUpSkillsOnLaunch } from './skillSetup'
import { displayAwake, focusFromSecondInstance, registerIpcHandlers, trustRenderer, tmBoardWatcher } from './ipc'

const APP_SCHEME = 'agentdeck'
const APP_HOST = 'bundle'

// Windows toast kimliği electron-builder appId ile aynı olmalı.
app.setAppUserModelId('com.agentdeck.app')

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true
    }
  }
])

function configureApplicationMenu(): void {
  // Windows/Linux: varsayılan File/Edit menüsünü kaldır; Alt ile geçici görünmesin.
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
  }
}

/** Dev: PNG on macOS, ICO on Windows. Packaged apps use the bundle/.exe icon. */
function resolveWindowIcon(): string | undefined {
  if (app.isPackaged) return undefined
  const pngPath = join(__dirname, '../../build/icon.png')
  const icoPath = join(__dirname, '../../build/icon.ico')
  if (process.platform === 'darwin') {
    if (existsSync(pngPath)) return pngPath
    return existsSync(icoPath) ? icoPath : undefined
  }
  return existsSync(icoPath) ? icoPath : undefined
}

function registerApplicationProtocol(): void {
  const rendererRoot = resolve(__dirname, '../renderer')

  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url)
    if (url.host !== APP_HOST) {
      return new Response('Not found', { status: 404 })
    }

    let pathname: string
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      return new Response('Bad request', { status: 400 })
    }

    const requestedPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
    const pathToServe = resolve(rendererRoot, requestedPath)
    const relativePath = relative(rendererRoot, pathToServe)
    const isSafe =
      relativePath !== '' && !relativePath.startsWith('..') && !isAbsolute(relativePath)

    if (!isSafe || !existsSync(pathToServe)) {
      return new Response('Not found', { status: 404 })
    }

    const fetched = net.fetch(pathToFileURL(pathToServe).toString())
    if (!pathToServe.toLowerCase().endsWith('.wav')) {
      return fetched
    }

    return fetched.then(async (response) => {
      const buffer = await response.arrayBuffer()
      return new Response(buffer, {
        status: response.status,
        headers: { 'Content-Type': 'audio/wav' }
      })
    })
  })
}

function configureSessionSecurity(): void {
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'notifications'
  })
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'notifications')
  })
  session.defaultSession.on('will-download', (event) => {
    event.preventDefault()
  })
}

function secureWindowNavigation(mainWindow: BrowserWindow): void {
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl !== mainWindow.webContents.getURL()) {
      event.preventDefault()
    }
  })
}

function createWindow(): void {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize

  const mainWindow = new BrowserWindow({
    width,
    height,
    show: false,
    title: 'AgentDeck',
    icon: resolveWindowIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false
    }
  })

  const sendVisibility = (): void => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        IPC_CHANNELS.WINDOW_VISIBILITY,
        mainWindow.isVisible() && !mainWindow.isMinimized()
      )
    }
  }
  mainWindow.on('show', sendVisibility)
  mainWindow.on('hide', sendVisibility)
  mainWindow.on('minimize', sendVisibility)
  mainWindow.on('restore', sendVisibility)
  trustRenderer(mainWindow.webContents)
  secureWindowNavigation(mainWindow)

  mainWindow.on('ready-to-show', () => {
    mainWindow.maximize()
    mainWindow.show()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`)
  }
}

// Tek örnek: macOS bildirim tıklaması aynı bundle ID'li başka bir .app kopyasını
// (ör. dist/ ve /Applications) başlatabilir; yeni oturum açmak yerine mevcut pencereye dön.
const hasInstanceLock = app.requestSingleInstanceLock()

if (!hasInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    focusFromSecondInstance()
  })

  app.whenReady().then(() => {
    configureApplicationMenu()
    registerApplicationProtocol()
    configureSessionSecurity()
    registerIpcHandlers()
    displayAwake.restore()
    tmBoardWatcher.start()
    createWindow()

    const window = BrowserWindow.getAllWindows()[0]
    if (window) {
      setUpSkillsOnLaunch(window).catch((error) => console.error('Skill kurulumu başarısız:', error))
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => tmBoardWatcher.stop())
