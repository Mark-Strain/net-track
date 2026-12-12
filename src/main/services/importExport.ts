import { randomUUID } from 'crypto'
import {
  Account,
  AccountBalance,
  AppStatePayload,
  CATEGORY_COLORS,
  Milestone,
  MonthlySnapshot,
  Property,
  TaxYearAllowance
} from '../../shared/types'
import { normalizeMonthKey, parseGBPToPence, penceToInputString } from '../../shared/currency'

export interface JsonBackupFile {
  app: 'net-track'
  version: 1 | 2 | 3
  exportedAt: string
  accounts: Account[]
  properties?: Property[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  milestones?: Milestone[]
  taxYearAllowances?: TaxYearAllowance[]
  settings?: Partial<AppStatePayload['settings']>
}

export function serializeStateToJson(state: AppStatePayload): string {
  const backup: JsonBackupFile = {
    app: 'net-track',
    version: 3,
    exportedAt: new Date().toISOString(),
    accounts: state.accounts,
    properties: state.properties,
    snapshots: state.snapshots,
    balances: state.balances,
    milestones: state.milestones,
    taxYearAllowances: state.taxYearAllowances,
    settings: {
      theme: state.settings.theme,
      showPence: state.settings.showPence,
      privacyMode: state.settings.privacyMode,
      monthlyEssentialExpensesPence: state.settings.monthlyEssentialExpensesPence
    }
  }
  return JSON.stringify(backup, null, 2)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseJsonBackup(rawJson: string): JsonBackupFile {
  const parsed: unknown = JSON.parse(rawJson)
  if (!isPlainObject(parsed)) {
    throw new Error('Invalid NetTrack backup file: expected a JSON object.')
  }
  if (parsed.app !== 'net-track') {
    throw new Error(
      'Invalid NetTrack backup file: unrecognized format (missing app: "net-track").'
    )
  }
  if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.balances)) {
    throw new Error('Invalid NetTrack backup file: missing accounts or balances arrays.')
  }

  for (let i = 0; i < parsed.accounts.length; i++) {
    const acc = parsed.accounts[i]
    if (
      !isPlainObject(acc) ||
      typeof acc.id !== 'string' ||
      acc.id.trim().length === 0 ||
      typeof acc.name !== 'string' ||
      acc.name.trim().length === 0
    ) {
      throw new Error(
        `Invalid NetTrack backup file: malformed account entry at index ${i} (expected non-empty string id and name).`
      )
    }
  }

  for (let i = 0; i < parsed.balances.length; i++) {
    const bal = parsed.balances[i]
    if (
      !isPlainObject(bal) ||
      typeof bal.month !== 'string' ||
      bal.month.trim().length === 0 ||
      typeof bal.accountId !== 'string' ||
      bal.accountId.trim().length === 0 ||
      typeof bal.amountPence !== 'number' ||
      !Number.isFinite(bal.amountPence)
    ) {
      throw new Error(
        `Invalid NetTrack backup file: malformed balance entry at index ${i} (expected string month, string accountId, and finite number amountPence).`
      )
    }
  }

  return {
    app: 'net-track',
    version: parsed.version === 3 ? 3 : parsed.version === 2 ? 2 : 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    accounts: parsed.accounts as Account[],
    properties: Array.isArray(parsed.properties) ? (parsed.properties as Property[]) : undefined,
    snapshots: Array.isArray(parsed.snapshots) ? (parsed.snapshots as MonthlySnapshot[]) : [],
    balances: parsed.balances as AccountBalance[],
    milestones: Array.isArray(parsed.milestones) ? (parsed.milestones as Milestone[]) : [],
    taxYearAllowances: Array.isArray(parsed.taxYearAllowances)
      ? (parsed.taxYearAllowances as TaxYearAllowance[])
      : [],
    settings: isPlainObject(parsed.settings)
      ? (parsed.settings as Partial<AppStatePayload['settings']>)
      : undefined
  }
}

