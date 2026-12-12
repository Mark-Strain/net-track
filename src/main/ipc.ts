import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue
} from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname } from 'path'
import { NetTrackRepository } from './db/repository'
import { buildDemoDataset } from './services/demoData'
import {
  generateCsvTemplate,
  parseCsvImport,
  parseJsonBackup,
  serializeStateToCsv,
  serializeStateToJson
} from './services/importExport'
import {
  getBiometricProvider,
  promptWindowsHelloVerification
} from './services/security'
import {
  AppSettings,
  CreateAccountInput,
  CreateMilestoneInput,
  CreatePropertyInput,
  ExportResult,
  ImportResult,
  LockStatusPayload,
  SaveMonthlySnapshotInput,
  UpdateAccountInput,
  UpdateMilestoneInput,
  UpdatePropertyInput,
  UpsertSingleBalanceInput,
  UpsertTaxYearAllowanceInput
} from '../shared/types'

function getLocalIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function showOpenDialogSafe(
  win: BrowserWindow | null,
  options: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  if (win && !win.isDestroyed()) {
    return dialog.showOpenDialog(win, options)
  }
  return dialog.showOpenDialog(options)
}

function showSaveDialogSafe(
  win: BrowserWindow | null,
  options: SaveDialogOptions
): Promise<SaveDialogReturnValue> {
  if (win && !win.isDestroyed()) {
    return dialog.showSaveDialog(win, options)
  }
  return dialog.showSaveDialog(options)
}

