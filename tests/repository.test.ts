import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { openSqliteDatabase } from '../src/main/db/connection'
import { NetTrackRepository } from '../src/main/db/repository'
import { performRollingAutoBackup } from '../src/main/services/autoBackup'
import { buildDemoDataset } from '../src/main/services/demoData'
import {
  parseCsvImport,
  parseJsonBackup,
  serializeStateToCsv,
  serializeStateToJson
} from '../src/main/services/importExport'

describe('SQLite Repository, Milestones, Security & Rolling Backups', () => {
  it('performs account CRUD, single-cell upserts, milestone CRUD, and PIN lock hashing', async () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    let state = repo.createAccount({
      name: 'Vanguard ISA',
      type: 'asset',
      category: 'Stocks & Shares ISA',
      institution: 'Vanguard'
    })
    state = repo.createAccount({
      name: 'Nationwide Mortgage',
      type: 'liability',
      category: 'Mortgage',
      institution: 'Nationwide',
      owner: 'joint',
      ownershipShare: 60
    })

    expect(state.accounts).toHaveLength(2)
    const isaId = state.accounts.find((a) => a.name === 'Vanguard ISA')!.id
    const mortAcc = state.accounts.find((a) => a.name === 'Nationwide Mortgage')!
    expect(mortAcc.owner).toBe('joint')
    expect(mortAcc.ownershipShare).toBe(60)

    state = repo.saveMonthlySnapshot({
      month: '2026-11',
      notes: '1st Nov check-in',
      entries: [
        { accountId: isaId, amountPence: 45000_00, note: 'Initial' },
        { accountId: mortAcc.id, amountPence: 190000_00 }
      ]
    })

    expect(state.snapshots).toHaveLength(1)
    expect(state.snapshots[0].month).toBe('2026-11-01')

    // Inline Matrix single-cell upsert preserves snapshot commentary & existing row note
    state = repo.upsertSingleBalance({
      month: '2026-11-01',
      accountId: isaId,
      amountPence: 46250_50
    })
    expect(state.snapshots[0].notes).toBe('1st Nov check-in')
    const updatedIsa = state.balances.find((b) => b.accountId === isaId)!
    expect(updatedIsa.amountPence).toBe(46250_50)
    expect(updatedIsa.note).toBe('Initial')

    // Saving a snapshot with clearedAccountIds deletes cleared account balance rows
    state = repo.saveMonthlySnapshot({
      month: '2026-11-01',
      notes: '1st Nov check-in',
      entries: [{ accountId: isaId, amountPence: 46250_50, note: 'Initial' }],
      clearedAccountIds: [mortAcc.id]
    })
    expect(state.balances.some((b) => b.month === '2026-11-01' && b.accountId === mortAcc.id)).toBe(false)
    expect(state.balances.some((b) => b.month === '2026-11-01' && b.accountId === isaId)).toBe(true)

    // Milestone CRUD
    state = repo.createMilestone({
      title: '£100k ISA',
      targetPence: 100000_00,
      targetType: 'account',
      targetRef: isaId
    })
    expect(state.milestones).toHaveLength(1)
    state = repo.deleteMilestone(state.milestones[0].id)
    expect(state.milestones).toHaveLength(0)

    // PIN Lock lifecycle
    expect(state.settings.hasPinLock).toBe(false)
    const pinRes = await repo.setPinLock('2468')
    expect(pinRes.success).toBe(true)
    expect(pinRes.state?.settings.hasPinLock).toBe(true)
    expect(await repo.verifyPinLock('0000')).toBe(false)
    expect(await repo.verifyPinLock('2468')).toBe(true)
    expect((await repo.clearPinLock('wrong')).success).toBe(false)
    expect((await repo.clearPinLock('2468')).success).toBe(true)
    expect(repo.getSettings().hasPinLock).toBe(false)

    db.close()
  })

  it('round-trips JSON backups (including milestones) and wide/long CSV exports & imports', () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    const demo = buildDemoDataset(new Date('2026-12-01T10:00:00Z'))
    const state = repo.replaceWithBackup(demo)
    expect(state.accounts.length).toBeGreaterThanOrEqual(6)
    expect(state.snapshots).toHaveLength(12)
    expect(state.milestones.length).toBeGreaterThanOrEqual(3)

    const json = serializeStateToJson(state)
    const parsedJson = parseJsonBackup(json)
    expect(parsedJson.accounts).toHaveLength(state.accounts.length)
    expect(parsedJson.balances).toHaveLength(state.balances.length)
    expect(parsedJson.milestones).toHaveLength(state.milestones.length)

    const wideCsv = serializeStateToCsv(state, 'wide')
    const db2 = openSqliteDatabase(':memory:')
    const repo2 = new NetTrackRepository(db2, ':memory:')
    const csvImport = parseCsvImport(wideCsv, repo2.getState())
    expect(csvImport.importedAccounts).toBe(state.accounts.length)
    expect(csvImport.importedMonths).toBe(12)
    expect(csvImport.balances).toHaveLength(state.balances.length)

    const longCsv = serializeStateToCsv(state, 'long')
    const csvLongImport = parseCsvImport(longCsv, repo2.getState())
    expect(csvLongImport.importedBalances).toBe(state.balances.length)

    db.close()
    db2.close()
  })

  it('writes rolling timestamped auto-backups and prunes old auto-backups safely', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'nettrack-backup-test-'))
    try {
      const db = openSqliteDatabase(':memory:')
      const repo = new NetTrackRepository(db, ':memory:')
      repo.createAccount({ name: 'Cash', type: 'asset', category: 'Savings' })

      // Keep an unrelated user file in the folder to ensure pruning never touches it
      writeFileSync(join(tempDir, 'my-notes.txt'), 'keep me', 'utf-8')

      for (let i = 0; i < 4; i++) {
        const res = performRollingAutoBackup(repo.getState(), tempDir, 2)
        expect(res.success).toBe(true)
        await new Promise((r) => setTimeout(r, 5))
      }

      const files = readdirSync(tempDir)
      expect(files).toContain('my-notes.txt')
      const autoFiles = files.filter((f) => f.startsWith('net-track-auto-'))
      expect(autoFiles).toHaveLength(2)

      db.close()
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('persists UK tax-year allowances & monthly essential expenses across JSON backup/restore', () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    repo.updateSettings({ monthlyEssentialExpensesPence: 2750_00 })
    const state = repo.upsertTaxYearAllowance({
      taxYear: '2026/27',
      owner: 'me',
      isaUsedPence: 12000_00,
      lisaUsedPence: 4000_00,
      pensionUsedPence: 22000_00,
      pensionLimitPence: 60000_00
    })

    expect(state.settings.monthlyEssentialExpensesPence).toBe(2750_00)
    expect(state.taxYearAllowances).toHaveLength(1)
    expect(state.taxYearAllowances[0].isaUsedPence).toBe(12000_00)
    expect(state.taxYearAllowances[0].lisaUsedPence).toBe(4000_00)

    const json = serializeStateToJson(state)
    const parsed = parseJsonBackup(json)

    const db2 = openSqliteDatabase(':memory:')
    const repo2 = new NetTrackRepository(db2, ':memory:')
    const restored = repo2.replaceWithBackup(parsed)

    expect(restored.settings.monthlyEssentialExpensesPence).toBe(2750_00)
    expect(restored.taxYearAllowances).toHaveLength(1)
    expect(restored.taxYearAllowances[0].pensionUsedPence).toBe(22000_00)

    db.close()
    db2.close()
  })

  it('supports unified multi-property CRUD, mortgage deal dates, legacy migration, and v3 backup round-trip', () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    // Create a mortgaged property with start date + deal length (auto-computes end date)
    let state = repo.createProperty({
      name: 'Primary Residence',
      address: '10 Downing St',
      valuationSource: 'Zoopla',
      owner: 'joint',
      ownershipShare: 60,
      hasMortgage: true,
      mortgageLender: 'Nationwide',
      mortgageDealType: 'fixed',
      interestRatePercent: 4.39,
      dealLengthMonths: 60,
      dealStartDate: '2024-05-01',
      monthlyPaymentPence: 1450_00,
      remainingTermMonths: 300
    })

    // Create a second mortgage-free property
    state = repo.createProperty({
      name: 'Coastal Cottage',
      valuationSource: 'Rightmove',
      owner: 'me',
      hasMortgage: false
    })

    expect(state.properties).toHaveLength(2)
    // Primary Residence creates 2 linked accounts (asset + mortgage); Coastal Cottage creates 1 (asset only)
    expect(state.accounts).toHaveLength(3)

    const primary = state.properties.find((p) => p.name === 'Primary Residence')!
    expect(primary.dealEndDate).toBe('2029-05-01')
    expect(primary.interestRatePercent).toBe(4.39)
    expect(primary.mortgageAccountId).toBeTruthy()
    expect(primary.ownershipShare).toBe(60)

    const linkedAsset = state.accounts.find((a) => a.id === primary.assetAccountId)!
    const linkedMortgage = state.accounts.find((a) => a.id === primary.mortgageAccountId)!
    expect(linkedAsset.category).toBe('Property')
    expect(linkedAsset.ownershipShare).toBe(60)
    expect(linkedMortgage.category).toBe('Mortgage')
    expect(linkedMortgage.institution).toBe('Nationwide')
    expect(linkedMortgage.ownershipShare).toBe(60)

    const cottage = state.properties.find((p) => p.name === 'Coastal Cottage')!
    expect(cottage.hasMortgage).toBe(false)
    expect(cottage.mortgageAccountId).toBeNull()

    // Log monthly balances for Primary Residence
    state = repo.saveMonthlySnapshot({
      month: '2026-12-01',
      entries: [
        { accountId: primary.assetAccountId, amountPence: 350000_00 },
        { accountId: primary.mortgageAccountId!, amountPence: 210000_00 },
        { accountId: cottage.assetAccountId, amountPence: 180000_00 }
      ]
    })

    // Round-trip JSON backup v3 preserves all property deal metadata
    const json = serializeStateToJson(state)
    const parsed = parseJsonBackup(json)
    expect(parsed.version).toBe(3)
    expect(parsed.properties).toHaveLength(2)

    const db2 = openSqliteDatabase(':memory:')
    const repo2 = new NetTrackRepository(db2, ':memory:')
    const restored = repo2.replaceWithBackup(parsed)
    const restoredPrimary = restored.properties.find((p) => p.name === 'Primary Residence')!
    expect(restoredPrimary.interestRatePercent).toBe(4.39)
    expect(restoredPrimary.dealStartDate).toBe('2024-05-01')
    expect(restoredPrimary.dealEndDate).toBe('2029-05-01')
    expect(restoredPrimary.monthlyPaymentPence).toBe(1450_00)
    expect(restoredPrimary.remainingTermMonths).toBe(300)

    // Restoring a legacy backup (without properties array) auto-pairs Property + Mortgage accounts
    const legacyBackup = {
      ...parsed,
      version: 2 as const,
      properties: undefined
    }
    const db3 = openSqliteDatabase(':memory:')
    const repo3 = new NetTrackRepository(db3, ':memory:')
    const migrated = repo3.replaceWithBackup(legacyBackup)
    expect(migrated.properties).toHaveLength(2)
    const migratedPrimary = migrated.properties.find((p) => p.assetAccountId === primary.assetAccountId)!
    expect(migratedPrimary.mortgageAccountId).toBe(primary.mortgageAccountId)
    expect(migratedPrimary.mortgageLender).toBe('Nationwide')

    // Toggling hasMortgage off on a property with historical balances archives mortgage & preserves balances
    state = repo.updateProperty({ id: primary.id, hasMortgage: false })
    const updatedPrimary = state.properties.find((p) => p.id === primary.id)!
    expect(updatedPrimary.hasMortgage).toBe(false)
    expect(state.accounts.find((a) => a.id === primary.mortgageAccountId)?.isArchived).toBe(true)
    expect(state.balances.some((b) => b.accountId === primary.mortgageAccountId)).toBe(true)

    // Deleting a property deletes its linked accounts and balances
    state = repo.deleteProperty(cottage.id)
    expect(state.properties).toHaveLength(1)
    expect(state.accounts.some((a) => a.id === cottage.assetAccountId)).toBe(false)

    db.close()
    db2.close()
    db3.close()
  })

  it('persists optional liability interest rates and excludeFromDashboard flag across CRUD and JSON backups', () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    let state = repo.createAccount({
      name: 'Personal Loan',
      type: 'liability',
      category: 'Personal Loan',
      institution: 'NatWest',
      interestRatePercent: 6.9,
      excludeFromDashboard: true
    })
    state = repo.createAccount({
      name: '0% Credit Card',
      type: 'liability',
      category: 'Credit Card',
      interestRatePercent: 0
    })
    state = repo.createAccount({
      name: 'Cash Savings',
      type: 'asset',
      category: 'Savings',
      interestRatePercent: 5.0 // ignored on assets
    })

    const loan = state.accounts.find((a) => a.name === 'Personal Loan')!
    const card = state.accounts.find((a) => a.name === '0% Credit Card')!
    const savings = state.accounts.find((a) => a.name === 'Cash Savings')!

    expect(loan.interestRatePercent).toBe(6.9)
    expect(loan.excludeFromDashboard).toBe(true)
    expect(card.interestRatePercent).toBe(0)
    expect(card.excludeFromDashboard).toBe(false)
    expect(savings.interestRatePercent).toBeNull()
    expect(savings.excludeFromDashboard).toBe(false)

    // Update interest rate and toggle excludeFromDashboard
    state = repo.updateAccount({
      id: loan.id,
      interestRatePercent: 5.45,
      excludeFromDashboard: false
    })
    state = repo.updateAccount({
      id: savings.id,
      excludeFromDashboard: true
    })
    expect(state.accounts.find((a) => a.id === loan.id)!.interestRatePercent).toBe(5.45)
    expect(state.accounts.find((a) => a.id === loan.id)!.excludeFromDashboard).toBe(false)
    expect(state.accounts.find((a) => a.id === savings.id)!.excludeFromDashboard).toBe(true)

    // Clear optional interest rate to null
    state = repo.updateAccount({ id: card.id, interestRatePercent: null })
    expect(state.accounts.find((a) => a.id === card.id)!.interestRatePercent).toBeNull()

    // Round-trip via JSON backup
    const json = serializeStateToJson(state)
    const parsed = parseJsonBackup(json)
    const db2 = openSqliteDatabase(':memory:')
    const repo2 = new NetTrackRepository(db2, ':memory:')
    const restored = repo2.replaceWithBackup(parsed)

    expect(restored.accounts.find((a) => a.id === loan.id)!.interestRatePercent).toBe(5.45)
    expect(restored.accounts.find((a) => a.id === loan.id)!.excludeFromDashboard).toBe(false)
    expect(restored.accounts.find((a) => a.id === savings.id)!.excludeFromDashboard).toBe(true)
    expect(restored.accounts.find((a) => a.id === card.id)!.interestRatePercent).toBeNull()

    db.close()
    db2.close()
  })

  it('skips orphaned balances, deduplicates normalized snapshot months, preserves wide CSV notes, and rejects invalid ISO dates', () => {
    const db = openSqliteDatabase(':memory:')
    const repo = new NetTrackRepository(db, ':memory:')

    const baseAcc = repo.createAccount({
      name: 'Main Savings',
      type: 'asset',
      category: 'Savings'
    }).accounts[0]

    // Backup with orphaned balance, duplicate normalized snapshot months ('2026-04' + '2026-04-01'), and invalid ISO deal date
    const restored = repo.replaceWithBackup({
      accounts: [baseAcc],
      properties: [
        {
          id: 'p1',
          name: 'Invalid Date Home',
          address: '',
          valuationSource: '',
          color: '#f59e0b',
          owner: 'me',
          ownershipShare: 100,
          assetAccountId: baseAcc.id,
          mortgageAccountId: null,
          hasMortgage: false,
          mortgageLender: '',
          mortgageDealType: '',
          interestRatePercent: null,
          dealLengthMonths: null,
          dealStartDate: '2026-02-31', // invalid calendar date
          dealEndDate: '2026-04-30',
          monthlyPaymentPence: null,
          remainingTermMonths: null,
          displayOrder: 0,
          isArchived: false,
          createdAt: '',
          updatedAt: ''
        }
      ],
      snapshots: [
        { month: '2026-04', notes: 'April note', updatedAt: '' },
        { month: '2026-04-01', notes: '', updatedAt: '' }
      ],
      balances: [
        { month: '2026-04-01', accountId: baseAcc.id, amountPence: 5000_00, note: 'Kept note', updatedAt: '' },
        { month: '2026-04-01', accountId: 'non-existent-id', amountPence: 999_00, note: '', updatedAt: '' }
      ]
    })

    expect(restored.snapshots).toHaveLength(1)
    expect(restored.snapshots[0].notes).toBe('April note')
    expect(restored.balances).toHaveLength(1)
    expect(restored.properties[0].dealStartDate).toBe('')
    expect(restored.properties[0].dealEndDate).toBe('2026-04-30')

    // Wide CSV re-import preserves existing notes
    const wideCsv = serializeStateToCsv(restored, 'wide')
    const reimported = parseCsvImport(wideCsv, restored)
    expect(reimported.balances[0].note).toBe('Kept note')

    db.close()
  })

  it('rejects unrelated JSON and malformed account or balance entries in parseJsonBackup', () => {
    expect(() => parseJsonBackup('null')).toThrow(/expected a JSON object/i)
    expect(() => parseJsonBackup('[]')).toThrow(/expected a JSON object/i)
    expect(() => parseJsonBackup('"hello"')).toThrow(/expected a JSON object/i)

    // Missing or wrong app marker
    expect(() => parseJsonBackup(JSON.stringify({ accounts: [], balances: [] }))).toThrow(
      'Invalid NetTrack backup file: unrecognized format (missing app: "net-track").'
    )
    expect(() =>
      parseJsonBackup(JSON.stringify({ app: 'other-app', accounts: [], balances: [] }))
    ).toThrow('Invalid NetTrack backup file: unrecognized format (missing app: "net-track").')

    // Missing accounts/balances arrays
    expect(() =>
      parseJsonBackup(JSON.stringify({ app: 'net-track', accounts: [] }))
    ).toThrow(/missing accounts or balances arrays/i)

    // Malformed account entries
    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [null],
          balances: []
        })
      )
    ).toThrow(/malformed account entry at index 0/i)

    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [{ id: '  ', name: 'Savings' }],
          balances: []
        })
      )
    ).toThrow(/malformed account entry at index 0/i)

    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [{ id: 'a1', name: '' }],
          balances: []
        })
      )
    ).toThrow(/malformed account entry at index 0/i)

    // Malformed balance entries
    const validAccount = { id: 'a1', name: 'Savings' }
    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [validAccount],
          balances: ['bad-entry']
        })
      )
    ).toThrow(/malformed balance entry at index 0/i)

    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [validAccount],
          balances: [{ month: '2026-12-01', accountId: 'a1', amountPence: '1000' }]
        })
      )
    ).toThrow(/malformed balance entry at index 0/i)

    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [validAccount],
          balances: [{ month: '', accountId: 'a1', amountPence: 1000 }]
        })
      )
    ).toThrow(/malformed balance entry at index 0/i)

    expect(() =>
      parseJsonBackup(
        JSON.stringify({
          app: 'net-track',
          accounts: [validAccount],
          balances: [{ month: '2026-12-01', accountId: '', amountPence: 1000 }]
        })
      )
    ).toThrow(/malformed balance entry at index 0/i)
  })

  it('cancels pending debounced auto-backups on clearAllData and replaceWithBackup and supports pre-restore safety backups', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'nettrack-autobackup-race-'))
    const dbPath = join(tempDir, 'test.sqlite')
    const backupDir = join(tempDir, 'backups')
    const db = openSqliteDatabase(dbPath)
    vi.useFakeTimers()

    try {
      const repo = new NetTrackRepository(db, dbPath)
      repo.updateSettings({ autoBackupEnabled: true, autoBackupDir: backupDir })

      // Empty DB should skip pre-restore safety backup
      expect(repo.createPreRestoreSafetyBackup().success).toBe(false)

      const acc = repo.createAccount({ name: 'Current', type: 'asset', category: 'Current Account' })
        .accounts[0]

      // Schedules a 3000ms debounced auto-backup
      repo.saveMonthlySnapshot({
        month: '2026-12-01',
        entries: [{ accountId: acc.id, amountPence: 5000_00 }]
      })

      // Clearing all data should cancel the pending stale auto-backup
      repo.clearAllData()
      await vi.advanceTimersByTimeAsync(5000)

      expect(() => readdirSync(backupDir)).toThrow()

      // Schedule another debounced auto-backup, then immediately replaceWithBackup
      const acc2 = repo.createAccount({ name: 'ISA', type: 'asset', category: 'Cash ISA' })
        .accounts[0]
      repo.saveMonthlySnapshot({
        month: '2026-12-01',
        entries: [{ accountId: acc2.id, amountPence: 12000_00 }]
      })

      // Pre-restore safety backup should capture the current non-empty state
      const safetyRes = repo.createPreRestoreSafetyBackup()
      expect(safetyRes.success).toBe(true)
      const beforeRestoreFiles = readdirSync(backupDir).filter((f) =>
        f.startsWith('net-track-auto-')
      )
      expect(beforeRestoreFiles).toHaveLength(1)

      // Replacing with backup cancels the pending debounced auto-backup from saveMonthlySnapshot
      repo.replaceWithBackup({
        accounts: [acc2],
        snapshots: [],
        balances: []
      })
      await vi.advanceTimersByTimeAsync(5000)

      const afterRestoreFiles = readdirSync(backupDir).filter((f) =>
        f.startsWith('net-track-auto-')
      )
      expect(afterRestoreFiles).toHaveLength(1)
    } finally {
      vi.useRealTimers()
      db.close()
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
