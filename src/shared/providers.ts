export type ProviderGroup =
  | 'Banks & Building Societies'
  | 'Investments & ISAs'
  | 'Pensions'
  | 'Credit Cards & Loans'
  | 'Property & Alternatives'

export interface FinancialProvider {
  id: string
  name: string
  aliases?: string[]
  group: ProviderGroup
  brandColor: string
  accentColor?: string
  textColor?: string
  shortLabel: string
}

export const PROVIDER_GROUPS: ProviderGroup[] = [
  'Banks & Building Societies',
  'Investments & ISAs',
  'Pensions',
  'Credit Cards & Loans',
  'Property & Alternatives'
]

export const FINANCIAL_PROVIDERS: FinancialProvider[] = [
  // Banks & Building Societies
  {
    id: 'monzo',
    name: 'Monzo',
    group: 'Banks & Building Societies',
    brandColor: '#14233C',
    accentColor: '#FF4D4D',
    textColor: '#FFFFFF',
    shortLabel: 'M'
  },
  {
    id: 'starling',
    name: 'Starling Bank',
    aliases: ['Starling'],
    group: 'Banks & Building Societies',
    brandColor: '#6935D3',
    accentColor: '#00D4B4',
    textColor: '#FFFFFF',
    shortLabel: 'SB'
  },
  {
    id: 'chase',
    name: 'Chase UK',
    aliases: ['Chase', 'JP Morgan Chase'],
    group: 'Banks & Building Societies',
    brandColor: '#117ACA',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'C'
  },
  {
    id: 'revolut',
    name: 'Revolut',
    group: 'Banks & Building Societies',
    brandColor: '#191C1F',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'R'
  },
  {
    id: 'barclays',
    name: 'Barclays',
    group: 'Banks & Building Societies',
    brandColor: '#00AEEF',
    accentColor: '#00395D',
    textColor: '#FFFFFF',
    shortLabel: 'B'
  },
  {
    id: 'hsbc',
    name: 'HSBC',
    aliases: ['HSBC UK'],
    group: 'Banks & Building Societies',
    brandColor: '#FFFFFF',
    accentColor: '#DB0011',
    textColor: '#111827',
    shortLabel: 'HSBC'
  },
  {
    id: 'lloyds',
    name: 'Lloyds Bank',
    aliases: ['Lloyds'],
    group: 'Banks & Building Societies',
    brandColor: '#006A4D',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'L'
  },
  {
    id: 'natwest',
    name: 'NatWest',
    group: 'Banks & Building Societies',
    brandColor: '#42145F',
    accentColor: '#FF0055',
    textColor: '#FFFFFF',
    shortLabel: 'NW'
  },
  {
    id: 'rbs',
    name: 'Royal Bank of Scotland',
    aliases: ['RBS'],
    group: 'Banks & Building Societies',
    brandColor: '#0A2F64',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
    shortLabel: 'RBS'
  },
  {
    id: 'santander',
    name: 'Santander',
    group: 'Banks & Building Societies',
    brandColor: '#EC0000',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'S'
  },
  {
    id: 'halifax',
    name: 'Halifax',
    group: 'Banks & Building Societies',
    brandColor: '#0040BB',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'HX'
  },
  {
    id: 'nationwide',
    name: 'Nationwide',
    aliases: ['Nationwide Building Society'],
    group: 'Banks & Building Societies',
    brandColor: '#00205B',
    accentColor: '#E4002B',
    textColor: '#FFFFFF',
    shortLabel: 'NW'
  },
  {
    id: 'first-direct',
    name: 'First Direct',
    aliases: ['first direct'],
    group: 'Banks & Building Societies',
    brandColor: '#111111',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'fd'
  },
  {
    id: 'tsb',
    name: 'TSB',
    group: 'Banks & Building Societies',
    brandColor: '#0056A3',
    accentColor: '#009FE3',
    textColor: '#FFFFFF',
    shortLabel: 'TSB'
  },
  {
    id: 'virgin-money',
    name: 'Virgin Money',
    group: 'Banks & Building Societies',
    brandColor: '#CC0000',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'V'
  },
  {
    id: 'metro-bank',
    name: 'Metro Bank',
    group: 'Banks & Building Societies',
    brandColor: '#0038A8',
    accentColor: '#E30613',
    textColor: '#FFFFFF',
    shortLabel: 'M'
  },
  {
    id: 'coop-bank',
    name: 'Co-operative Bank',
    aliases: ['Co-op Bank', 'Coop'],
    group: 'Banks & Building Societies',
    brandColor: '#003366',
    accentColor: '#00A1DE',
    textColor: '#FFFFFF',
    shortLabel: 'CO'
  },
  {
    id: 'nsandi',
    name: 'NS&I',
    aliases: ['National Savings and Investments', 'Premium Bonds'],
    group: 'Banks & Building Societies',
    brandColor: '#003087',
    accentColor: '#FFB81C',
    textColor: '#FFFFFF',
    shortLabel: 'NSI'
  },
  {
    id: 'marcus',
    name: 'Marcus by Goldman Sachs',
    aliases: ['Marcus', 'Goldman Sachs'],
    group: 'Banks & Building Societies',
    brandColor: '#0D2C54',
    accentColor: '#7399C6',
    textColor: '#FFFFFF',
    shortLabel: 'M'
  },
  {
    id: 'chip',
    name: 'Chip',
    group: 'Banks & Building Societies',
    brandColor: '#1A1F36',
    accentColor: '#00E5B0',
    textColor: '#FFFFFF',
    shortLabel: 'Ch'
  },
  {
    id: 'zopa',
    name: 'Zopa',
    group: 'Banks & Building Societies',
    brandColor: '#1F2A44',
    accentColor: '#00D9C5',
    textColor: '#FFFFFF',
    shortLabel: 'Z'
  },
  {
    id: 'atom-bank',
    name: 'Atom Bank',
    aliases: ['Atom'],
    group: 'Banks & Building Societies',
    brandColor: '#5B2D90',
    accentColor: '#FFD200',
    textColor: '#FFFFFF',
    shortLabel: 'a'
  },
  {
    id: 'skipton',
    name: 'Skipton Building Society',
    aliases: ['Skipton'],
    group: 'Banks & Building Societies',
    brandColor: '#007A78',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'SK'
  },
  {
    id: 'coventry',
    name: 'Coventry Building Society',
    aliases: ['Coventry'],
    group: 'Banks & Building Societies',
    brandColor: '#005EB8',
    accentColor: '#FF6A13',
    textColor: '#FFFFFF',
    shortLabel: 'CB'
  },
  {
    id: 'yorkshire',
    name: 'Yorkshire Building Society',
    aliases: ['YBS'],
    group: 'Banks & Building Societies',
    brandColor: '#005A43',
    accentColor: '#78BE20',
    textColor: '#FFFFFF',
    shortLabel: 'YBS'
  },
  {
    id: 'leeds-building-society',
    name: 'Leeds Building Society',
    aliases: ['Leeds BS'],
    group: 'Banks & Building Societies',
    brandColor: '#003865',
    accentColor: '#00A9E0',
    textColor: '#FFFFFF',
    shortLabel: 'LBS'
  },
  {
    id: 'accord-mortgages',
    name: 'Accord Mortgages',
    aliases: ['Accord'],
    group: 'Banks & Building Societies',
    brandColor: '#1B365D',
    accentColor: '#00B0B9',
    textColor: '#FFFFFF',
    shortLabel: 'AC'
  },

  // Investments & ISAs
  {
    id: 'vanguard',
    name: 'Vanguard',
    aliases: ['Vanguard UK'],
    group: 'Investments & ISAs',
    brandColor: '#96151D',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'V'
  },
  {
    id: 'trading-212',
    name: 'Trading 212',
    aliases: ['T212'],
    group: 'Investments & ISAs',
    brandColor: '#00A7E1',
    accentColor: '#0A0E17',
    textColor: '#FFFFFF',
    shortLabel: '212'
  },
  {
    id: 'hargreaves-lansdown',
    name: 'Hargreaves Lansdown',
    aliases: ['HL'],
    group: 'Investments & ISAs',
    brandColor: '#00205B',
    accentColor: '#D4A843',
    textColor: '#FFFFFF',
    shortLabel: 'HL'
  },
  {
    id: 'aj-bell',
    name: 'AJ Bell',
    aliases: ['AJ Bell Youinvest', 'Dodl'],
    group: 'Investments & ISAs',
    brandColor: '#D4002A',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'AJ'
  },
  {
    id: 'fidelity',
    name: 'Fidelity',
    aliases: ['Fidelity UK'],
    group: 'Investments & ISAs',
    brandColor: '#006633',
    accentColor: '#8CC63F',
    textColor: '#FFFFFF',
    shortLabel: 'F'
  },
  {
    id: 'interactive-investor',
    name: 'Interactive Investor',
    aliases: ['ii'],
    group: 'Investments & ISAs',
    brandColor: '#111827',
    accentColor: '#FF5A36',
    textColor: '#FFFFFF',
    shortLabel: 'ii'
  },
  {
    id: 'freetrade',
    name: 'Freetrade',
    group: 'Investments & ISAs',
    brandColor: '#F7618B',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'FT'
  },
  {
    id: 'moneybox',
    name: 'Moneybox',
    group: 'Investments & ISAs',
    brandColor: '#4DC3C2',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'MB'
  },
  {
    id: 'nutmeg',
    name: 'Nutmeg',
    group: 'Investments & ISAs',
    brandColor: '#008556',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'N'
  },
  {
    id: 'investengine',
    name: 'InvestEngine',
    group: 'Investments & ISAs',
    brandColor: '#0F172A',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
    shortLabel: 'IE'
  },
  {
    id: 'wealthify',
    name: 'Wealthify',
    group: 'Investments & ISAs',
    brandColor: '#00A86B',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'W'
  },
  {
    id: 'plum',
    name: 'Plum',
    group: 'Investments & ISAs',
    brandColor: '#6B2D90',
    accentColor: '#E879F9',
    textColor: '#FFFFFF',
    shortLabel: 'P'
  },
  {
    id: 'ibkr',
    name: 'Interactive Brokers',
    aliases: ['IBKR'],
    group: 'Investments & ISAs',
    brandColor: '#1E293B',
    accentColor: '#D81222',
    textColor: '#FFFFFF',
    shortLabel: 'IB'
  },
  {
    id: 'etoro',
    name: 'eToro',
    group: 'Investments & ISAs',
    brandColor: '#69C53E',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'eT'
  },
  {
    id: 'ig',
    name: 'IG',
    aliases: ['IG Group'],
    group: 'Investments & ISAs',
    brandColor: '#DA291C',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'IG'
  },

  // Pensions
  {
    id: 'aviva',
    name: 'Aviva',
    group: 'Pensions',
    brandColor: '#FFD900',
    accentColor: '#004FB6',
    textColor: '#004FB6',
    shortLabel: 'AV'
  },
  {
    id: 'pensionbee',
    name: 'PensionBee',
    group: 'Pensions',
    brandColor: '#F6C90E',
    accentColor: '#1E293B',
    textColor: '#1E293B',
    shortLabel: 'PB'
  },
  {
    id: 'legal-and-general',
    name: 'Legal & General',
    aliases: ['L&G'],
    group: 'Pensions',
    brandColor: '#FFFFFF',
    accentColor: '#0076D6',
    textColor: '#0F172A',
    shortLabel: 'LG'
  },
  {
    id: 'scottish-widows',
    name: 'Scottish Widows',
    group: 'Pensions',
    brandColor: '#D50032',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'SW'
  },
  {
    id: 'standard-life',
    name: 'Standard Life',
    group: 'Pensions',
    brandColor: '#002B5C',
    accentColor: '#00A9CE',
    textColor: '#FFFFFF',
    shortLabel: 'SL'
  },
  {
    id: 'royal-london',
    name: 'Royal London',
    group: 'Pensions',
    brandColor: '#4B1E78',
    accentColor: '#D4A843',
    textColor: '#FFFFFF',
    shortLabel: 'RL'
  },
  {
    id: 'nest',
    name: 'Nest',
    aliases: ['Nest Pensions'],
    group: 'Pensions',
    brandColor: '#008080',
    accentColor: '#5EEAD4',
    textColor: '#FFFFFF',
    shortLabel: 'N'
  },
  {
    id: 'aegon',
    name: 'Aegon',
    group: 'Pensions',
    brandColor: '#0066B3',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'AE'
  },
  {
    id: 'peoples-pension',
    name: "The People's Pension",
    aliases: ['Peoples Pension'],
    group: 'Pensions',
    brandColor: '#009E88',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'PP'
  },
  {
    id: 'smart-pension',
    name: 'Smart Pension',
    group: 'Pensions',
    brandColor: '#0052CC',
    accentColor: '#36B37E',
    textColor: '#FFFFFF',
    shortLabel: 'SP'
  },

  // Credit Cards & Loans
  {
    id: 'amex',
    name: 'American Express',
    aliases: ['Amex'],
    group: 'Credit Cards & Loans',
    brandColor: '#006FCF',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'AMEX'
  },
  {
    id: 'barclaycard',
    name: 'Barclaycard',
    group: 'Credit Cards & Loans',
    brandColor: '#00395D',
    accentColor: '#00AEEF',
    textColor: '#FFFFFF',
    shortLabel: 'BC'
  },
  {
    id: 'capital-one',
    name: 'Capital One',
    group: 'Credit Cards & Loans',
    brandColor: '#004977',
    accentColor: '#D03027',
    textColor: '#FFFFFF',
    shortLabel: 'C1'
  },
  {
    id: 'mbna',
    name: 'MBNA',
    group: 'Credit Cards & Loans',
    brandColor: '#003366',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
    shortLabel: 'MB'
  },
  {
    id: 'klarna',
    name: 'Klarna',
    group: 'Credit Cards & Loans',
    brandColor: '#FFB3C7',
    accentColor: '#0A0B09',
    textColor: '#0A0B09',
    shortLabel: 'K.'
  },
  {
    id: 'black-horse',
    name: 'Black Horse',
    group: 'Credit Cards & Loans',
    brandColor: '#1B3B2B',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'BH'
  },
  {
    id: 'slc',
    name: 'Student Loans Company',
    aliases: ['SLC', 'Student Finance'],
    group: 'Credit Cards & Loans',
    brandColor: '#1D2939',
    accentColor: '#38BDF8',
    textColor: '#FFFFFF',
    shortLabel: 'SLC'
  },

  // Property & Alternatives
  {
    id: 'zoopla',
    name: 'Zoopla',
    aliases: ['Zoopla Estimate'],
    group: 'Property & Alternatives',
    brandColor: '#8046F1',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'Z'
  },
  {
    id: 'rightmove',
    name: 'Rightmove',
    aliases: ['Rightmove Estimate'],
    group: 'Property & Alternatives',
    brandColor: '#262637',
    accentColor: '#00DEB6',
    textColor: '#FFFFFF',
    shortLabel: 'RM'
  },
  {
    id: 'onthemarket',
    name: 'OnTheMarket',
    aliases: ['On The Market'],
    group: 'Property & Alternatives',
    brandColor: '#1B1F3B',
    accentColor: '#E94F64',
    textColor: '#FFFFFF',
    shortLabel: 'OTM'
  },
  {
    id: 'hm-land-registry',
    name: 'HM Land Registry',
    aliases: ['Land Registry', 'UK HPI'],
    group: 'Property & Alternatives',
    brandColor: '#789904',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'HMLR'
  },
  {
    id: 'wise',
    name: 'Wise',
    aliases: ['TransferWise'],
    group: 'Property & Alternatives',
    brandColor: '#9FE870',
    accentColor: '#163300',
    textColor: '#163300',
    shortLabel: 'W'
  },
  {
    id: 'paypal',
    name: 'PayPal',
    group: 'Property & Alternatives',
    brandColor: '#003087',
    accentColor: '#009CDE',
    textColor: '#FFFFFF',
    shortLabel: 'PP'
  },
  {
    id: 'coinbase',
    name: 'Coinbase',
    group: 'Property & Alternatives',
    brandColor: '#0052FF',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'C'
  },
  {
    id: 'kraken',
    name: 'Kraken',
    group: 'Property & Alternatives',
    brandColor: '#5741D9',
    accentColor: '#FFFFFF',
    textColor: '#FFFFFF',
    shortLabel: 'K'
  },
  {
    id: 'binance',
    name: 'Binance',
    group: 'Property & Alternatives',
    brandColor: '#1E2329',
    accentColor: '#F0B90B',
    textColor: '#F0B90B',
    shortLabel: 'BN'
  }
]

