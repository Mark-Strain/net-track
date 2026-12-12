import { app, BrowserWindow, dialog, shell } from 'electron'
import { existsSync } from 'fs'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { openSqliteDatabase } from './db/connection'
import { NetTrackRepository } from './db/repository'
import { registerIpcHandlers } from './ipc'

let mainWindow: BrowserWindow | null = null
let getInitialTheme: () => 'dark' | 'light' = () => 'dark'
const isDev = !app.isPackaged

if (isDev) {
  app.setPath('userData', join(app.getPath('appData'), `${app.getName()}-dev`))
}

function createWindow(initialTheme: 'dark' | 'light' = 'dark'): void {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const iconPath = join(__dirname, '../../build', iconFile)
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: initialTheme === 'light' ? '#f8fafc' : '#020617',
    title: isDev
      ? 'NetTrack (Dev) — Monthly £ Net Worth Tracker'
      : 'NetTrack — Monthly £ Net Worth Tracker',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      const parsed = new URL(details.url)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(details.url)
      }
    } catch {
      // Ignore malformed URLs
    }
    return { action: 'deny' }
  })

  const rendererHtmlPath = resolve(join(__dirname, '../renderer/index.html'))
  const allowedDevOrigin = process.env['ELECTRON_RENDERER_URL']
    ? (() => {
        try {
          return new URL(process.env['ELECTRON_RENDERER_URL']).origin
        } catch {
          return null
        }
      })()
    : null

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const parsed = new URL(navigationUrl)
      if (allowedDevOrigin && parsed.origin === allowedDevOrigin) {
        return
      }
      if (parsed.protocol === 'file:') {
        const cleanUrl = new URL(parsed.href)
        cleanUrl.search = ''
        cleanUrl.hash = ''
        const targetPath = resolve(fileURLToPath(cleanUrl))
        const matchesRenderer =
          process.platform === 'win32'
            ? targetPath.toLowerCase() === rendererHtmlPath.toLowerCase()
            : targetPath === rendererHtmlPath
        if (matchesRenderer) {
          return
        }
      }
    } catch {
      // Fall through and prevent navigation on malformed URLs
    }
    event.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(rendererHtmlPath)
  }
}

const isSmokeTest = process.env['NETTRACK_SMOKE_TEST'] === '1'
const gotTheLock = isSmokeTest ? true : app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    } else if (app.isReady()) {
      createWindow(getInitialTheme())
    }
  })

  app.whenReady()
    .then(() => {
      if (process.platform === 'win32') {
        app.setAppUserModelId(isDev ? 'com.nettrack.desktop.dev' : 'com.nettrack.desktop')
      }

      if (process.platform === 'darwin' && isDev && app.dock) {
        const dockIconPath = join(__dirname, '../../build/icon.png')
        if (existsSync(dockIconPath)) {
          try {
            app.dock.setIcon(dockIconPath)
          } catch {
            // Ignore dock icon errors in dev
          }
        }
      }

      const customDbPath = process.env['NETTRACK_DB_PATH']
      const dbPath = customDbPath || join(app.getPath('userData'), 'net-track.sqlite')
      const db = openSqliteDatabase(dbPath)
      const repo = new NetTrackRepository(db, dbPath)

      getInitialTheme = () => {
        try {
          return repo.getSettings().theme
        } catch {
          return 'dark'
        }
      }

      registerIpcHandlers(repo, () => mainWindow)
      createWindow(getInitialTheme())

      // Optional smoke-test hook for automated verification
      if (isSmokeTest) {
        setTimeout(() => {
          app.quit()
        }, 1500)
      }

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow(getInitialTheme())
      })

      app.on('before-quit', () => {
        try {
          repo.flushPendingAutoBackupSync()
        } catch {
          // ignore backup flush errors during shutdown
        }
        try {
          db.close()
        } catch {
          // ignore if already closed
        }
      })
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      dialog.showErrorBox(
        'NetTrack Failed to Start',
        `NetTrack encountered an error while starting up and must close.\n\n${message}`
      )
      app.quit()
    })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
