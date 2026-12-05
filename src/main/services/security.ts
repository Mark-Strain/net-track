import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'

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

export function isWindowsHelloSupportedPlatform(): boolean {
  return process.platform === 'win32'
}

/**
 * Prompts Windows Hello (PIN / Fingerprint / Face) via the built-in WinRT UserConsentVerifier API.
 * Falls back cleanly with an explanatory error if Windows Hello is not configured on the machine.
 */
export function promptWindowsHelloVerification(): Promise<{
  verified: boolean
  error?: string
}> {
  if (process.platform !== 'win32') {
    return Promise.resolve({
      verified: false,
      error: 'Windows Hello is only available on Windows.'
    })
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