const PROVIDER_BY_KEY = new Map<string, FinancialProvider>()
for (const provider of FINANCIAL_PROVIDERS) {
  PROVIDER_BY_KEY.set(provider.id.toLowerCase(), provider)
  PROVIDER_BY_KEY.set(provider.name.toLowerCase(), provider)
  if (provider.aliases) {
    for (const alias of provider.aliases) {
      const aliasKey = alias.toLowerCase()
      if (!PROVIDER_BY_KEY.has(aliasKey)) {
        PROVIDER_BY_KEY.set(aliasKey, provider)
      }
    }
  }
}

/**
 * Matches a stored institution/provider name (e.g. "Monzo", "Amex", "Zoopla Estimate")
 * to its catalog entry, case-insensitively by id, canonical name, or alias.
 */
export function findProvider(nameOrId: string | null | undefined): FinancialProvider | undefined {
  if (!nameOrId) return undefined
  const needle = nameOrId.trim().toLowerCase()
  if (!needle) return undefined

  return PROVIDER_BY_KEY.get(needle)
}

/**
 * Filters providers by a free-text search query matching name, aliases, or group.
 */
export function searchProviders(query: string): FinancialProvider[] {
  const q = query.trim().toLowerCase()
  if (!q) return FINANCIAL_PROVIDERS

  return FINANCIAL_PROVIDERS.filter((p) => {
    if (p.name.toLowerCase().includes(q)) return true
    if (p.group.toLowerCase().includes(q)) return true
    if (p.aliases?.some((a) => a.toLowerCase().includes(q))) return true
    return false
  })
}

