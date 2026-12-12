import { describe, expect, it, vi } from 'vitest'
import {
  getBiometricProvider,
  hashPinCode,
  hashPinCodeAsync,
  isWindowsHelloSupportedPlatform,
  promptWindowsHelloVerification,
  verifyPinCode,
  verifyPinCodeAsync
} from '../src/main/services/security'

describe('Security service: PIN hashing & cross-platform biometrics', () => {
  it('hashes and verifies PINs synchronously with unique salts and trimming', () => {
    const first = hashPinCode(' 1357 ')
    const second = hashPinCode('1357')

    expect(first.saltHex).toHaveLength(32)
    expect(first.hashHex).toHaveLength(128)
    expect(first.saltHex).not.toBe(second.saltHex)
    expect(first.hashHex).not.toBe(second.hashHex)

    expect(verifyPinCode('1357', first.saltHex, first.hashHex)).toBe(true)
    expect(verifyPinCode('  1357  ', first.saltHex, first.hashHex)).toBe(true)
    expect(verifyPinCode('2468', first.saltHex, first.hashHex)).toBe(false)
    expect(verifyPinCode('1357', '', first.hashHex)).toBe(false)
    expect(verifyPinCode('1357', first.saltHex, '')).toBe(false)
  })

  it('hashes and verifies PINs asynchronously and interoperates with sync hashes', async () => {
    const asyncHash = await hashPinCodeAsync('987654')
    const syncHash = hashPinCode('987654')

    expect(await verifyPinCodeAsync('987654', asyncHash.saltHex, asyncHash.hashHex)).toBe(true)
    expect(await verifyPinCodeAsync(' 987654 ', syncHash.saltHex, syncHash.hashHex)).toBe(true)
    expect(verifyPinCode('987654', asyncHash.saltHex, asyncHash.hashHex)).toBe(true)

    expect(await verifyPinCodeAsync('000000', asyncHash.saltHex, asyncHash.hashHex)).toBe(false)
    expect(await verifyPinCodeAsync('987654', '', asyncHash.hashHex)).toBe(false)
    expect(await verifyPinCodeAsync('987654', asyncHash.saltHex, '')).toBe(false)
  })

  it('resolves biometric provider safely across platforms under plain Node/Vitest', () => {
    expect(getBiometricProvider('win32')).toBe('windows-hello')
    expect(getBiometricProvider('linux')).toBeNull()

    // Under plain Node/Vitest (no Electron runtime systemPreferences), darwin returns null without throwing
    expect(getBiometricProvider('darwin')).toBeNull()

    // With mocked Electron systemPreferences on darwin
    expect(
      getBiometricProvider('darwin', {
        canPromptTouchID: () => true
      })
    ).toBe('touch-id')

    expect(
      getBiometricProvider('darwin', {
        canPromptTouchID: () => false
      })
    ).toBeNull()

    expect(
      getBiometricProvider('darwin', {
        canPromptTouchID: () => {
          throw new Error('Touch ID unavailable')
        }
      })
    ).toBeNull()

    expect(getBiometricProvider('darwin', null)).toBeNull()

    // isWindowsHelloSupportedPlatform stays consistent with getBiometricProvider()
    expect(isWindowsHelloSupportedPlatform()).toBe(getBiometricProvider() !== null)
  })

  it('dispatches biometric verification cleanly for macOS Touch ID and unsupported platforms', async () => {
    const promptTouchID = vi.fn().mockResolvedValue(undefined)
    const okRes = await promptWindowsHelloVerification('darwin', {
      canPromptTouchID: () => true,
      promptTouchID
    })
    expect(okRes).toEqual({ verified: true })
    expect(promptTouchID).toHaveBeenCalledWith('unlock NetTrack')

    const cancelRes = await promptWindowsHelloVerification('darwin', {
      canPromptTouchID: () => true,
      promptTouchID: vi.fn().mockRejectedValue(new Error('User canceled authentication'))
    })
    expect(cancelRes).toEqual({
      verified: false,
      error: 'Touch ID verification was canceled.'
    })

    const unavailableRes = await promptWindowsHelloVerification('darwin', {
      canPromptTouchID: () => false,
      promptTouchID: vi.fn()
    })
    expect(unavailableRes.verified).toBe(false)
    expect(unavailableRes.error).toContain('Touch ID is not available')

    const linuxRes = await promptWindowsHelloVerification('linux')
    expect(linuxRes).toEqual({
      verified: false,
      error: 'Biometric unlock is not available on this platform.'
    })
  })
})
