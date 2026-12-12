import React, { useState } from 'react'
import { Fingerprint, Lock, PoundSterling, ShieldAlert, Unlock } from 'lucide-react'
import { BiometricProvider } from '@shared/types'

interface LockScreenProps {
  windowsHelloAvailable: boolean
  windowsHelloEnabled: boolean
  biometricProvider: BiometricProvider
  onUnlocked: () => void
}

export const LockScreen: React.FC<LockScreenProps> = ({
  windowsHelloAvailable,
  windowsHelloEnabled,
  biometricProvider,
  onUnlocked
}) => {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const biometricName = biometricProvider === 'touch-id' ? 'Touch ID' : 'Windows Hello'

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!pin.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.verifyPinLock(pin)
      if (res.valid) {
        setPin('')
        onUnlocked()
      } else {
        setError(res.error ?? 'Incorrect PIN.')
        setPin('')
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify PIN. Please try again.'
      )
    } finally {
      setBusy(false)
    }
  }

  const handleWindowsHello = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.verifyWindowsHello()
      if (res.verified) {
        onUnlocked()
      } else if (res.error) {
        setError(res.error)
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to verify with ${biometricName}. Please use your PIN instead.`
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 select-none">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-2xl text-center space-y-6">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 relative">
          <PoundSterling className="w-7 h-7 stroke-[2.5]" />
          <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-slate-900 text-amber-400 border-2 border-white dark:border-slate-900 flex items-center justify-center">
            <Lock className="w-3 h-3" />
          </span>
        </div>

        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">NetTrack is Locked</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Enter your local PIN
            {windowsHelloAvailable && windowsHelloEnabled ? ` or use ${biometricName}` : ''} to view
            your £ balances.
          </p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2 text-left">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handlePinSubmit} className="space-y-3">
          <input
            type="password"
            autoFocus
            placeholder="Enter PIN..."
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-center text-lg tracking-[0.3em] font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />

          <button
            type="submit"
            disabled={busy || pin.trim().length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition"
          >
            <Unlock className="w-4 h-4" />
            <span>{busy ? 'Verifying...' : 'Unlock with PIN'}</span>
          </button>
        </form>

        {windowsHelloAvailable && windowsHelloEnabled && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={handleWindowsHello}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <Fingerprint className="w-4 h-4 text-sky-500" />
              <span>Unlock with {biometricName}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
