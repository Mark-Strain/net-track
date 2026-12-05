import { describe, expect, it } from 'vitest'
import { FINANCIAL_PROVIDERS, findProvider, searchProviders } from '../src/shared/providers'

describe('providers catalog', () => {
  it('has unique ids and non-empty names', () => {
    const ids = new Set<string>()
    for (const p of FINANCIAL_PROVIDERS) {
      expect(p.id.trim().length).toBeGreaterThan(0)
      expect(p.name.trim().length).toBeGreaterThan(0)
      expect(ids.has(p.id)).toBe(false)
      ids.add(p.id)
    }
    expect(FINANCIAL_PROVIDERS.length).toBeGreaterThanOrEqual(50)
  })

  it('finds providers by canonical name, id, and alias case-insensitively', () => {
    expect(findProvider('Monzo')?.id).toBe('monzo')
    expect(findProvider('  vanguard  ')?.id).toBe('vanguard')
    expect(findProvider('Amex')?.id).toBe('amex')
    expect(findProvider('Zoopla Estimate')?.id).toBe('zoopla')
    expect(findProvider('HL')?.id).toBe('hargreaves-lansdown')
    expect(findProvider('t212')?.id).toBe('trading-212')
    expect(findProvider('Unknown Custom Bank')).toBeUndefined()
    expect(findProvider('')).toBeUndefined()
  })

  it('searches providers across name, aliases, and group', () => {
    expect(searchProviders('').length).toBe(FINANCIAL_PROVIDERS.length)
    expect(searchProviders('amex').some((p) => p.id === 'amex')).toBe(true)
    expect(searchProviders('pension').some((p) => p.id === 'aviva')).toBe(true)
    expect(searchProviders('nationwide').map((p) => p.id)).toContain('nationwide')
  })
})
