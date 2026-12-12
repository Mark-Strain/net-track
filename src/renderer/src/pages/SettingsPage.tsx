import React, { useEffect, useState } from 'react'
import {
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
  HardDriveDownload,
  Lock,
  Fingerprint,
  ShieldCheck
} from 'lucide-react'
import { AppSettings, AppStatePayload, BiometricProvider } from '@shared/types'
import { parseGBPToPence, penceToInputString } from '@shared/currency'

interface SettingsPageProps {
  dbPath: string
  defaultBackupDir: string
  windowsHelloAvailable: boolean
  biometricProvider: BiometricProvider
  settings: AppSettings
  appVersion?: string
  accountCount: number
  snapshotCount: number
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>
  onStateUpdated: (next: AppStatePayload) => void
  onStateReplaced: () => Promise<void>
  onLoadDemoData: () => Promise<void>
  onClearAllData: () => Promise<void>
  onLockNow: () => void
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  dbPath,
  defaultBackupDir,
  windowsHelloAvailable,
  biometricProvider,
  settings,
  appVersion,
  accountCount,
  snapshotCount,
  onUpdateSettings,
  onStateUpdated,
  onStateReplaced,
  onLoadDemoData,
  onClearAllData,
  onLockNow
}) => {
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmDemo, setConfirmDemo] = useState(false)
  const [confirmRestoreJson, setConfirmRestoreJson] = useState(false)
  const [essentialExpensesInput, setEssentialExpensesInput] = useState(() =>
    settings.monthlyEssentialExpensesPence > 0
      ? penceToInputString(settings.monthlyEssentialExpensesPence)
      : ''
  )

  useEffect(() => {
    setEssentialExpensesInput(
      settings.monthlyEssentialExpensesPence > 0
        ? penceToInputString(settings.monthlyEssentialExpensesPence)
        : ''
    )
  }, [settings.monthlyEssentialExpensesPence])

  // PIN management form state
  const [pinMode, setPinMode] = useState<'idle' | 'set' | 'change' | 'remove'>('idle')
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')

  const effectiveBackupDir = settings.autoBackupDir.trim() || defaultBackupDir

  const isMac =
    typeof window !== 'undefined' &&
    (window.api?.platform
      ? window.api.platform === 'darwin'
      : /mac/i.test(navigator.platform || ''))
  const privacyShortcut = isMac ? '⌘⇧H' : 'Ctrl+Shift+H'
  const lockShortcut = isMac ? '⌘⇧L' : 'Ctrl+Shift+L'

  const biometricIntroLabel =
    biometricProvider === 'touch-id'
      ? 'PIN / Touch ID app lock'
      : biometricProvider === 'windows-hello'
        ? 'PIN / Windows Hello app lock'
        : 'PIN / biometric app lock'

  const lockSectionHeading =
    biometricProvider === 'touch-id'
      ? 'App PIN & Touch ID Lock'
      : biometricProvider === 'windows-hello'
        ? 'App PIN & Windows Hello Lock'
        : 'App PIN Lock'

  const lockSectionSubtitle =
    biometricProvider === 'touch-id'
      ? 'Require a local scrypt-hashed PIN or Touch ID prompt on launch'
      : biometricProvider === 'windows-hello'
        ? 'Require a local scrypt-hashed PIN or Windows Hello prompt on launch'
        : 'Require a local scrypt-hashed PIN on launch'

  const biometricToggleTitle =
    biometricProvider === 'touch-id'
      ? 'Touch ID Biometric Unlock'
      : 'Windows Hello Biometric / PIN Unlock'

  const biometricToggleDescription =
    biometricProvider === 'touch-id'
      ? 'Allow unlocking NetTrack with macOS Touch ID'
      : 'Allow unlocking NetTrack with Windows Hello fingerprint, face, or device PIN'

  const handleChooseBackupFolder = async () => {
    try {
      const res = await window.api.chooseBackupFolder()
      if (res.canceled) return
      if (res.state) onStateUpdated(res.state)
      setStatusMessage({
        tone: 'success',
        text: `Automatic backup folder updated to ${res.folderPath}`
      })
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to update backup folder.'
      })
    }
  }

  const handleRunAutoBackupNow = async () => {
    try {
      const res = await window.api.runAutoBackupNow()
      if (res.state) onStateUpdated(res.state)
      if (res.success) {
        setStatusMessage({
          tone: 'success',
          text: `Rolling backup written to ${res.filePath}`
        })
      } else {
        setStatusMessage({
          tone: 'error',
          text: res.error ?? 'Failed to run automatic backup.'
        })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to run automatic backup.'
      })
    }
  }

  const handlePinAction = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      if (pinMode === 'remove') {
        const res = await window.api.clearPinLock(currentPin)
        if (res.success && res.state) {
          onStateUpdated(res.state)
          setPinMode('idle')
          setCurrentPin('')
          setStatusMessage({ tone: 'success', text: 'App PIN lock removed.' })
        } else {
          setStatusMessage({ tone: 'error', text: res.error ?? 'Could not remove PIN.' })
        }
        return
      }

      const trimmedNewPin = newPin.trim()
      if (trimmedNewPin.length < 4 || trimmedNewPin.length > 16) {
        setStatusMessage({ tone: 'error', text: 'PIN must be between 4 and 16 characters.' })
        return
      }
      if (newPin !== confirmPin) {
        setStatusMessage({ tone: 'error', text: 'New PIN and confirmation do not match.' })
        return
      }

      const res = await window.api.setPinLock(
        newPin,
        pinMode === 'change' ? currentPin : undefined
      )
      if (res.success && res.state) {
        onStateUpdated(res.state)
        setPinMode('idle')
        setCurrentPin('')
        setNewPin('')
        setConfirmPin('')
        setStatusMessage({
          tone: 'success',
          text: pinMode === 'change' ? 'App PIN updated.' : 'App PIN lock enabled!'
        })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to save PIN.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to update PIN settings.'
      })
    }
  }

  const handleExportJson = async () => {
    try {
      const res = await window.api.exportJsonBackup()
      if (res.canceled) return
      if (res.success) {
        setStatusMessage({ tone: 'success', text: `JSON backup saved to ${res.filePath}` })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to export JSON backup.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to export JSON backup.'
      })
    }
  }

  const handleImportJson = async () => {
    try {
      const res = await window.api.importJsonBackup()
      if (res.canceled) return
      if (res.success) {
        if (res.state) {
          onStateUpdated(res.state)
        } else {
          await onStateReplaced()
        }
        setConfirmRestoreJson(false)
        setStatusMessage({
          tone: 'success',
          text: `Restored ${res.importedAccounts} accounts and ${res.importedMonths} monthly snapshots.`
        })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to restore JSON backup.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to restore JSON backup.'
      })
    }
  }

  const handleExportCsv = async (mode: 'wide' | 'long') => {
    try {
      const res = await window.api.exportCsv(mode)
      if (res.canceled) return
      if (res.success) {
        setStatusMessage({ tone: 'success', text: `CSV exported to ${res.filePath}` })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to export CSV.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to export CSV.'
      })
    }
  }

  const handleImportCsv = async () => {
    try {
      const res = await window.api.importCsv()
      if (res.canceled) return
      if (res.success) {
        if (res.state) {
          onStateUpdated(res.state)
        } else {
          await onStateReplaced()
        }
        setStatusMessage({
          tone: 'success',
          text: `Imported ${res.importedBalances} £ balance entries across ${res.importedMonths} months (${res.importedAccounts} new accounts created).`
        })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to import CSV.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to import CSV.'
      })
    }
  }

  const handleDownloadTemplate = async () => {
    try {
      const res = await window.api.exportCsvTemplate()
      if (res.canceled) return
      if (res.success) {
        setStatusMessage({ tone: 'success', text: `CSV template saved to ${res.filePath}` })
      } else {
        setStatusMessage({ tone: 'error', text: res.error ?? 'Failed to save template.' })
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to save template.'
      })
    }
  }

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Backup, Security &amp; Settings
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage automatic rolling backups, {biometricIntroLabel}, CSV/JSON portability, and GBP
            display preferences.
          </p>
        </div>
        {appVersion && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            NetTrack v{appVersion}
          </span>
        )}
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl p-4 border flex items-start gap-3 text-sm ${
            statusMessage.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {statusMessage.tone === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Display Preferences */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Display Preferences
        </h3>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Show Pence (.00)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Display exact pence (e.g. £14,250.55) vs rounded whole pounds (£14,251)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ showPence: !settings.showPence })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                settings.showPence
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {settings.showPence ? 'Showing Pence' : 'Whole Pounds (£)'}
            </button>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Appearance Theme
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between Dark and Light desktop themes
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
              {(['dark', 'light'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: t })}
                  className={`px-3 py-1 rounded-lg capitalize transition ${
                    settings.theme === t
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3 flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Privacy Mode
                </p>
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-500">
                  {privacyShortcut}
                </kbd>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mask all £ amounts across charts and tables when sharing your screen
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ privacyMode: !settings.privacyMode })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                settings.privacyMode
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {settings.privacyMode ? 'Hidden (£••••)' : 'Visible'}
            </button>
          </div>

          <div className="py-3 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Monthly Essential Expenses (£)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Used to calculate your Emergency Fund Runway on the Dashboard (leave blank to clear)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-36">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  £
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 2500"
                  value={essentialExpensesInput}
                  onChange={(e) => setEssentialExpensesInput(e.target.value)}
                  className="w-full pl-7 pr-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-right text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const trimmed = essentialExpensesInput.trim()
                  if (trimmed !== '' && parseGBPToPence(trimmed) === null) {
                    setStatusMessage({
                      tone: 'error',
                      text: 'Please enter a valid monthly £ amount (or leave blank to clear).'
                    })
                    return
                  }
                  const pence = trimmed === '' ? 0 : Math.max(0, parseGBPToPence(trimmed) ?? 0)
                  await onUpdateSettings({ monthlyEssentialExpensesPence: pence })
                  setEssentialExpensesInput(pence > 0 ? penceToInputString(pence) : '')
                  setStatusMessage({
                    tone: 'success',
                    text:
                      pence > 0
                        ? 'Monthly essential expenses saved for Emergency Fund Runway.'
                        : 'Monthly essential expenses cleared.'
                  })
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* App Security: PIN & Biometric Lock */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lockSectionHeading}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{lockSectionSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {settings.hasPinLock ? (
              <>
                <button
                  type="button"
                  onClick={onLockNow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock Now ({lockShortcut})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPinMode(pinMode === 'change' ? 'idle' : 'change')}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Change PIN
                </button>
                <button
                  type="button"
                  onClick={() => setPinMode(pinMode === 'remove' ? 'idle' : 'remove')}
                  className="px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-400"
                >
                  Remove PIN
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setPinMode(pinMode === 'set' ? 'idle' : 'set')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Enable PIN Lock</span>
              </button>
            )}
          </div>
        </div>

        {pinMode !== 'idle' && (
          <form
            onSubmit={handlePinAction}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
          >
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {pinMode === 'set'
                ? 'Set a 4–16 character local PIN'
                : pinMode === 'change'
                  ? 'Change your local PIN'
                  : 'Enter your current PIN to disable App Lock'}
            </p>
            {pinMode === 'set' && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <span>
                  Your PIN is one-way <code className="font-mono">scrypt</code>-hashed locally and
                  cannot be recovered if forgotten. Keep a copy somewhere safe.
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(pinMode === 'change' || pinMode === 'remove') && (
                <input
                  type="password"
                  required
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              )}
              {pinMode !== 'remove' && (
                <>
                  <input
                    type="password"
                    required
                    placeholder="New PIN (4–16 chars)"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="password"
                    required
                    placeholder="Confirm New PIN"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPinMode('idle')
                  setCurrentPin('')
                  setNewPin('')
                  setConfirmPin('')
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold text-white ${
                  pinMode === 'remove' ? 'bg-rose-600' : 'bg-emerald-600'
                }`}
              >
                {pinMode === 'remove' ? 'Disable Lock' : 'Save PIN'}
              </button>
            </div>
          </form>
        )}

        {settings.hasPinLock && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-1">
            {windowsHelloAvailable && (
              <div className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Fingerprint className="w-4 h-4 text-sky-500 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {biometricToggleTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {biometricToggleDescription}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ windowsHelloEnabled: !settings.windowsHelloEnabled })
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                    settings.windowsHelloEnabled
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {settings.windowsHelloEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Idle Auto-Lock Timer
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automatically lock NetTrack after inactivity
                </p>
              </div>
              <select
                value={settings.autoLockMinutes}
                onChange={(e) =>
                  onUpdateSettings({ autoLockMinutes: Number(e.target.value) || 0 })
                }
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value={0}>On App Launch Only</option>
                <option value={5}>After 5 minutes</option>
                <option value={15}>After 15 minutes</option>
                <option value={30}>After 30 minutes</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Automatic Rolling Backups */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <HardDriveDownload className="w-5 h-5 text-sky-500 shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Automatic Rolling Backups
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Writes a timestamped JSON snapshot every time you save monthly balances (point to
                iCloud Drive, OneDrive, Dropbox, or an external drive for cloud redundancy)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ autoBackupEnabled: !settings.autoBackupEnabled })
            }
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition shrink-0 ${
              settings.autoBackupEnabled
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {settings.autoBackupEnabled ? 'Auto-Backup On' : 'Auto-Backup Off'}
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Target Backup Folder:</span>
            {settings.lastAutoBackupAt && (
              <span>
                Last auto-backup:{' '}
                <strong className="text-slate-700 dark:text-slate-300">
                  {new Date(settings.lastAutoBackupAt).toLocaleString('en-GB')}
                </strong>
              </span>
            )}
          </div>
          <code className="block rounded-xl bg-slate-100 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 font-mono break-all">
            {effectiveBackupDir || 'Not available in memory mode'}
          </code>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleChooseBackupFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Choose Backup Folder...</span>
            </button>

            <button
              type="button"
              onClick={() => window.api.openBackupFolder()}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              Open Folder
            </button>

            <button
              type="button"
              onClick={handleRunAutoBackupNow}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition"
            >
              Back Up Now
            </button>

            {settings.autoBackupDir.trim() !== '' && (
              <button
                type="button"
                onClick={() => onUpdateSettings({ autoBackupDir: '' })}
                className="text-xs text-slate-500 hover:underline px-2 py-1"
              >
                Reset to Default Folder
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Keep last:</span>
            <select
              value={settings.autoBackupKeepCount}
              onChange={(e) =>
                onUpdateSettings({ autoBackupKeepCount: Number(e.target.value) || 12 })
              }
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value={5}>5 backups</option>
              <option value={12}>12 backups</option>
              <option value={24}>24 backups</option>
              <option value={50}>50 backups</option>
            </select>
          </div>
        </div>
      </div>

      {/* Local SQLite Storage */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Local SQLite Database
            </h3>
          </div>
          <button
            type="button"
            onClick={() => window.api.openDataFolder()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Open Data Folder</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          100% of your financial data stays offline on your computer ({accountCount} accounts,{' '}
          {snapshotCount} monthly snapshots):
        </p>
        <code className="block rounded-xl bg-slate-100 dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 font-mono break-all">
          {dbPath}
        </code>
      </div>

      {/* JSON & CSV Portability */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Manual CSV &amp; JSON Export / Import
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* JSON Backup Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Full JSON Backup (Recommended)
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Lossless backup of all accounts, ownership splits, milestones, snapshots, £
                balances, and notes.
              </p>
            </div>
            {!confirmRestoreJson ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRestoreJson(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Restore JSON</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2.5">
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  Restoring a JSON backup replaces all current accounts, properties, milestones, and
                  snapshots (an automatic safety backup is saved first).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleImportJson}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Choose Backup File…</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreJson(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CSV Import / Export Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Spreadsheet CSV Import &amp; Export
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Export to Excel/Numbers or import existing monthly £ history from a CSV spreadsheet.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleExportCsv('wide')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Matrix CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv('long')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                <span>Export Ledger CSV</span>
              </button>
              <button
                type="button"
                onClick={handleImportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline px-1 py-1 font-medium"
              >
                Download CSV Template
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Demo Data & Reset */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Demo Dataset &amp; Reset
        </h3>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {!confirmDemo ? (
            <button
              type="button"
              onClick={() => setConfirmDemo(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Load 12-Month UK Demo Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Replace current data with demo dataset?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await onLoadDemoData()
                  setConfirmDemo(false)
                  setStatusMessage({
                    tone: 'success',
                    text: 'Loaded 12-month UK sample dataset.'
                  })
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold"
              >
                Load Demo
              </button>
              <button
                type="button"
                onClick={() => setConfirmDemo(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
              >
                Cancel
              </button>
            </div>
          )}

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-500/30 hover:bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400 transition"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear All Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-rose-500 font-semibold">
                Permanently erase all accounts &amp; history?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await onClearAllData()
                  setConfirmClear(false)
                  setStatusMessage({
                    tone: 'success',
                    text: 'All accounts, milestones, and monthly snapshots cleared.'
                  })
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Erase Everything</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
