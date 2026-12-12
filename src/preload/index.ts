import { contextBridge, ipcRenderer } from 'electron'
import {
  AppSettings,
  CreateAccountInput,
  CreateMilestoneInput,
  CreatePropertyInput,
  NetTrackApi,
  SaveMonthlySnapshotInput,
  UpdateAccountInput,
  UpdateMilestoneInput,
  UpdatePropertyInput,
  UpsertSingleBalanceInput,
  UpsertTaxYearAllowanceInput
} from '../shared/types'

const api: NetTrackApi = {
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('nettrack:getAppVersion'),
  getLockStatus: () => ipcRenderer.invoke('nettrack:getLockStatus'),
  lockApp: () => ipcRenderer.invoke('nettrack:lockApp'),
  getState: () => ipcRenderer.invoke('nettrack:getState'),
  createAccount: (input: CreateAccountInput) =>
    ipcRenderer.invoke('nettrack:createAccount', input),
  updateAccount: (input: UpdateAccountInput) =>
    ipcRenderer.invoke('nettrack:updateAccount', input),
  deleteAccount: (id: string) => ipcRenderer.invoke('nettrack:deleteAccount', id),
  reorderAccounts: (orderedIds: string[]) =>
    ipcRenderer.invoke('nettrack:reorderAccounts', orderedIds),
  createProperty: (input: CreatePropertyInput) =>
    ipcRenderer.invoke('nettrack:createProperty', input),
  updateProperty: (input: UpdatePropertyInput) =>
    ipcRenderer.invoke('nettrack:updateProperty', input),
  deleteProperty: (id: string) => ipcRenderer.invoke('nettrack:deleteProperty', id),
  reorderProperties: (orderedIds: string[]) =>
    ipcRenderer.invoke('nettrack:reorderProperties', orderedIds),
  saveMonthlySnapshot: (input: SaveMonthlySnapshotInput) =>
    ipcRenderer.invoke('nettrack:saveMonthlySnapshot', input),
  upsertSingleBalance: (input: UpsertSingleBalanceInput) =>
    ipcRenderer.invoke('nettrack:upsertSingleBalance', input),
  deleteMonthlySnapshot: (month: string) =>
    ipcRenderer.invoke('nettrack:deleteMonthlySnapshot', month),
  createMilestone: (input: CreateMilestoneInput) =>
    ipcRenderer.invoke('nettrack:createMilestone', input),
  updateMilestone: (input: UpdateMilestoneInput) =>
    ipcRenderer.invoke('nettrack:updateMilestone', input),
  deleteMilestone: (id: string) => ipcRenderer.invoke('nettrack:deleteMilestone', id),
  upsertTaxYearAllowance: (input: UpsertTaxYearAllowanceInput) =>
    ipcRenderer.invoke('nettrack:upsertTaxYearAllowance', input),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('nettrack:updateSettings', partial),
  chooseBackupFolder: () => ipcRenderer.invoke('nettrack:chooseBackupFolder'),
  openBackupFolder: () => ipcRenderer.invoke('nettrack:openBackupFolder'),
  runAutoBackupNow: () => ipcRenderer.invoke('nettrack:runAutoBackupNow'),
  setPinLock: (pin: string, currentPin?: string) =>
    ipcRenderer.invoke('nettrack:setPinLock', pin, currentPin),
  clearPinLock: (currentPin: string) =>
    ipcRenderer.invoke('nettrack:clearPinLock', currentPin),
  verifyPinLock: (pin: string) => ipcRenderer.invoke('nettrack:verifyPinLock', pin),
  verifyWindowsHello: () => ipcRenderer.invoke('nettrack:verifyWindowsHello'),
  exportJsonBackup: () => ipcRenderer.invoke('nettrack:exportJsonBackup'),
  importJsonBackup: () => ipcRenderer.invoke('nettrack:importJsonBackup'),
  exportCsv: (mode: 'wide' | 'long') => ipcRenderer.invoke('nettrack:exportCsv', mode),
  importCsv: () => ipcRenderer.invoke('nettrack:importCsv'),
  exportCsvTemplate: () => ipcRenderer.invoke('nettrack:exportCsvTemplate'),
  loadDemoData: () => ipcRenderer.invoke('nettrack:loadDemoData'),
  clearAllData: () => ipcRenderer.invoke('nettrack:clearAllData'),
  openDataFolder: () => ipcRenderer.invoke('nettrack:openDataFolder')
}

contextBridge.exposeInMainWorld('api', api)