export function registerIpcHandlers(
  repo: NetTrackRepository,
  getMainWindow: () => BrowserWindow | null
): void {
  let isSessionLocked = repo.getSettings().hasPinLock
  let failedPinAttempts = 0
  let pinLockoutUntil = 0

  const assertUnlocked = () => {
    if (isSessionLocked && repo.getSettings().hasPinLock) {
      throw new Error('NetTrack is locked.')
    }
  }

  ipcMain.handle('nettrack:getAppVersion', () => app.getVersion())

  ipcMain.handle('nettrack:getLockStatus', (): LockStatusPayload => {
    const settings = repo.getSettings()
    if (!settings.hasPinLock) {
      isSessionLocked = false
    }
    const biometricProvider = getBiometricProvider()
    return {
      isLocked: isSessionLocked && settings.hasPinLock,
      hasPinLock: settings.hasPinLock,
      windowsHelloAvailable: biometricProvider !== null,
      windowsHelloEnabled: settings.windowsHelloEnabled,
      biometricProvider,
      theme: settings.theme
    }
  })

  ipcMain.handle('nettrack:lockApp', () => {
    if (repo.getSettings().hasPinLock) {
      isSessionLocked = true
    }
  })

  ipcMain.handle('nettrack:getState', () => {
    assertUnlocked()
    return repo.getState()
  })

  ipcMain.handle('nettrack:createAccount', (_event, input: CreateAccountInput) => {
    assertUnlocked()
    return repo.createAccount(input)
  })

  ipcMain.handle('nettrack:updateAccount', (_event, input: UpdateAccountInput) => {
    assertUnlocked()
    return repo.updateAccount(input)
  })

  ipcMain.handle('nettrack:deleteAccount', (_event, id: string) => {
    assertUnlocked()
    return repo.deleteAccount(id)
  })

  ipcMain.handle('nettrack:reorderAccounts', (_event, orderedIds: string[]) => {
    assertUnlocked()
    return repo.reorderAccounts(orderedIds)
  })

  ipcMain.handle('nettrack:createProperty', (_event, input: CreatePropertyInput) => {
    assertUnlocked()
    return repo.createProperty(input)
  })

  ipcMain.handle('nettrack:updateProperty', (_event, input: UpdatePropertyInput) => {
    assertUnlocked()
    return repo.updateProperty(input)
  })

  ipcMain.handle('nettrack:deleteProperty', (_event, id: string) => {
    assertUnlocked()
    return repo.deleteProperty(id)
  })

  ipcMain.handle('nettrack:reorderProperties', (_event, orderedIds: string[]) => {
    assertUnlocked()
    return repo.reorderProperties(orderedIds)
  })

  ipcMain.handle('nettrack:saveMonthlySnapshot', (_event, input: SaveMonthlySnapshotInput) => {
    assertUnlocked()
    return repo.saveMonthlySnapshot(input)
  })

  ipcMain.handle('nettrack:upsertSingleBalance', (_event, input: UpsertSingleBalanceInput) => {
    assertUnlocked()
    return repo.upsertSingleBalance(input)
  })

  ipcMain.handle('nettrack:deleteMonthlySnapshot', (_event, month: string) => {
    assertUnlocked()
    return repo.deleteMonthlySnapshot(month)
  })

  ipcMain.handle('nettrack:createMilestone', (_event, input: CreateMilestoneInput) => {
    assertUnlocked()
    return repo.createMilestone(input)
  })

  ipcMain.handle('nettrack:updateMilestone', (_event, input: UpdateMilestoneInput) => {
    assertUnlocked()
    return repo.updateMilestone(input)
  })

  ipcMain.handle('nettrack:deleteMilestone', (_event, id: string) => {
    assertUnlocked()
    return repo.deleteMilestone(id)
  })

  ipcMain.handle('nettrack:upsertTaxYearAllowance', (_event, input: UpsertTaxYearAllowanceInput) => {
    assertUnlocked()
    return repo.upsertTaxYearAllowance(input)
  })

  ipcMain.handle('nettrack:updateSettings', (_event, partial: Partial<AppSettings>) => {
    assertUnlocked()
    return repo.updateSettings(partial)
  })

  ipcMain.handle('nettrack:chooseBackupFolder', async () => {
    assertUnlocked()
    const win = getMainWindow()
    const res = await showOpenDialogSafe(win, {
      title: 'Choose Automatic Rolling Backup Folder',
      defaultPath: repo.getEffectiveBackupDir() || undefined,
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true }
    }
    const folderPath = res.filePaths[0]
    const state = repo.updateSettings({
      autoBackupDir: folderPath,
      autoBackupEnabled: true
    })
    return { canceled: false, folderPath, state }
  })

  ipcMain.handle('nettrack:openBackupFolder', async () => {
    assertUnlocked()
    const folder = repo.getEffectiveBackupDir()
    if (folder) {
      mkdirSync(folder, { recursive: true })
      await shell.openPath(folder)
    }
  })

  ipcMain.handle('nettrack:runAutoBackupNow', () => {
    assertUnlocked()
    return repo.runAutoBackupIfEnabled(true)
  })

  ipcMain.handle('nettrack:setPinLock', async (_event, pin: string, currentPin?: string) => {
    assertUnlocked()
    return repo.setPinLock(pin, currentPin)
  })

  ipcMain.handle('nettrack:clearPinLock', async (_event, currentPin: string) => {
    assertUnlocked()
    const res = await repo.clearPinLock(currentPin)
    if (res.success) {
      isSessionLocked = false
      failedPinAttempts = 0
      pinLockoutUntil = 0
    }
    return res
  })

  ipcMain.handle('nettrack:verifyPinLock', async (_event, pin: string) => {
    const now = Date.now()
    if (now < pinLockoutUntil) {
      const waitSecs = Math.max(1, Math.ceil((pinLockoutUntil - now) / 1000))
      return {
        valid: false,
        error: `Too many incorrect PIN attempts. Try again in ${waitSecs} seconds.`
      }
    }

    const valid = await repo.verifyPinLock(pin)
    if (valid) {
      isSessionLocked = false
      failedPinAttempts = 0
      pinLockoutUntil = 0
      return { valid: true }
    }

    failedPinAttempts += 1
    if (failedPinAttempts >= 5) {
      const lockoutSeconds = failedPinAttempts >= 10 ? 60 : 30
      pinLockoutUntil = Date.now() + lockoutSeconds * 1000
      return {
        valid: false,
        error: `Too many incorrect PIN attempts. Try again in ${lockoutSeconds} seconds.`
      }
    }

    return { valid: false, error: 'Incorrect PIN. Please try again.' }
  })

  ipcMain.handle('nettrack:verifyWindowsHello', async () => {
    const settings = repo.getSettings()
    if (!settings.hasPinLock || !settings.windowsHelloEnabled) {
      return { verified: false, error: 'Biometric unlock is not enabled.' }
    }
    const res = await promptWindowsHelloVerification()
    if (res.verified) {
      isSessionLocked = false
      failedPinAttempts = 0
      pinLockoutUntil = 0
    }
    return res
  })

  ipcMain.handle('nettrack:loadDemoData', () => {
    assertUnlocked()
    const demo = buildDemoDataset(new Date())
    return repo.replaceWithBackup(demo)
  })

  ipcMain.handle('nettrack:clearAllData', () => {
    assertUnlocked()
    return repo.clearAllData()
  })

  ipcMain.handle('nettrack:openDataFolder', async () => {
    assertUnlocked()
    const folder = dirname(repo.getDatabasePath())
    await shell.openPath(folder)
  })

  ipcMain.handle('nettrack:exportJsonBackup', async (): Promise<ExportResult> => {
    try {
      assertUnlocked()
      const win = getMainWindow()
      const today = getLocalIsoDate()
      const res = await showSaveDialogSafe(win, {
        title: 'Export NetTrack JSON Backup',
        defaultPath: `net-track-backup-${today}.json`,
        filters: [{ name: 'JSON Backup', extensions: ['json'] }]
      })
      if (res.canceled || !res.filePath) {
        return { success: false, canceled: true }
      }
      const json = serializeStateToJson(repo.getState())
      writeFileSync(res.filePath, json, 'utf-8')
      return { success: true, filePath: res.filePath }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle('nettrack:importJsonBackup', async (): Promise<ImportResult> => {
    try {
      assertUnlocked()
      const win = getMainWindow()
      const res = await showOpenDialogSafe(win, {
        title: 'Restore NetTrack JSON Backup',
        properties: ['openFile'],
        filters: [{ name: 'JSON Backup', extensions: ['json'] }]
      })
      if (res.canceled || res.filePaths.length === 0) {
        return { success: false, canceled: true }
      }
      const raw = readFileSync(res.filePaths[0], 'utf-8')
      const parsed = parseJsonBackup(raw)
      try {
        repo.createPreRestoreSafetyBackup()
      } catch {
        // Ignore pre-restore safety backup errors so explicit restore is never blocked
      }
      const state = repo.replaceWithBackup(parsed)
      return {
        success: true,
        importedAccounts: parsed.accounts.length,
        importedMonths: parsed.snapshots.length,
        importedBalances: parsed.balances.length,
        state
      }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle(
    'nettrack:exportCsv',
    async (_event, mode: 'wide' | 'long'): Promise<ExportResult> => {
      try {
        assertUnlocked()
        const win = getMainWindow()
        const today = getLocalIsoDate()
        const suffix = mode === 'wide' ? 'matrix' : 'ledger'
        const res = await showSaveDialogSafe(win, {
          title: 'Export NetTrack CSV',
          defaultPath: `net-track-${suffix}-${today}.csv`,
          filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }]
        })
        if (res.canceled || !res.filePath) {
          return { success: false, canceled: true }
        }
        const csv = serializeStateToCsv(repo.getState(), mode)
        writeFileSync(res.filePath, csv, 'utf-8')
        return { success: true, filePath: res.filePath }
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle('nettrack:exportCsvTemplate', async (): Promise<ExportResult> => {
    try {
      assertUnlocked()
      const win = getMainWindow()
      const res = await showSaveDialogSafe(win, {
        title: 'Save CSV Import Template',
        defaultPath: 'net-track-import-template.csv',
        filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }]
      })
      if (res.canceled || !res.filePath) {
        return { success: false, canceled: true }
      }
      writeFileSync(res.filePath, generateCsvTemplate(), 'utf-8')
      return { success: true, filePath: res.filePath }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })

  ipcMain.handle('nettrack:importCsv', async (): Promise<ImportResult> => {
    try {
      assertUnlocked()
      const win = getMainWindow()
      const res = await showOpenDialogSafe(win, {
        title: 'Import Balances from CSV',
        properties: ['openFile'],
        filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }]
      })
      if (res.canceled || res.filePaths.length === 0) {
        return { success: false, canceled: true }
      }
      const raw = readFileSync(res.filePaths[0], 'utf-8')
      const merged = parseCsvImport(raw, repo.getState())
      const state = repo.replaceWithBackup({
        accounts: merged.accounts,
        properties: repo.listProperties(),
        snapshots: merged.snapshots,
        balances: merged.balances,
        milestones: repo.listMilestones(),
        taxYearAllowances: repo.listTaxYearAllowances()
      })
      repo.scheduleAutoBackup(state)
      return {
        success: true,
        importedAccounts: merged.importedAccounts,
        importedMonths: merged.importedMonths,
        importedBalances: merged.importedBalances,
        state
      }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err)
      }
    }
  })
}
