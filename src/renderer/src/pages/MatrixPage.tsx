import React, { useEffect, useMemo, useState } from 'react'
import { Layers, Pencil, StickyNote, Users } from 'lucide-react'
import {
  Account,
  AccountBalance,
  AppSettings,
  MonthlySnapshot,
  MonthlySummary,
  OwnerFilter,
  UpsertSingleBalanceInput,
  WealthLens
} from '@shared/types'
import {
  formatGBP,
  formatMonthLabel,
  formatPercent,
  parseGBPToPence,
  penceToInputString
} from '@shared/currency'
import {
  applyScopeFilters,
  buildMonthlySummaries,
  calculatePercentChange
} from '@shared/calculations'
import { ProviderLogo } from '../components/ProviderLogo'

interface MatrixPageProps {
  accounts: Account[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  wealthLens: WealthLens
  onChangeWealthLens: (lens: WealthLens) => void
  ownerFilter: OwnerFilter
  onChangeOwnerFilter: (owner: OwnerFilter) => void
  settings: AppSettings
  onSelectAccount: (accountId: string) => void
  onSelectMonth: (monthKey: string) => void
  onUpsertSingleBalance: (input: UpsertSingleBalanceInput) => Promise<void>
}

type CellMode = 'balance' | 'delta_gbp' | 'delta_pct'

const MiniSparkline: React.FC<{
  values: number[]
  isLiability: boolean
  privacyMode: boolean
}> = ({ values, isLiability, privacyMode }) => {
  const width = 64
  const height = 20

  if (privacyMode || values.length < 2) {
    return (
      <svg width={width} height={height} className="inline-block opacity-35">
        <line
          x1={2}
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="#94a3b8"
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
      </svg>
    )
  }

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const pad = 2

  const pts = values
    .map((v, idx) => {
      const x = pad + (idx / (values.length - 1)) * (width - pad * 2)
      const y = height - pad - ((v - min) / range) * (height - pad * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  const netChange = values[values.length - 1] - values[0]
  const nwImpact = isLiability ? -netChange : netChange
  const stroke = nwImpact >= 0 ? '#10b981' : '#f43f5e'

  return (
    <svg width={width} height={height} className="inline-block overflow-visible">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  )
}

const EditableMatrixCell: React.FC<{
  initialValue: string
  onCommit: (raw: string) => Promise<boolean>
  onCancel: () => void
}> = ({ initialValue, onCommit, onCancel }) => {
  const [draft, setDraft] = useState(initialValue)
  const [hasError, setHasError] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleCommit = async () => {
    if (saving) return
    setSaving(true)
    try {
      const ok = await onCommit(draft)
      if (!ok) {
        setHasError(true)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      autoFocus
      value={draft}
      title={hasError ? 'Invalid £ amount or expression (press Escape to cancel)' : undefined}
      onChange={(e) => {
        setDraft(e.target.value)
        if (hasError) setHasError(false)
      }}
      onBlur={handleCommit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          void handleCommit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onCancel()
        }
      }}
      placeholder="0.00"
      className={`w-24 rounded-md border bg-white dark:bg-slate-950 px-1.5 py-0.5 text-right text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 ${
        hasError
          ? 'border-rose-500 focus:ring-rose-500'
          : 'border-emerald-500 focus:ring-emerald-500'
      }`}
    />
  )
}

export const MatrixPage: React.FC<MatrixPageProps> = ({
  accounts,
  snapshots,
  balances,
  wealthLens,
  onChangeWealthLens,
  ownerFilter,
  onChangeOwnerFilter,
  settings,
  onSelectAccount,
  onSelectMonth,
  onUpsertSingleBalance
}) => {
  const [cellMode, setCellMode] = useState<CellMode>('balance')
  const [showCategorySubtotals, setShowCategorySubtotals] = useState(false)
  const [editingCell, setEditingCell] = useState<{
    month: string
    accountId: string
    initialValue: string
  } | null>(null)

  useEffect(() => {
    setEditingCell(null)
  }, [ownerFilter, wealthLens])

  const hasMultiOwnerAccounts = useMemo(
    () =>
      accounts.some(
        (a) => !a.excludeFromDashboard && (a.owner === 'joint' || a.owner === 'partner')
      ),
    [accounts]
  )

  const scoped = useMemo(
    () => applyScopeFilters(accounts, balances, { wealthLens, ownerFilter }),
    [accounts, balances, wealthLens, ownerFilter]
  )

  const summaries = useMemo(
    () => buildMonthlySummaries(scoped.accounts, snapshots, scoped.balances),
    [scoped, snapshots]
  )

  // Raw unscaled balance lookup so inline cell edits always edit the true 100% stored balance
  const rawBalanceLookup = useMemo(() => {
    const map = new Map<string, AccountBalance>()
    for (const b of balances) {
      map.set(`${b.month}::${b.accountId}`, b)
    }
    return map
  }, [balances])

  // Index scoped account row by `${month}::${accountId}`
  const rowLookup = useMemo(() => {
    const map = new Map<string, MonthlySummary['accountRows'][number]>()
    for (const s of summaries) {
      for (const r of s.accountRows) {
        map.set(`${s.month}::${r.account.id}`, r)
      }
    }
    return map
  }, [summaries])

  const months = summaries

  const visibleAccounts = scoped.accounts.filter((a) => !a.isArchived || balances.some((b) => b.accountId === a.id))
  const assetAccounts = visibleAccounts.filter((a) => a.type === 'asset')
  const liabilityAccounts = visibleAccounts.filter((a) => a.type === 'liability')

  // Sparkline series per account across displayed months
  const sparklineByAccount = useMemo(() => {
    const map = new Map<string, number[]>()
    for (const acc of visibleAccounts) {
      const vals: number[] = []
      for (const m of months) {
        const r = rowLookup.get(`${m.month}::${acc.id}`)
        if (r && r.currentPence !== null) {
          vals.push(r.currentPence)
        }
      }
      map.set(acc.id, vals)
    }
    return map
  }, [visibleAccounts, months, rowLookup])

  if (summaries.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            No Monthly History Yet
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
            Once you log your 1st-of-the-month £ snapshots, this matrix lets you compare and inline-edit every
            account across every month side-by-side.
          </p>
        </div>
      </div>
    )
  }

  const isJointEditBlocked = (acc: Account) =>
    ownerFilter !== 'household' && acc.owner === 'joint'

  const canInlineEdit = (acc: Account) =>
    cellMode === 'balance' && !settings.privacyMode && !isJointEditBlocked(acc)

  const startInlineEdit = (month: string, acc: Account) => {
    if (!canInlineEdit(acc)) return
    const raw = rawBalanceLookup.get(`${month}::${acc.id}`)
    setEditingCell({
      month,
      accountId: acc.id,
      initialValue: raw ? penceToInputString(raw.amountPence) : ''
    })
  }

  const commitInlineEdit = async (month: string, accountId: string, rawDraft: string): Promise<boolean> => {
    const trimmed = rawDraft.trim()
    if (trimmed !== '') {
      const parsed = parseGBPToPence(trimmed)
      if (parsed === null) {
        return false
      }
      await onUpsertSingleBalance({ month, accountId, amountPence: parsed })
      setEditingCell(null)
      return true
    }

    await onUpsertSingleBalance({ month, accountId, amountPence: null })
    setEditingCell(null)
    return true
  }

  const renderAccountCell = (month: string, acc: Account) => {
    const isEditing =
      editingCell?.month === month && editingCell?.accountId === acc.id

    if (isEditing && editingCell) {
      return (
        <EditableMatrixCell
          initialValue={editingCell.initialValue}
          onCommit={(raw) => commitInlineEdit(month, acc.id, raw)}
          onCancel={() => setEditingCell(null)}
        />
      )
    }

    const row = rowLookup.get(`${month}::${acc.id}`)
    const noteText = row?.note ?? ''
    const editable = canInlineEdit(acc)
    const jointBlocked = isJointEditBlocked(acc)

    if (!row || row.currentPence === null) {
      return (
        <span
          className={`text-slate-300 dark:text-slate-700 ${
            editable ? 'group-hover/cell:text-emerald-500 transition' : ''
          }`}
        >
          —
        </span>
      )
    }

    if (cellMode === 'balance') {
      const balanceTitle = jointBlocked
        ? noteText
          ? `Note: ${noteText} — Switch Owner filter to Household (100%) to edit joint account balances inline`
          : undefined
        : noteText
          ? `Note: ${noteText}`
          : !settings.privacyMode
            ? 'Click to edit £ balance inline'
            : undefined
      return (
        <span
          className="inline-flex items-center justify-end gap-1 font-medium text-slate-800 dark:text-slate-200"
          title={balanceTitle}
        >
          {noteText && <StickyNote className="w-2.5 h-2.5 text-amber-500 shrink-0" />}
          <span>
            {formatGBP(row.currentPence, {
              showPence: settings.showPence,
              privacyMode: settings.privacyMode
            })}
          </span>
        </span>
      )
    }

    if (row.balanceDeltaPence === null) {
      return <span className="text-slate-400">—</span>
    }

    const impact = row.netWorthImpactPence ?? 0
    const tone =
      impact > 0
        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
        : impact < 0
          ? 'text-rose-600 dark:text-rose-400 font-semibold'
          : 'text-slate-500'

    if (cellMode === 'delta_gbp') {
      return (
        <span className={tone} title={noteText || undefined}>
          {formatGBP(row.balanceDeltaPence, {
            showPence: settings.showPence,
            signed: true,
            privacyMode: settings.privacyMode
          })}
        </span>
      )
    }

    return (
      <span className={tone} title={noteText || undefined}>
        {settings.privacyMode ? '••%' : formatPercent(row.percentChange)}
      </span>
    )
  }

  const renderSummaryValue = (
    valPence: number,
    deltaPence: number | null,
    deltaPct: number | null,
    invertImpact = false
  ) => {
    if (cellMode === 'balance') {
      return formatGBP(valPence, {
        showPence: settings.showPence,
        privacyMode: settings.privacyMode
      })
    }
    if (deltaPence === null) return '—'
    const impact = invertImpact ? -deltaPence : deltaPence
    const tone =
      impact > 0
        ? 'text-emerald-600 dark:text-emerald-400'
        : impact < 0
          ? 'text-rose-600 dark:text-rose-400'
          : ''

    if (cellMode === 'delta_gbp') {
      return (
        <span className={tone}>
          {formatGBP(deltaPence, {
            showPence: settings.showPence,
            signed: true,
            privacyMode: settings.privacyMode
          })}
        </span>
      )
    }
    return <span className={tone}>{settings.privacyMode ? '••%' : formatPercent(deltaPct)}</span>
  }

  const renderAccountRow = (acc: Account) => (
    <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
      <td
        onClick={() => onSelectAccount(acc.id)}
        className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800 cursor-pointer hover:text-emerald-500 whitespace-nowrap"
      >
        <span className="inline-flex items-center gap-2">
          {acc.institution ? (
            <ProviderLogo provider={acc.institution} size="xs" fallbackColor={acc.color} />
          ) : (
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: acc.color }} />
          )}
          <span>{acc.name}</span>
          {acc.owner !== 'me' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
              {acc.owner === 'joint' ? `Joint ${acc.ownershipShare}%` : 'Partner'}
            </span>
          )}
        </span>
      </td>
      <td className="px-3 py-2 text-center border-r border-slate-100 dark:border-slate-800/70">
        <MiniSparkline
          values={sparklineByAccount.get(acc.id) ?? []}
          isLiability={acc.type === 'liability'}
          privacyMode={settings.privacyMode}
        />
      </td>
      {months.map((m) => {
        const editable = canInlineEdit(acc)
        const jointBlocked = isJointEditBlocked(acc)
        return (
          <td
            key={m.month}
            onClick={editable ? () => startInlineEdit(m.month, acc) : undefined}
            title={
              jointBlocked
                ? 'Switch Owner filter to Household (100%) to edit joint account balances inline'
                : undefined
            }
            className={`group/cell px-4 py-2.5 text-right whitespace-nowrap ${
              editable ? 'cursor-pointer hover:bg-emerald-500/8' : ''
            }`}
          >
            {renderAccountCell(m.month, acc)}
          </td>
        )
      })}
    </tr>
  )

