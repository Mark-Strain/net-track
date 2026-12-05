import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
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
import { promptWindowsHelloVerification } from './services/security'
import {
  AppSettings,
  CreateAccountInput,
  CreateMilestoneInput,
  CreatePropertyInput,
  ExportResult,
  ImportResult,
  SaveMonthlySnapshotInput,
  UpdateAccountInput,
  UpdateMilestoneInput,
  UpdatePropertyInput,
  UpsertSingleBalanceInput,
  UpsertTaxYearAllowanceInput
} from '../shared/types'

export function registerIpcHandlers(
  repo: NetTrackRepository,
  getMainWindow: () => BrowserWindow | null
): void {
  ipcMain.handle('nettrack:getState', () => repo.getState())

  ipcMain.handle('nettrack:createAccount', (_event, input: CreateAccountInput) =>
    repo.createAccount(input)
  )

  ipcMain.handle('nettrack:updateAccount', (_event, input: UpdateAccountInput) =>
    repo.updateAccount(input)
  )

  ipcMain.handle('nettrack:deleteAccount', (_event, id: string) => repo.deleteAccount(id))

  ipcMain.handle('nettrack:reorderAccounts', (_event, orderedIds: string[]) =>
    repo.reorderAccounts(orderedIds)
  )

  ipcMain.handle('nettrack:createProperty', (_event, input: CreatePropertyInput) =>
    repo.createProperty(input)
  )

  ipcMain.handle('nettrack:updateProperty', (_event, input: UpdatePropertyInput) =>
    repo.updateProperty(input)
  )

  ipcMain.handle('nettrack:deleteProperty', (_event, id: string) => repo.deleteProperty(id))

  ipcMain.handle('nettrack:reorderProperties', (_event, orderedIds: string[]) =>
    repo.reorderProperties(orderedIds)
  )

  ipcMain.handle('nettrack:saveMonthlySnapshot', (_event, input: SaveMonthlySnapshotInput) =>
    repo.saveMonthlySnapshot(input)
  )

  ipcMain.handle('nettrack:upsertSingleBalance', (_event, input: UpsertSingleBalanceInput) =>
    repo.upsertSingleBalance(input)
  )

  ipcMain.handle('nettrack:deleteMonthlySnapshot', (_event, month: string) =>
    repo.deleteMonthlySnapshot(month)
  )

  ipcMain.handle('nettrack:createMilestone', (_event, input: CreateMilestoneInput) =>
    repo.createMilestone(input)
  )

  ipcMain.handle('nettrack:updateMilestone', (_event, input: UpdateMilestoneInput) =>
    repo.updateMilestone(input)
  )

  ipcMain.handle('nettrack:deleteMilestone', (_event, id: string) => repo.deleteMilestone(id))

  ipcMain.handle('nettrack:upsertTaxYearAllowance', (_event, input: UpsertTaxYearAllowanceInput) =>
    repo.upsertTaxYearAllowance(input)
  )

  ipcMain.handle('nettrack:updateSettings', (_event, partial: Partial<AppSettings>) =>
    repo.updateSettings(partial)
  )

  ipcMain.handle('nettrack:chooseBackupFolder', async () => {
    const win = getMainWindow()
    const res = await dialog.showOpenDialog(win ?? undefined!, {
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
    const folder = repo.getEffectiveBackupDir()
    if (folder) {
      mkdirSync(folder, { recursive: true })
      await shell.openPath(folder)
    }
  })

  ipcMain.handle('nettrack:runAutoBackupNow', () => repo.runAutoBackupIfEnabled(true))

  ipcMain.handle('nettrack:setPinLock', (_event, pin: string, currentPin?: string) =>
    repo.setPinLock(pin, currentPin)
  )

  ipcMain.handle('nettrack:clearPinLock', (_event, currentPin: string) =>
    repo.clearPinLock(currentPin)
  )

  ipcMain.handle('nettrack:verifyPinLock', (_event, pin: string) => {
    const valid = repo.verifyPinLock(pin)
    return { valid, error: valid ? undefined : 'Incorrect PIN. Please try again.' }
  })

  ipcMain.handle('nettrack:verifyWindowsHello', async () => {
    return promptWindowsHelloVerification()
  })

  ipcMain.handle('nettrack:loadDemoData', () => {
    const demo = buildDemoDataset(new Date())
    return repo.replaceWithBackup(demo)
  })

  ipcMain.handle('nettrack:clearAllData', () => repo.clearAllData())

  ipcMain.handle('nettrack:openDataFolder', async () => {
    const folder = dirname(repo.getDatabasePath())
    await shell.openPath(folder)
  })

  ipcMain.handle('nettrack:exportJsonBackup', async (): Promise<ExportResult> => {
    try {
      const win = getMainWindow()
      const today = new Date().toISOString().slice(0, 10)
      const res = await dialog.showSaveDialog(win ?? undefined!, {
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
      const win = getMainWindow()
      const res = await dialog.showOpenDialog(win ?? undefined!, {
        title: 'Restore NetTrack JSON Backup',
        properties: ['openFile'],
        filters: [{ name: 'JSON Backup', extensions: ['json'] }]
      })
      if (res.canceled || res.filePaths.length === 0) {
        return { success: false, canceled: true }
      }
      const raw = readFileSync(res.filePaths[0], 'utf-8')
      const parsed = parseJsonBackup(raw)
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
        const win = getMainWindow()
        const today = new Date().toISOString().slice(0, 10)
        const suffix = mode === 'wide' ? 'matrix' : 'ledger'
        const res = await dialog.showSaveDialog(win ?? undefined!, {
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
      const win = getMainWindow()
      const res = await dialog.showSaveDialog(win ?? undefined!, {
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
      const win = getMainWindow()
      const res = await dialog.showOpenDialog(win ?? undefined!, {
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