export interface FscsBankingGroup {
  groupKey: string
  groupName: string
  brandName: string
  isSharedLicence: boolean
}

interface SharedFscsLicenceDefinition {
  groupKey: string
  groupName: string
  providerIds: string[]
  rawAliases: Array<{ alias: string; brandName: string }>
}

/**
 * Known UK PRA/FSCS shared banking licence groups where multiple consumer brands
 * share a single £120,000 (£240,000 joint) deposit protection limit.
 *
 * Separate UK licences intentionally NOT merged:
 * - Lloyds Bank plc (`lloyds`) vs Bank of Scotland plc (`halifax` / Bank of Scotland)
 * - NatWest Bank plc (`natwest`) vs Royal Bank of Scotland plc (`rbs`)
 */
const UK_SHARED_FSCS_LICENCES: SharedFscsLicenceDefinition[] = [
  {
    groupKey: 'hsbc-uk-plc',
    groupName: 'HSBC UK Bank plc',
    providerIds: ['hsbc', 'first-direct'],
    rawAliases: [
      { alias: 'm&s bank', brandName: 'M&S Bank' },
      { alias: 'marks & spencer bank', brandName: 'M&S Bank' },
      { alias: 'marks and spencer bank', brandName: 'M&S Bank' }
    ]
  },
  {
    groupKey: 'bank-of-scotland-plc',
    groupName: 'Bank of Scotland plc',
    providerIds: ['halifax'],
    rawAliases: [
      { alias: 'bank of scotland', brandName: 'Bank of Scotland' },
      { alias: 'bos', brandName: 'Bank of Scotland' },
      { alias: 'bm savings', brandName: 'BM Savings' },
      { alias: 'birmingham midshires', brandName: 'BM Savings' }
    ]
  },
  {
    groupKey: 'natwest-plc',
    groupName: 'NatWest Bank plc',
    providerIds: ['natwest'],
    rawAliases: [
      { alias: 'ulster bank', brandName: 'Ulster Bank' },
      { alias: 'mettle', brandName: 'Mettle' }
    ]
  },
  {
    groupKey: 'santander-uk-plc',
    groupName: 'Santander UK plc',
    providerIds: ['santander'],
    rawAliases: [{ alias: 'cahoot', brandName: 'Cahoot' }]
  },
  {
    groupKey: 'virgin-money-clydesdale',
    groupName: 'Virgin Money / Clydesdale Bank',
    providerIds: ['virgin-money'],
    rawAliases: [
      { alias: 'clydesdale bank', brandName: 'Clydesdale Bank' },
      { alias: 'yorkshire bank', brandName: 'Yorkshire Bank' }
    ]
  },
  {
    groupKey: 'coop-bank-plc',
    groupName: 'The Co-operative Bank',
    providerIds: ['coop-bank'],
    rawAliases: [
      { alias: 'smile', brandName: 'Smile' },
      { alias: 'smile bank', brandName: 'Smile' }
    ]
  },
  {
    groupKey: 'yorkshire-bs',
    groupName: 'Yorkshire Building Society',
    providerIds: ['yorkshire', 'accord-mortgages'],
    rawAliases: [
      { alias: 'chelsea building society', brandName: 'Chelsea Building Society' },
      { alias: 'norwich & peterborough', brandName: 'Norwich & Peterborough' },
      { alias: 'n&p', brandName: 'Norwich & Peterborough' }
    ]
  }
]

