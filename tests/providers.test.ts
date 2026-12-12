import { describe, expect, it } from 'vitest'
import {
  FINANCIAL_PROVIDERS,
  findProvider,
  resolveFscsBankingGroup,
  searchProviders
} from '../src/shared/providers'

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

  it('resolves UK FSCS shared banking licence groups and normalizes provider aliases', () => {
    // Provider alias normalization (non-shared licences)
    expect(resolveFscsBankingGroup('Lloyds')).toEqual({
      groupKey: 'lloyds',
      groupName: 'Lloyds Bank',
      brandName: 'Lloyds Bank',
      isSharedLicence: false
    })
    expect(resolveFscsBankingGroup('Lloyds Bank')).toEqual(resolveFscsBankingGroup('Lloyds'))
    expect(resolveFscsBankingGroup('Starling')).toEqual({
      groupKey: 'starling',
      groupName: 'Starling Bank',
      brandName: 'Starling Bank',
      isSharedLicence: false
    })
    expect(resolveFscsBankingGroup('Nationwide Building Society')).toEqual({
      groupKey: 'nationwide',
      groupName: 'Nationwide',
      brandName: 'Nationwide',
      isSharedLicence: false
    })

    // Shared UK banking licences
    expect(resolveFscsBankingGroup('HSBC UK')).toEqual({
      groupKey: 'hsbc-uk-plc',
      groupName: 'HSBC UK Bank plc',
      brandName: 'HSBC',
      isSharedLicence: true
    })
    expect(resolveFscsBankingGroup('First Direct').groupKey).toBe('hsbc-uk-plc')
    expect(resolveFscsBankingGroup('M&S Bank').groupKey).toBe('hsbc-uk-plc')
    expect(resolveFscsBankingGroup('Marks and Spencer Bank').brandName).toBe('M&S Bank')

    expect(resolveFscsBankingGroup('Halifax').groupKey).toBe('bank-of-scotland-plc')
    expect(resolveFscsBankingGroup('Bank of Scotland').groupKey).toBe('bank-of-scotland-plc')
    expect(resolveFscsBankingGroup('BoS').groupKey).toBe('bank-of-scotland-plc')
    expect(resolveFscsBankingGroup('BM Savings').groupKey).toBe('bank-of-scotland-plc')
    expect(resolveFscsBankingGroup('Birmingham Midshires').groupKey).toBe('bank-of-scotland-plc')

    expect(resolveFscsBankingGroup('NatWest').groupKey).toBe('natwest-plc')
    expect(resolveFscsBankingGroup('Ulster Bank').groupKey).toBe('natwest-plc')
    expect(resolveFscsBankingGroup('Mettle').groupKey).toBe('natwest-plc')

    expect(resolveFscsBankingGroup('Santander').groupKey).toBe('santander-uk-plc')
    expect(resolveFscsBankingGroup('Cahoot').groupKey).toBe('santander-uk-plc')

    expect(resolveFscsBankingGroup('Virgin Money').groupKey).toBe('virgin-money-clydesdale')
    expect(resolveFscsBankingGroup('Clydesdale Bank').groupKey).toBe('virgin-money-clydesdale')
    expect(resolveFscsBankingGroup('Yorkshire Bank').groupKey).toBe('virgin-money-clydesdale')

    expect(resolveFscsBankingGroup('Co-op Bank').groupKey).toBe('coop-bank-plc')
    expect(resolveFscsBankingGroup('smile').groupKey).toBe('coop-bank-plc')

    expect(resolveFscsBankingGroup('YBS').groupKey).toBe('yorkshire-bs')
    expect(resolveFscsBankingGroup('Accord Mortgages').groupKey).toBe('yorkshire-bs')
    expect(resolveFscsBankingGroup('Chelsea Building Society').groupKey).toBe('yorkshire-bs')
    expect(resolveFscsBankingGroup('N&P').groupKey).toBe('yorkshire-bs')

    // Separate licences stay separate
    expect(resolveFscsBankingGroup('Lloyds').groupKey).not.toBe(
      resolveFscsBankingGroup('Halifax').groupKey
    )
    expect(resolveFscsBankingGroup('NatWest').groupKey).not.toBe(
      resolveFscsBankingGroup('RBS').groupKey
    )

    // Unknown custom institution
    expect(resolveFscsBankingGroup('  Local Credit Union  ')).toEqual({
      groupKey: 'local credit union',
      groupName: 'Local Credit Union',
      brandName: 'Local Credit Union',
      isSharedLicence: false
    })
  })
})