  const renderGroupedRows = (groupAccounts: Account[], isLiability: boolean) => {
    if (!showCategorySubtotals) {
      return groupAccounts.map(renderAccountRow)
    }

    const categories = Array.from(new Set(groupAccounts.map((a) => a.category)))
    return categories.map((cat) => {
      const catAccounts = groupAccounts.filter((a) => a.category === cat)
      const catTotalsByMonth: (number | null)[] = months.map((m) => {
        let sum = 0
        let hasRecorded = false
        for (const acc of catAccounts) {
          const r = rowLookup.get(`${m.month}::${acc.id}`)
          if (r && r.currentPence !== null) {
            sum += r.currentPence
            hasRecorded = true
          }
        }
        return hasRecorded ? sum : null
      })

      return (
        <React.Fragment key={cat}>
          {catAccounts.map(renderAccountRow)}
          <tr className="bg-slate-50/80 dark:bg-slate-950/50 font-semibold text-[11px] text-slate-600 dark:text-slate-300">
            <td className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-4 py-1.5 border-r border-slate-200 dark:border-slate-800 pl-7">
              Subtotal · {cat}
            </td>
            <td className="px-3 py-1.5 text-center border-r border-slate-100 dark:border-slate-800/70">
              <MiniSparkline
                values={catTotalsByMonth.filter((v): v is number => v !== null)}
                isLiability={isLiability}
                privacyMode={settings.privacyMode}
              />
            </td>
            {months.map((m, idx) => {
              const cur = catTotalsByMonth[idx]
              const prev = idx > 0 ? catTotalsByMonth[idx - 1] : null
              const delta = cur !== null && prev !== null ? cur - prev : null
              const pct = cur !== null && prev !== null ? calculatePercentChange(cur, prev) : null
              return (
                <td key={m.month} className="px-4 py-1.5 text-right whitespace-nowrap">
                  {cur === null ? (
                    <span className="text-slate-300 dark:text-slate-700">—</span>
                  ) : (
                    renderSummaryValue(cur, delta, pct, isLiability)
                  )}
                </td>
              )
            })}
          </tr>
        </React.Fragment>
      )
    })
  }