function escapeCsvCell(value: string, neutralizeFormula = false): string {
  const safe =
    neutralizeFormula && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false

  const text = csvText.replace(/^\uFEFF/, '') // Strip UTF-8 BOM if present

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        currentCell += ch
      }
    } else {
      if (ch === '"') {
        inQuotes = true
      } else if (ch === ',') {
        currentRow.push(currentCell)
        currentCell = ''
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++
        currentRow.push(currentCell)
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
      } else if (ch === '\n') {
        currentRow.push(currentCell)
        rows.push(currentRow)
        currentRow = []
        currentCell = ''
      } else {
        currentCell += ch
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell)
    rows.push(currentRow)
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

/**
 * Exports either:
 * - 'wide': Spreadsheet grid (Account Name, Type, Category, Institution, 2026-01-01, 2026-02-01, ...)
 * - 'long': Tidy row-per-balance (Month, Account Name, Type, Category, Institution, Balance GBP, Note)
 */
export function serializeStateToCsv(state: AppStatePayload, mode: 'wide' | 'long'): string {
  const months = Array.from(
    new Set([...state.snapshots.map((s) => s.month), ...state.balances.map((b) => b.month)])
  ).sort()

  const balMap = new Map<string, AccountBalance>()
  for (const b of state.balances) {
    balMap.set(`${b.month}::${b.accountId}`, b)
  }

  if (mode === 'wide') {
    const header = ['Account Name', 'Type', 'Category', 'Institution', ...months]
    const lines = [header.map((h) => escapeCsvCell(h)).join(',')]

    for (const acc of state.accounts) {
      const cells = [
        escapeCsvCell(acc.name, true),
        escapeCsvCell(acc.type),
        escapeCsvCell(acc.category, true),
        escapeCsvCell(acc.institution, true),
        ...months.map((m) => {
          const entry = balMap.get(`${m}::${acc.id}`)
          return escapeCsvCell(entry !== undefined ? penceToInputString(entry.amountPence) : '')
        })
      ]
      lines.push(cells.join(','))
    }
    return lines.join('\r\n')
  }

  // 'long' format
  const accById = new Map(state.accounts.map((a) => [a.id, a]))
  const header = [
    'Month',
    'Account Name',
    'Type',
    'Category',
    'Institution',
    'Balance GBP',
    'Note'
  ]
  const lines = [header.map((h) => escapeCsvCell(h)).join(',')]

  const sortedBalances = [...state.balances].sort((a, b) =>
    a.month !== b.month ? a.month.localeCompare(b.month) : a.accountId.localeCompare(b.accountId)
  )

  for (const bal of sortedBalances) {
    const acc = accById.get(bal.accountId)
    if (!acc) continue
    const cells = [
      escapeCsvCell(bal.month),
      escapeCsvCell(acc.name, true),
      escapeCsvCell(acc.type),
      escapeCsvCell(acc.category, true),
      escapeCsvCell(acc.institution, true),
      escapeCsvCell(penceToInputString(bal.amountPence)),
      escapeCsvCell(bal.note, true)
    ]
    lines.push(cells.join(','))
  }

  return lines.join('\r\n')
}

export function generateCsvTemplate(): string {
  return [
    'Account Name,Type,Category,Institution,2026-10-01,2026-11-01,2026-12-01',
    'Everyday Current Account,asset,Current Account,Monzo,2500.00,2650.00,2900.00',
    'Stocks & Shares ISA,asset,Stocks & Shares ISA,Vanguard,32000.00,33150.00,34200.00',
    'Home Mortgage,liability,Mortgage,Nationwide,185000.00,184350.00,183700.00'
  ].join('\r\n')
}

/**
 * Parses either a Wide CSV (Account Name, Type, Category, [Institution], Month1, Month2...)
 * or a Long CSV (Month, Account Name, Type, Category, [Institution], Balance GBP, [Note])
 * and merges with existing accounts by case-insensitive Account Name.
 */
export function parseCsvImport(
  csvText: string,
  existingState: AppStatePayload
): {
  accounts: Account[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  importedAccounts: number
  importedMonths: number
  importedBalances: number
} {
  const rows = parseCsvRows(csvText)
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.')
  }

  const now = new Date().toISOString()
  const headers = rows[0].map((h) => h.trim())
  const lowerHeaders = headers.map((h) => h.toLowerCase())

  const accounts = [...existingState.accounts]
  const accountByName = new Map<string, Account>()
  const accountByNameAndType = new Map<string, Account>()
  for (const acc of accounts) {
    const nameKey = acc.name.trim().toLowerCase()
    if (!accountByName.has(nameKey)) {
      accountByName.set(nameKey, acc)
    }
    accountByNameAndType.set(`${nameKey}::${acc.type}`, acc)
  }

  const snapshotMap = new Map<string, MonthlySnapshot>()
  for (const s of existingState.snapshots) {
    snapshotMap.set(s.month, s)
  }

  const balanceMap = new Map<string, AccountBalance>()
  for (const b of existingState.balances) {
    balanceMap.set(`${b.month}::${b.accountId}`, b)
  }

  let newAccountCount = 0
  const touchedMonths = new Set<string>()
  let importedBalances = 0

  const getOrCreateAccount = (
    nameRaw: string,
    typeRaw: string,
    categoryRaw: string,
    institutionRaw: string,
    hasTypeColumn = true
  ): Account => {
    const name = nameRaw.trim()
    const key = name.toLowerCase()
    const type: 'asset' | 'liability' =
      typeRaw.trim().toLowerCase().startsWith('liab') || typeRaw.trim().toLowerCase() === 'debt'
        ? 'liability'
        : 'asset'

    const existing = hasTypeColumn
      ? (accountByNameAndType.get(`${key}::${type}`) ?? accountByName.get(key))
      : accountByName.get(key)
    if (existing && (!hasTypeColumn || existing.type === type)) {
      return existing
    }

    const category = categoryRaw.trim() || (type === 'asset' ? 'Other Asset' : 'Other Liability')

    const created: Account = {
      id: randomUUID(),
      name,
      type,
      category,
      institution: institutionRaw.trim(),
      color: CATEGORY_COLORS[category] ?? (type === 'asset' ? '#10b981' : '#ef4444'),
      owner: 'me',
      ownershipShare: 100,
      interestRatePercent: null,
      excludeFromDashboard: false,
      displayOrder: accounts.length,
      isArchived: false,
      createdAt: now,
      updatedAt: now
    }
    accounts.push(created)
    if (!accountByName.has(key)) {
      accountByName.set(key, created)
    }
    accountByNameAndType.set(`${key}::${type}`, created)
    newAccountCount++
    return created
  }

  // Detect Long vs Wide CSV
  const monthColIdx = lowerHeaders.findIndex((h) => h === 'month' || h === 'date')
  const nameColIdx = lowerHeaders.findIndex(
    (h) => h === 'account name' || h === 'account' || h === 'name'
  )

  if (nameColIdx === -1) {
    throw new Error('CSV must include an "Account Name" (or "Account") column.')
  }

  const typeColIdx = lowerHeaders.findIndex((h) => h === 'type')
  const catColIdx = lowerHeaders.findIndex((h) => h === 'category')
  const instColIdx = lowerHeaders.findIndex((h) => h === 'institution' || h === 'provider')

  if (monthColIdx !== -1) {
    // Long format
    const balColIdx = lowerHeaders.findIndex(
      (h) =>
        h.includes('balance') ||
        h.includes('amount') ||
        h.includes('value') ||
        h.includes('gbp') ||
        h.includes('£')
    )
    if (balColIdx === -1) {
      throw new Error(
        'Long-format CSV must include a "Balance GBP" (or "Balance" / "Amount") column.'
      )
    }
    const noteColIdx = lowerHeaders.findIndex((h) => h === 'note' || h === 'notes')

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r]
      const nameVal = (row[nameColIdx] ?? '').trim()
      const monthVal = (row[monthColIdx] ?? '').trim()
      const balVal = (row[balColIdx] ?? '').trim()
      if (!nameVal || !monthVal || !balVal) continue

      const month = normalizeMonthKey(monthVal)
      const pence = parseGBPToPence(balVal)
      if (pence === null) continue

      const acc = getOrCreateAccount(
        nameVal,
        typeColIdx !== -1 ? (row[typeColIdx] ?? '') : 'asset',
        catColIdx !== -1 ? (row[catColIdx] ?? '') : '',
        instColIdx !== -1 ? (row[instColIdx] ?? '') : '',
        typeColIdx !== -1
      )

      if (!snapshotMap.has(month)) {
        snapshotMap.set(month, { month, notes: '', updatedAt: now })
      }
      balanceMap.set(`${month}::${acc.id}`, {
        month,
        accountId: acc.id,
        amountPence: pence,
        note: noteColIdx !== -1 ? (row[noteColIdx] ?? '').trim() : '',
        updatedAt: now
      })
      touchedMonths.add(month)
      importedBalances++
    }
  } else {
    // Wide format: identify all columns whose headers parse as valid months
    const monthCols: Array<{ colIdx: number; month: string }> = []
    headers.forEach((h, idx) => {
      if (idx === nameColIdx || idx === typeColIdx || idx === catColIdx || idx === instColIdx) {
        return
      }
      try {
        const m = normalizeMonthKey(h)
        monthCols.push({ colIdx: idx, month: m })
      } catch {
        // Ignore non-date metadata columns
      }
    })

    if (monthCols.length === 0) {
      throw new Error(
        'No month columns found in CSV header. Use YYYY-MM-01 or YYYY-MM column headers (e.g. 2026-12-01).'
      )
    }

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r]
      const nameVal = (row[nameColIdx] ?? '').trim()
      if (!nameVal) continue

      const acc = getOrCreateAccount(
        nameVal,
        typeColIdx !== -1 ? (row[typeColIdx] ?? '') : 'asset',
        catColIdx !== -1 ? (row[catColIdx] ?? '') : '',
        instColIdx !== -1 ? (row[instColIdx] ?? '') : '',
        typeColIdx !== -1
      )

      for (const { colIdx, month } of monthCols) {
        const cellVal = (row[colIdx] ?? '').trim()
        if (!cellVal) continue
        const pence = parseGBPToPence(cellVal)
        if (pence === null) continue

        if (!snapshotMap.has(month)) {
          snapshotMap.set(month, { month, notes: '', updatedAt: now })
        }
        const balKey = `${month}::${acc.id}`
        balanceMap.set(balKey, {
          month,
          accountId: acc.id,
          amountPence: pence,
          note: balanceMap.get(balKey)?.note ?? '',
          updatedAt: now
        })
        touchedMonths.add(month)
        importedBalances++
      }
    }
  }

  return {
    accounts,
    snapshots: Array.from(snapshotMap.values()),
    balances: Array.from(balanceMap.values()),
    importedAccounts: newAccountCount,
    importedMonths: touchedMonths.size,
    importedBalances
  }
}
