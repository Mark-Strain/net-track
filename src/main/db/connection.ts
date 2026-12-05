import { randomUUID } from 'crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'fs'
import { dirname } from 'path'

export function openSqliteDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true })
  }

  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA synchronous = NORMAL;')

  runMigrations(db)
  return db
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;')
  try {
    const result = fn()
    db.exec('COMMIT;')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK;')
    } catch {
      // Ignore rollback error if transaction already aborted
    }
    throw err
  }
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('asset', 'liability')),
      category TEXT NOT NULL,
      institution TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#10b981',
      owner TEXT NOT NULL DEFAULT 'me',
      ownership_share INTEGER NOT NULL DEFAULT 100,
      interest_rate_percent REAL,
      exclude_from_dashboard INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monthly_snapshots (
      month TEXT PRIMARY KEY,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS account_balances (
      month TEXT NOT NULL REFERENCES monthly_snapshots(month) ON DELETE CASCADE,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      amount_pence INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (month, account_id)
    );

    CREATE INDEX IF NOT EXISTS idx_account_balances_account ON account_balances(account_id);
    CREATE INDEX IF NOT EXISTS idx_account_balances_month ON account_balances(month);

    CREATE TABLE IF NOT EXISTS milestones (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      target_pence INTEGER NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'net_worth',
      target_ref TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#10b981',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tax_year_allowances (
      tax_year TEXT NOT NULL,
      owner TEXT NOT NULL DEFAULT 'me' CHECK (owner IN ('me', 'partner')),
      isa_used_pence INTEGER NOT NULL DEFAULT 0,
      lisa_used_pence INTEGER NOT NULL DEFAULT 0,
      pension_used_pence INTEGER NOT NULL DEFAULT 0,
      pension_limit_pence INTEGER NOT NULL DEFAULT 6000000,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tax_year, owner)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS properties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      valuation_source TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#f59e0b',
      owner TEXT NOT NULL DEFAULT 'me',
      ownership_share INTEGER NOT NULL DEFAULT 100,
      asset_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      mortgage_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      has_mortgage INTEGER NOT NULL DEFAULT 1,
      mortgage_lender TEXT NOT NULL DEFAULT '',
      mortgage_deal_type TEXT NOT NULL DEFAULT '',
      interest_rate_percent REAL,
      deal_length_months INTEGER,
      deal_start_date TEXT NOT NULL DEFAULT '',
      deal_end_date TEXT NOT NULL DEFAULT '',
      monthly_payment_pence INTEGER,
      remaining_term_months INTEGER,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_properties_asset ON properties(asset_account_id);
    CREATE INDEX IF NOT EXISTS idx_properties_mortgage ON properties(mortgage_account_id);
  `)

  // Safe additive column migrations for existing NetTrack SQLite databases
  const accountCols = db
    .prepare(`PRAGMA table_info(accounts)`)
    .all() as Array<Record<string, unknown>>
  const colNames = new Set(accountCols.map((c) => String(c.name)))

  if (!colNames.has('owner')) {
    db.exec(`ALTER TABLE accounts ADD COLUMN owner TEXT NOT NULL DEFAULT 'me';`)
  }
  if (!colNames.has('ownership_share')) {
    db.exec(`ALTER TABLE accounts ADD COLUMN ownership_share INTEGER NOT NULL DEFAULT 100;`)
  }
  if (!colNames.has('interest_rate_percent')) {
    db.exec(`ALTER TABLE accounts ADD COLUMN interest_rate_percent REAL;`)
  }
  if (!colNames.has('exclude_from_dashboard')) {
    db.exec(`ALTER TABLE accounts ADD COLUMN exclude_from_dashboard INTEGER NOT NULL DEFAULT 0;`)
  }

  migrateLegacyPropertyAccounts(db)
}

/**
 * Automatically pairs existing standalone 'Property' asset accounts and 'Mortgage' liability accounts
 * into unified Property records when upgrading an older NetTrack database or restoring a v1/v2 backup.
 */
export function migrateLegacyPropertyAccounts(db: DatabaseSync): void {
  const propAssets = db
    .prepare(
      `SELECT id, name, institution, color, owner, ownership_share, display_order, is_archived, created_at, updated_at
       FROM accounts
       WHERE type = 'asset'
         AND category = 'Property'
         AND id NOT IN (SELECT asset_account_id FROM properties)
       ORDER BY display_order ASC, name ASC`
    )
    .all() as Array<Record<string, unknown>>

  if (propAssets.length === 0) {
    return
  }

  const mortgages = db
    .prepare(
      `SELECT id, name, institution, owner, ownership_share, display_order, is_archived
       FROM accounts
       WHERE type = 'liability'
         AND category = 'Mortgage'
         AND id NOT IN (SELECT mortgage_account_id FROM properties WHERE mortgage_account_id IS NOT NULL)
       ORDER BY display_order ASC, name ASC`
    )
    .all() as Array<Record<string, unknown>>

  const maxOrderRow = db
    .prepare(`SELECT COALESCE(MAX(display_order), -1) AS max_order FROM properties`)
    .get() as Record<string, unknown> | undefined
  let nextOrder = Number(maxOrderRow?.max_order ?? -1) + 1

  const usedMortgageIds = new Set<string>()
  const insertProp = db.prepare(
    `INSERT INTO properties (
       id, name, address, valuation_source, color, owner, ownership_share,
       asset_account_id, mortgage_account_id, has_mortgage,
       mortgage_lender, mortgage_deal_type, interest_rate_percent,
       deal_length_months, deal_start_date, deal_end_date,
       monthly_payment_pence, remaining_term_months,
       display_order, is_archived, created_at, updated_at
     ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, NULL, '', '', NULL, NULL, ?, ?, ?, ?)`
  )

  propAssets.forEach((asset) => {
    // Match first unused mortgage with same owner, or fall back to first unused mortgage
    const matchedMortgage =
      mortgages.find(
        (m) => !usedMortgageIds.has(String(m.id)) && String(m.owner) === String(asset.owner)
      ) ?? mortgages.find((m) => !usedMortgageIds.has(String(m.id)))

    let mortgageId: string | null = null
    let mortgageLender = ''
    if (matchedMortgage) {
      mortgageId = String(matchedMortgage.id)
      mortgageLender = String(matchedMortgage.institution ?? '')
      usedMortgageIds.add(mortgageId)
    }

    insertProp.run(
      randomUUID(),
      String(asset.name),
      String(asset.institution ?? ''),
      String(asset.color ?? '#f59e0b'),
      String(asset.owner ?? 'me'),
      Number(asset.ownership_share ?? 100),
      String(asset.id),
      mortgageId,
      mortgageId ? 1 : 0,
      mortgageLender,
      nextOrder++,
      Number(asset.is_archived ?? 0),
      String(asset.created_at),
      String(asset.updated_at)
    )
  })
}