  const totalCols = months.length + 2

  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Multi-Month History Matrix
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span>Compare £ balances and MoM changes side-by-side.</span>
            {cellMode === 'balance' && !settings.privacyMode && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <Pencil className="w-3 h-3" />
                <span>Click any balance cell to edit inline (supports math like 1200+300)</span>
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowCategorySubtotals(!showCategorySubtotals)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              showCategorySubtotals
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Category Subtotals</span>
          </button>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              onClick={() => {
                setEditingCell(null)
                setCellMode('balance')
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                cellMode === 'balance'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Balances (£)
            </button>
            <button
              onClick={() => {
                setEditingCell(null)
                setCellMode('delta_gbp')
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                cellMode === 'delta_gbp'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              MoM Gain / Loss (£)
            </button>
            <button
              onClick={() => {
                setEditingCell(null)
                setCellMode('delta_pct')
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                cellMode === 'delta_pct'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              MoM Change (%)
            </button>
          </div>
        </div>
      </div>

      {/* Wealth Lens & Household Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs font-semibold">
          {(
            [
              { id: 'total', label: 'Total Net Worth' },
              { id: 'liquid', label: 'Liquid / Accessible' },
              { id: 'ex_property', label: 'Ex-Property' }
            ] as Array<{ id: WealthLens; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeWealthLens(opt.id)}
              className={`px-3 py-1 rounded-lg transition ${
                wealthLens === opt.id
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {hasMultiOwnerAccounts && (
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 text-xs font-semibold">
            <span className="px-2 text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              <span>Owner:</span>
            </span>
            {(
              [
                { id: 'household', label: 'Household (100%)' },
                { id: 'me', label: 'My Share' },
                { id: 'partner', label: 'Partner' }
              ] as Array<{ id: OwnerFilter; label: string }>
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onChangeOwnerFilter(o.id)}
                className={`px-2.5 py-1 rounded-lg transition ${
                  ownerFilter === o.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 text-left px-4 py-3 font-bold text-slate-700 dark:text-slate-200 min-w-56 border-r border-slate-200 dark:border-slate-800">
                  Account
                </th>
                <th className="px-3 py-3 text-center font-bold text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 w-20">
                  Trend
                </th>
                {months.map((m) => (
                  <th
                    key={m.month}
                    onClick={() => onSelectMonth(m.month)}
                    title="Click header to open full check-in form for this month"
                    className="text-right px-4 py-3 font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer hover:text-emerald-500 transition"
                  >
                    {formatMonthLabel(m.month, 'short')}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 tabular-nums">
              {/* Assets Section */}
              {assetAccounts.length > 0 && (
                <>
                  <tr className="bg-sky-500/5">
                    <td
                      colSpan={totalCols}
                      className="sticky left-0 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400"
                    >
                      Assets
                    </td>
                  </tr>
                  {renderGroupedRows(assetAccounts, false)}
                </>
              )}

              {/* Liabilities Section */}
              {liabilityAccounts.length > 0 && (
                <>
                  <tr className="bg-rose-500/5">
                    <td
                      colSpan={totalCols}
                      className="sticky left-0 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400"
                    >
                      Liabilities
                    </td>
                  </tr>
                  {renderGroupedRows(liabilityAccounts, true)}
                </>
              )}

              {/* Totals Footer Rows */}
              <tr className="bg-slate-50 dark:bg-slate-950/70 font-semibold border-t-2 border-slate-200 dark:border-slate-800">
                <td className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sky-600 dark:text-sky-400 border-r border-slate-200 dark:border-slate-800">
                  Total Assets
                </td>
                <td className="px-3 py-2 text-center border-r border-slate-200 dark:border-slate-800">
                  <MiniSparkline
                    values={months.map((m) => m.totalAssetsPence)}
                    isLiability={false}
                    privacyMode={settings.privacyMode}
                  />
                </td>
                {months.map((m) => (
                  <td key={m.month} className="px-4 py-2.5 text-right whitespace-nowrap">
                    {renderSummaryValue(
                      m.totalAssetsPence,
                      m.assetsDeltaPence,
                      m.assetsDeltaPercent
                    )}
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-50 dark:bg-slate-950/70 font-semibold">
                <td className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-rose-600 dark:text-rose-400 border-r border-slate-200 dark:border-slate-800">
                  Total Liabilities
                </td>
                <td className="px-3 py-2 text-center border-r border-slate-200 dark:border-slate-800">
                  <MiniSparkline
                    values={months.map((m) => m.totalLiabilitiesPence)}
                    isLiability={true}
                    privacyMode={settings.privacyMode}
                  />
                </td>
                {months.map((m) => (
                  <td key={m.month} className="px-4 py-2.5 text-right whitespace-nowrap">
                    {renderSummaryValue(
                      m.totalLiabilitiesPence,
                      m.liabilitiesDeltaPence,
                      m.liabilitiesDeltaPercent,
                      true
                    )}
                  </td>
                ))}
              </tr>

              <tr className="bg-emerald-500/8 font-extrabold text-sm border-t border-slate-200 dark:border-slate-700">
                <td className="sticky left-0 z-10 bg-emerald-50 dark:bg-slate-900 px-4 py-3 text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-800">
                  Net Worth
                </td>
                <td className="px-3 py-2 text-center border-r border-slate-200 dark:border-slate-800">
                  <MiniSparkline
                    values={months.map((m) => m.netWorthPence)}
                    isLiability={false}
                    privacyMode={settings.privacyMode}
                  />
                </td>
                {months.map((m) => (
                  <td
                    key={m.month}
                    className="px-4 py-3 text-right whitespace-nowrap text-slate-900 dark:text-white"
                  >
                    {renderSummaryValue(
                      m.netWorthPence,
                      m.netWorthDeltaPence,
                      m.netWorthDeltaPercent
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