const FSCS_GROUP_BY_PROVIDER_ID = new Map<string, { groupKey: string; groupName: string }>()
const FSCS_GROUP_BY_RAW_ALIAS = new Map<
  string,
  { groupKey: string; groupName: string; brandName: string }
>()

for (const def of UK_SHARED_FSCS_LICENCES) {
  for (const id of def.providerIds) {
    FSCS_GROUP_BY_PROVIDER_ID.set(id.toLowerCase(), {
      groupKey: def.groupKey,
      groupName: def.groupName
    })
  }
  for (const entry of def.rawAliases) {
    FSCS_GROUP_BY_RAW_ALIAS.set(entry.alias.toLowerCase(), {
      groupKey: def.groupKey,
      groupName: def.groupName,
      brandName: entry.brandName
    })
  }
}

/**
 * Resolves a stored institution name to its canonical UK FSCS banking licence group.
 * Normalizes known provider aliases via `findProvider` first, then maps brands that
 * share a UK PRA/FSCS banking licence to a shared group key and licence name.
 */
export function resolveFscsBankingGroup(institutionName: string): FscsBankingGroup {
  const trimmed = institutionName.trim()
  const lower = trimmed.toLowerCase()

  const provider = findProvider(trimmed)
  if (provider) {
    const shared = FSCS_GROUP_BY_PROVIDER_ID.get(provider.id.toLowerCase())
    if (shared) {
      return {
        groupKey: shared.groupKey,
        groupName: shared.groupName,
        brandName: provider.name,
        isSharedLicence: true
      }
    }
    return {
      groupKey: provider.id,
      groupName: provider.name,
      brandName: provider.name,
      isSharedLicence: false
    }
  }

  const rawShared = FSCS_GROUP_BY_RAW_ALIAS.get(lower)
  if (rawShared) {
    return {
      groupKey: rawShared.groupKey,
      groupName: rawShared.groupName,
      brandName: rawShared.brandName,
      isSharedLicence: true
    }
  }

  return {
    groupKey: lower,
    groupName: trimmed,
    brandName: trimmed,
    isSharedLicence: false
  }
}
