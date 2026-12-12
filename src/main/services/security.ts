import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'crypto'
import { execFile } from 'child_process'
import { createRequire } from 'module'
import { promisify } from 'util'
import type { BiometricProvider } from '../../shared/types'

export interface ElectronSystemPreferencesLike {
  canPromptTouchID?: () => boolean
  promptTouchID?: (reason: string) => Promise<void>
}

function getElectronSystemPreferences(): ElectronSystemPreferencesLike | null {
  try {
    const req = typeof require === 'function' ? require : createRequire(import.meta.url)
    const electronMod: unknown = req('electron')
    if (
      electronMod &&
      typeof electronMod === 'object' &&
      'systemPreferences' in electronMod
    ) {
      const sp = (electronMod as { systemPreferences?: unknown }).systemPreferences
      if (sp && typeof sp === 'object') {
        return sp as ElectronSystemPreferencesLike
      }
    }
    return null
  } catch {
    return null
  }
}

const scryptAsync = promisify(scrypt)

export function hashPinCode(pin: string): { saltHex: string; hashHex: string } {
  const normalized = pin.trim()
  const salt = randomBytes(16)
  const derived = scryptSync(normalized, salt, 64)
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex')
  }
}

export async function hashPinCodeAsync(
  pin: string
): Promise<{ saltHex: string; hashHex: string }> {
  const normalized = pin.trim()
  const salt = randomBytes(16)
  const derived = (await scryptAsync(normalized, salt, 64)) as Buffer
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex')
  }
}

export function verifyPinCode(pin: string, saltHex: string, hashHex: string): boolean {
  if (!saltHex || !hashHex) return false
  try {
    const salt = Buffer.from(saltHex, 'hex')
    const expected = Buffer.from(hashHex, 'hex')
    const actual = scryptSync(pin.trim(), salt, expected.length)
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

export async function verifyPinCodeAsync(
  pin: string,
  saltHex: string,
  hashHex: string
): Promise<boolean> {
  if (!saltHex || !hashHex) return false
  try {
    const salt = Buffer.from(saltHex, 'hex')
    const expected = Buffer.from(hashHex, 'hex')
    const actual = (await scryptAsync(pin.trim(), salt, expected.length)) as Buffer
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

export function getBiometricProvider(
  platform: NodeJS.Platform = process.platform,
  systemPreferences?: ElectronSystemPreferencesLike | null
): BiometricProvider {
  if (platform === 'win32') {
    return 'windows-hello'
  }
  if (platform === 'darwin') {
    const sp =
      systemPreferences !== undefined ? systemPreferences : getElectronSystemPreferences()
    try {
      return sp?.canPromptTouchID?.() === true ? 'touch-id' : null
    } catch {
      return null
    }
  }
  return null
}

export function isWindowsHelloSupportedPlatform(): boolean {
  return getBiometricProvider() !== null
}

/**
 * Prompts platform biometric authentication:
 * - Windows: Windows Hello (PIN / Fingerprint / Face) via WinRT UserConsentVerifier.
 * - macOS: Touch ID via Electron systemPreferences.promptTouchID.
 * Falls back cleanly with an explanatory error if biometric unlock is unavailable.
 */
export async function promptWindowsHelloVerification(
  platform: NodeJS.Platform = process.platform,
  systemPreferences?: ElectronSystemPreferencesLike | null
): Promise<{
  verified: boolean
  error?: string
}> {
  if (platform === 'darwin') {
    const sp =
      systemPreferences !== undefined ? systemPreferences : getElectronSystemPreferences()
    try {
      if (!sp?.canPromptTouchID?.() || typeof sp.promptTouchID !== 'function') {
        return {
          verified: false,
          error: 'Touch ID is not available on this Mac. Please enter your PIN.'
        }
      }
      await sp.promptTouchID('unlock NetTrack')
      return { verified: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '')
      if (/cancel/i.test(msg)) {
        return { verified: false, error: 'Touch ID verification was canceled.' }
      }
      return {
        verified: false,
        error: 'Touch ID verification did not complete. Please enter your PIN.'
      }
    }
  }

  if (platform !== 'win32') {
    return {
      verified: false,
      error: 'Biometric unlock is not available on this platform.'
    }
  }

  const psScript = `
$ErrorActionPreference = 'Stop'
try {
  $op = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]::RequestVerificationAsync('Unlock NetTrack')
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]
  $task = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))
  $result = $task.GetAwaiter().GetResult()
  Write-Output $result.ToString()
} catch {
  Write-Output "ERROR:$($_.Exception.Message)"
}
`.trim()

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 45000, windowsHide: true },
      (err, stdout) => {
        if (err) {
          resolve({
            verified: false,
            error: 'Windows Hello prompt timed out or could not be opened. Please use your PIN.'
          })
          return
        }
        const out = (stdout ?? '').trim()
        if (out === 'Verified') {
          resolve({ verified: true })
        } else if (out === 'Canceled') {
          resolve({ verified: false, error: 'Windows Hello verification was canceled.' })
        } else if (out === 'DeviceNotPresent' || out === 'NotConfiguredForUser') {
          resolve({
            verified: false,
            error: 'Windows Hello is not configured for this Windows user. Please enter your PIN.'
          })
        } else {
          resolve({
            verified: false,
            error: 'Windows Hello verification did not complete. Please enter your PIN.'
          })
        }
      }
    )
  })
}
