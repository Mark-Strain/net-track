import { app, BrowserWindow, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { openSqliteDatabase } from './db/connection'
import { NetTrackRepository } from './db/repository'
import { registerIpcHandlers } from './ipc'

let mainWindow: BrowserWindow | null = null
const isDev = !app.isPackaged

if (isDev) {
  app.setPath('userData', join(app.getPath('appData'), `${app.getName()}-dev`))
}

function createWindow(): void {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const iconPath = join(__dirname, '../../build', iconFile)
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#020617',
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

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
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
      createWindow()
    }
  })

  app.whenReady().then(() => {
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

    registerIpcHandlers(repo, () => mainWindow)
    createWindow()

    // Optional smoke-test hook for automated verification
    if (isSmokeTest) {
      setTimeout(() => {
        app.quit()
      }, 1500)
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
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
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
