import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Home,
  PlusCircle,
  Save,
  Trash2,
  ArrowRightCircle,
  StickyNote,
  Calculator,
  X
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AppSettings,
  MonthlySnapshot,
  MonthlySummary,
  Property,
  SaveMonthlySnapshotInput
} from '@shared/types'
import {
  evaluateGBPExpression,
  formatGBP,
  formatMonthLabel,
  parseGBPToPence,
  penceToInputString,
  shiftMonth,
  tryNormalizeMonthKey
} from '@shared/currency'
import {
  calculatePercentChange,
  CheckInAnomaly,
  computeMortgageDealStatus,
  detectCheckInAnomalies,
  formatInterestRate
} from '@shared/calculations'
import { DeltaBadge } from '../components/DeltaBadge'
import { ProviderLogo } from '../components/ProviderLogo'

interface CheckInPageProps {
  accounts: Account[]
  properties: Property[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  summaries: MonthlySummary[]
  initialMonthKey: string
  currentMonthKey: string
  settings: AppSettings
  onSaveSnapshot: (input: SaveMonthlySnapshotInput) => Promise<boolean | void>
  onDeleteSnapshot: (month: string) => Promise<void>
  onDirtyChange?: (dirty: boolean) => void
  onGoToAccounts: () => void
  onGoToProperties: () => void
}

export const CheckInPage: React.FC<CheckInPageProps> = ({
  accounts,
  properties,
  snapshots,
  balances,
  summaries,
  initialMonthKey,
  currentMonthKey,
  settings,
  onSaveSnapshot,
  onDeleteSnapshot,
  onDirtyChange,
  onGoToAccounts,
  onGoToProperties
}) => {
  const [monthKey, setMonthKey] = useState<string>(initialMonthKey)
  const [monthInputValue, setMonthInputValue] = useState<string>(() => initialMonthKey.slice(0, 7))
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [rowNotes, setRowNotes] = useState<Record<string, string>>({})
  const [openNoteRows, setOpenNoteRows] = useState<Record<string, boolean>>({})
  const [monthlyNotes, setMonthlyNotes] = useState<string>('')
  const [baseline, setBaseline] = useState<{
    monthKey: string
    inputs: Record<string, string>
    rowNotes: Record<string, string>
    monthlyNotes: string
  }>({
    monthKey: initialMonthKey,
    inputs: {},
    rowNotes: {},
    monthlyNotes: ''
  })
  const [pendingMonthKey, setPendingMonthKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedBanner, setSavedBanner] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dismissedAnomalies, setDismissedAnomalies] = useState<Record<string, string>>({})
  const [showAnomalyReview, setShowAnomalyReview] = useState(false)

  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const savedBannerTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (savedBannerTimerRef.current !== null) {
        window.clearTimeout(savedBannerTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setMonthKey(initialMonthKey)
  }, [initialMonthKey])

  useEffect(() => {
    setMonthInputValue(monthKey.slice(0, 7))
  }, [monthKey])

  // Determine accounts relevant to this month: all non-archived accounts + any archived account with a saved balance in this month
  const activeAccounts = useMemo(() => {
    const savedInMonth = new Set(
      balances.filter((b) => b.month === monthKey).map((b) => b.accountId)
    )
    return accounts.filter((a) => !a.isArchived || savedInMonth.has(a.id))
  }, [accounts, balances, monthKey])

  const existingSnapshot = useMemo(
    () => snapshots.find((s) => s.month === monthKey) ?? null,
    [snapshots, monthKey]
  )

  // Find closest earlier recorded month so we can show Previous Month £ reference & live MoM delta
  const previousSummary = useMemo(() => {
    const earlier = summaries.filter((s) => s.month < monthKey)
    return earlier.length > 0 ? earlier[earlier.length - 1] : null
  }, [summaries, monthKey])

  const previousBalanceMap = useMemo(() => {
    const map = new Map<string, number>()
    if (!previousSummary) return map
    for (const b of balances) {
      if (b.month === previousSummary.month) {
        map.set(b.accountId, b.amountPence)
      }
    }
    return map
  }, [balances, previousSummary])

  const persistedMonthSignature = useMemo(() => {
    const entriesSig = balances
      .filter((b) => b.month === monthKey)
      .sort((a, b) => a.accountId.localeCompare(b.accountId))
      .map((b) => `${b.accountId}:${b.amountPence}:${b.note}`)
      .join('|')
    return `${monthKey}::${existingSnapshot?.notes ?? ''}::${entriesSig}`
  }, [monthKey, balances, existingSnapshot])

  const persistedMonthStateRef = useRef({
    balances,
    existingSnapshot
  })
  persistedMonthStateRef.current = {
    balances,
    existingSnapshot
  }

  // Load saved values only when monthKey or persisted month data actually changes
  useEffect(() => {
    const { balances: currentBalances, existingSnapshot: currentSnapshot } =
      persistedMonthStateRef.current
    const nextInputs: Record<string, string> = {}
    const nextRowNotes: Record<string, string> = {}
    const nextOpenNotes: Record<string, boolean> = {}
    for (const b of currentBalances) {
      if (b.month === monthKey) {
        nextInputs[b.accountId] = penceToInputString(b.amountPence)
        nextRowNotes[b.accountId] = b.note
        if (b.note.trim() !== '') {
          nextOpenNotes[b.accountId] = true
        }
      }
    }
    const nextMonthlyNotes = currentSnapshot?.notes ?? ''
    setInputs(nextInputs)
    setRowNotes(nextRowNotes)
    setOpenNoteRows(nextOpenNotes)
    setMonthlyNotes(nextMonthlyNotes)
    setBaseline({
      monthKey,
      inputs: nextInputs,
      rowNotes: nextRowNotes,
      monthlyNotes: nextMonthlyNotes
    })
    setPendingMonthKey(null)
    setConfirmDelete(false)
    setDismissedAnomalies({})
    setShowAnomalyReview(false)
  }, [monthKey, persistedMonthSignature])

  const isDirty = useMemo(() => {
    if (baseline.monthKey !== monthKey) return false
    if (monthlyNotes !== baseline.monthlyNotes) return true
    const allInputKeys = new Set([...Object.keys(baseline.inputs), ...Object.keys(inputs)])
    for (const key of allInputKeys) {
      if ((inputs[key] ?? '') !== (baseline.inputs[key] ?? '')) {
        return true
      }
    }
    const allNoteKeys = new Set([...Object.keys(baseline.rowNotes), ...Object.keys(rowNotes)])
    for (const key of allNoteKeys) {
      if ((rowNotes[key] ?? '') !== (baseline.rowNotes[key] ?? '')) {
        return true
      }
    }
    return false
  }, [baseline, monthKey, inputs, rowNotes, monthlyNotes])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  useEffect(() => {
    return () => {
      onDirtyChange?.(false)
    }
  }, [onDirtyChange])

  const requestMonthChange = (targetMonth: string) => {
    if (targetMonth === monthKey) return
    if (isDirty) {
      setPendingMonthKey(targetMonth)
      return
    }
    setMonthKey(targetMonth)
  }

  const propertyLinkedAccountIds = useMemo(() => {
    const set = new Set<string>()
    for (const p of properties) {
      set.add(p.assetAccountId)
      if (p.mortgageAccountId) set.add(p.mortgageAccountId)
    }
    return set
  }, [properties])

  const activeAccountById = useMemo(
    () => new Map(activeAccounts.map((a) => [a.id, a])),
    [activeAccounts]
  )

  const propertyEntryGroups = useMemo(() => {
    const groups: Array<{
      property: Property
      assetAccount: Account | null
      mortgageAccount: Account | null
    }> = []
    for (const prop of properties) {
      const assetAcc = activeAccountById.get(prop.assetAccountId) ?? null
      const mortAcc = prop.mortgageAccountId
        ? (activeAccountById.get(prop.mortgageAccountId) ?? null)
        : null
      if (assetAcc || mortAcc) {
        groups.push({ property: prop, assetAccount: assetAcc, mortgageAccount: mortAcc })
      }
    }
    return groups
  }, [properties, activeAccountById])

  const assetAccounts = useMemo(
    () => activeAccounts.filter((a) => a.type === 'asset' && !propertyLinkedAccountIds.has(a.id)),
    [activeAccounts, propertyLinkedAccountIds]
  )
  const liabilityAccounts = useMemo(
    () =>
      activeAccounts.filter((a) => a.type === 'liability' && !propertyLinkedAccountIds.has(a.id)),
    [activeAccounts, propertyLinkedAccountIds]
  )
  const propertyEntryAccounts = useMemo(() => {
    const list: Account[] = []
    for (const g of propertyEntryGroups) {
      if (g.assetAccount) list.push(g.assetAccount)
      if (g.mortgageAccount) list.push(g.mortgageAccount)
    }
    return list
  }, [propertyEntryGroups])

  const orderedEntryAccounts = useMemo(
    () => [...assetAccounts, ...propertyEntryAccounts, ...liabilityAccounts],
    [assetAccounts, propertyEntryAccounts, liabilityAccounts]
  )

  const evaluatedByAccountId = useMemo(() => {
    const map = new Map<string, { pence: number | null; isExpression: boolean }>()
    for (const acc of orderedEntryAccounts) {
      map.set(acc.id, evaluateGBPExpression(inputs[acc.id] ?? ''))
    }
    return map
  }, [orderedEntryAccounts, inputs])

  // Compute live projected totals
  const livePreview = useMemo(() => {
    let assetsPence = 0
    let liabilitiesPence = 0
    let filledCount = 0

    for (const acc of orderedEntryAccounts) {
      const parsed = evaluatedByAccountId.get(acc.id)?.pence ?? null
      if (parsed !== null) {
        filledCount++
        if (!acc.excludeFromDashboard) {
          if (acc.type === 'asset') assetsPence += parsed
          else liabilitiesPence += parsed
        }
      }
    }

    const netWorthPence = assetsPence - liabilitiesPence
    const prevNW = previousSummary ? previousSummary.netWorthPence : null
    const deltaPence = prevNW !== null ? netWorthPence - prevNW : null
    const deltaPercent = prevNW !== null ? calculatePercentChange(netWorthPence, prevNW) : null

    return {
      assetsPence,
      liabilitiesPence,
      netWorthPence,
      deltaPence,
      deltaPercent,
      filledCount
    }
  }, [orderedEntryAccounts, evaluatedByAccountId, previousSummary])

  // Typo & Anomaly Guardrails
  const allAnomalies = useMemo(
    () => detectCheckInAnomalies(orderedEntryAccounts, inputs, previousBalanceMap),
    [orderedEntryAccounts, inputs, previousBalanceMap]
  )

  const activeAnomalies = useMemo(
    () =>
      allAnomalies.filter(
        (a) =>
          a.kind === 'invalid_input' ||
          dismissedAnomalies[a.accountId] !== (inputs[a.accountId] ?? '')
      ),
    [allAnomalies, dismissedAnomalies, inputs]
  )

  const hasInvalidInputs = useMemo(
    () => activeAnomalies.some((a) => a.kind === 'invalid_input'),
    [activeAnomalies]
  )

  const anomalyByAccountId = useMemo(() => {
    const map = new Map<string, CheckInAnomaly>()
    for (const a of activeAnomalies) {
      map.set(a.accountId, a)
    }
    return map
  }, [activeAnomalies])

  const accountIndexById = useMemo(() => {
    const map = new Map<string, number>()
    orderedEntryAccounts.forEach((acc, idx) => map.set(acc.id, idx))
    return map
  }, [orderedEntryAccounts])

  const dismissAnomaly = (accountId: string) => {
    setDismissedAnomalies((prev) => ({
      ...prev,
      [accountId]: inputs[accountId] ?? ''
    }))
  }

  const focusAccountInput = (accountId: string) => {
    const idx = accountIndexById.get(accountId)
    if (idx !== undefined) {
      const el = inputRefs.current[idx]
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.focus()
        el.select()
      }
    }
  }

  const copyPreviousIntoEmpty = () => {
    const updated = { ...inputs }
    for (const acc of orderedEntryAccounts) {
      if (!updated[acc.id] || updated[acc.id].trim() === '') {
        const prev = previousBalanceMap.get(acc.id)
        if (prev !== undefined) {
          updated[acc.id] = penceToInputString(prev)
        }
      }
    }
    setInputs(updated)
  }

  const copyAllPrevious = () => {
    const updated = { ...inputs }
    for (const acc of orderedEntryAccounts) {
      const prev = previousBalanceMap.get(acc.id)
      if (prev !== undefined) {
        updated[acc.id] = penceToInputString(prev)
      }
    }
    setInputs(updated)
  }

  const normalizeArithmeticIfValid = (accountId: string) => {
    const raw = inputs[accountId] ?? ''
    const evaluated = evaluateGBPExpression(raw)
    if (evaluated.isExpression && evaluated.pence !== null) {
      setInputs((prev) => ({
        ...prev,
        [accountId]: penceToInputString(evaluated.pence)
      }))
    }
  }

  const executeSave = async () => {
    if (hasInvalidInputs) {
      setShowAnomalyReview(true)
      return
    }
    setSaving(true)
    try {
      const entries: SaveMonthlySnapshotInput['entries'] = []
      const clearedAccountIds: string[] = []
      const nextInputs: Record<string, string> = {}
      const nextRowNotes: Record<string, string> = {}
      for (const acc of orderedEntryAccounts) {
        const raw = inputs[acc.id] ?? ''
        if (raw.trim() === '') {
          clearedAccountIds.push(acc.id)
          continue
        }
        const parsed = parseGBPToPence(raw)
        if (parsed !== null) {
          const note = rowNotes[acc.id] ?? ''
          entries.push({
            accountId: acc.id,
            amountPence: parsed,
            note
          })
          nextInputs[acc.id] = penceToInputString(parsed)
          nextRowNotes[acc.id] = note
        }
      }
      const saved = await onSaveSnapshot({
        month: monthKey,
        notes: monthlyNotes,
        entries,
        clearedAccountIds
      })
      if (saved === false) {
        return
      }
      setInputs(nextInputs)
      setRowNotes(nextRowNotes)
      setBaseline({
        monthKey,
        inputs: nextInputs,
        rowNotes: nextRowNotes,
        monthlyNotes
      })
      setShowAnomalyReview(false)
      setSavedBanner(`Saved ${formatMonthLabel(monthKey, 'firstOfMonth')} snapshot!`)
      if (savedBannerTimerRef.current !== null) {
        window.clearTimeout(savedBannerTimerRef.current)
      }
      savedBannerTimerRef.current = window.setTimeout(() => {
        setSavedBanner(null)
        savedBannerTimerRef.current = null
      }, 3500)
    } catch {
      // Save error is reported by the parent error banner; do not show savedBanner
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async () => {
    if (hasInvalidInputs) {
      setShowAnomalyReview(true)
      return
    }
    if (activeAnomalies.length > 0 && !showAnomalyReview) {
      setShowAnomalyReview(true)
      return
    }
    await executeSave()
  }

  if (accounts.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            Add Accounts Before Logging Balances
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
            Set up your UK bank, ISA, pension, property, or mortgage accounts first — then you can
            record their £ values on the 1st of every month.
          </p>
          <button
            onClick={onGoToAccounts}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create Accounts</span>
          </button>
        </div>
      </div>
    )
  }

  const renderAccountRow = (
    acc: Account,
    globalIdx: number,
    options?: { label?: string; sublabel?: string; badgeText?: string; badgeTone?: 'asset' | 'liability' }
  ) => {
    const prevPence = previousBalanceMap.get(acc.id) ?? null
    const rawVal = inputs[acc.id] ?? ''
    const evaluated = evaluatedByAccountId.get(acc.id) ?? evaluateGBPExpression(rawVal)
    const parsedPence = evaluated.pence
    const hasNote = (rowNotes[acc.id] ?? '').trim().length > 0
    const isNoteOpen = Boolean(openNoteRows[acc.id])

    const deltaPence =
      parsedPence !== null && prevPence !== null ? parsedPence - prevPence : null
    const impactPence =
      deltaPence !== null ? (acc.type === 'asset' ? deltaPence : -deltaPence) : null
    const pct =
      parsedPence !== null && prevPence !== null
        ? calculatePercentChange(parsedPence, prevPence)
        : null
    const anomaly = anomalyByAccountId.get(acc.id) ?? null

    return (
      <div
        key={acc.id}
        className={`px-5 py-3.5 transition space-y-2 ${
          anomaly
            ? anomaly.severity === 'high'
              ? 'bg-rose-500/[0.04] hover:bg-rose-500/[0.07]'
              : 'bg-amber-500/[0.04] hover:bg-amber-500/[0.07]'
            : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
        }`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(195px,235px)_minmax(145px,180px)] items-center gap-3">
          {/* Account Label */}
          <div className="min-w-0 flex items-center gap-3">
            {acc.institution ? (
              <div className="relative shrink-0">
                <ProviderLogo
                  provider={acc.institution}
                  size="sm"
                  fallbackColor={acc.color}
                />
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900"
                  style={{ backgroundColor: acc.color }}
                />
              </div>
            ) : (
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: acc.color }}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {options?.label ?? acc.name}
                </p>
                {options?.badgeText && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      options.badgeTone === 'liability'
                        ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                        : 'bg-sky-500/12 text-sky-600 dark:text-sky-300'
                    }`}
                  >
                    {options.badgeText}
                  </span>
                )}
                {!options?.label &&
                  acc.type === 'liability' &&
                  acc.interestRatePercent !== null && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
                      {formatInterestRate(acc.interestRatePercent)}
                    </span>
                  )}
                {acc.excludeFromDashboard && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold"
                    title="Excluded from Dashboard & Net Worth totals (tracked in Accounts only)"
                  >
                    Excluded from totals
                  </span>
                )}
                {!options?.label && acc.owner !== 'me' && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                    {acc.owner === 'joint'
                      ? `Joint (${acc.ownershipShare}% mine)`
                      : 'Partner'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {options?.sublabel ?? `${acc.category}${acc.institution ? ` · ${acc.institution}` : ''}`}
              </p>
            </div>
          </div>

          {/* Previous Month £ + Copy Single Button */}
          <div className="flex items-center justify-between lg:justify-end gap-2 text-xs whitespace-nowrap">
            <div className="text-right">
              <span className="lg:hidden text-slate-400 mr-1">Prev:</span>
              <span className="tabular-nums text-slate-500 dark:text-slate-400 font-medium">
                {prevPence !== null
                  ? formatGBP(prevPence, {
                      showPence: settings.showPence,
                      privacyMode: settings.privacyMode
                    })
                  : 'No prev'}
              </span>
            </div>
            {prevPence !== null && (
              <button
                type="button"
                title="Copy previous month's balance"
                onClick={() =>
                  setInputs((prev) => ({
                    ...prev,
                    [acc.id]: penceToInputString(prevPence)
                  }))
                }
                className="p-1 rounded-md text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition"
              >
                <ArrowRightCircle className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* £ Balance Input (Supports Inline Arithmetic) + Note Toggle */}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400 select-none">
                  £
                </span>
                <input
                  ref={(el) => {
                    inputRefs.current[globalIdx] = el
                  }}
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00 or 100+50"
                  value={rawVal}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, [acc.id]: e.target.value }))
                  }
                  onBlur={() => normalizeArithmeticIfValid(acc.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      normalizeArithmeticIfValid(acc.id)
                      const nextInput = inputRefs.current[globalIdx + 1]
                      if (nextInput) {
                        nextInput.focus()
                        nextInput.select()
                      }
                    }
                  }}
                  className={`w-full pl-7 pr-3 py-2 rounded-xl border bg-white dark:bg-slate-950 text-right text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 ${
                    anomaly
                      ? anomaly.severity === 'high'
                        ? 'border-rose-400 dark:border-rose-500/80 focus:ring-rose-500'
                        : 'border-amber-400 dark:border-amber-500/80 focus:ring-amber-500'
                      : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                  }`}
                />
              </div>

              <button
                type="button"
                title={
                  hasNote
                    ? 'Edit account note for this month'
                    : 'Add a note for this account this month'
                }
                onClick={() =>
                  setOpenNoteRows((prev) => ({
                    ...prev,
                    [acc.id]: !prev[acc.id]
                  }))
                }
                className={`p-2 rounded-xl border transition shrink-0 ${
                  hasNote || isNoteOpen
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                }`}
              >
                <StickyNote className="w-4 h-4" />
              </button>
            </div>

            {evaluated.isExpression && (
              <div className="mt-1 flex items-center justify-end gap-1 text-[11px] pr-9">
                <Calculator className="w-3 h-3 text-emerald-500" />
                {evaluated.pence !== null ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    ={' '}
                    {formatGBP(evaluated.pence, {
                      showPence: true,
                      privacyMode: settings.privacyMode
                    })}
                  </span>
                ) : (
                  <span className="text-amber-500">Finish expression...</span>
                )}
              </div>
            )}
          </div>

          {/* Live MoM Change Preview */}
          <div className="flex items-center justify-end">
            <DeltaBadge
              deltaPence={deltaPence}
              impactPence={impactPence}
              percentChange={pct}
              showPence={settings.showPence}
              privacyMode={settings.privacyMode}
            />
          </div>
        </div>

        {/* Inline Typo / Anomaly Guardrail Banner */}
        {anomaly && (
          <div
            className={`lg:ml-9 rounded-lg px-3 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
              anomaly.severity === 'high'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">
                {anomaly.kind === 'missing_previous' && prevPence !== null
                  ? `Left blank — was ${formatGBP(prevPence, {
                      showPence: settings.showPence,
                      privacyMode: settings.privacyMode
                    })} last month`
                  : anomaly.message}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {anomaly.kind === 'missing_previous' && prevPence !== null && (
                <button
                  type="button"
                  onClick={() =>
                    setInputs((prev) => ({
                      ...prev,
                      [acc.id]: penceToInputString(prevPence)
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-current/20 font-semibold hover:opacity-90 transition"
                >
                  Copy prev
                </button>
              )}
              {anomaly.kind !== 'invalid_input' && (
                <button
                  type="button"
                  onClick={() => dismissAnomaly(acc.id)}
                  className="px-2 py-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 font-semibold transition"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {/* Expandable Per-Account Monthly Note */}
        {isNoteOpen && (
          <div className="lg:pl-9 pt-1 flex items-center gap-2">
            <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <input
              type="text"
              placeholder={`Note for ${acc.name} in ${formatMonthLabel(monthKey, 'short')} (e.g., £4k LISA top-up, overpayment made)...`}
              value={rowNotes[acc.id] ?? ''}
              onChange={(e) =>
                setRowNotes((prev) => ({ ...prev, [acc.id]: e.target.value }))
              }
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
            />
          </div>
        )}
      </div>
    )
  }

  const renderSection = (
    title: string,
    subtitle: string,
    sectionAccounts: Account[],
    indexOffset: number
  ) => {
    if (sectionAccounts.length === 0) return null
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
          <span className="text-xs font-medium text-slate-400">
            {sectionAccounts.length} {sectionAccounts.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {sectionAccounts.map((acc, localIdx) => renderAccountRow(acc, indexOffset + localIdx))}
        </div>
      </div>
    )
  }

  const renderPropertiesSection = () => {
    if (propertyEntryGroups.length === 0) return null
    return (
      <div className="rounded-2xl border border-amber-500/25 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-amber-500/[0.06] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Home className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Properties &amp; Mortgages
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Property valuations (+£ Asset) and paired mortgage balances (−£ Liability) entered
                side-by-side
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToProperties}
            className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline"
          >
            Manage Properties ({propertyEntryGroups.length})
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {propertyEntryGroups.map(({ property, assetAccount, mortgageAccount }) => {
            const valPence = assetAccount
              ? (evaluatedByAccountId.get(assetAccount.id)?.pence ?? 0)
              : 0
            const mortPence = mortgageAccount
              ? (evaluatedByAccountId.get(mortgageAccount.id)?.pence ?? 0)
              : 0
            const liveEquity = valPence - mortPence
            const liveLtv = valPence > 0 ? (mortPence / valPence) * 100 : null
            const dealStatus = computeMortgageDealStatus(property)

            return (
              <div key={property.id}>
                {/* Property Pair Sub-Header */}
                <div className="px-5 py-2.5 bg-slate-50/80 dark:bg-slate-950/50 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: property.color }}
                    />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {property.name}
                    </span>
                    {property.owner !== 'me' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                        {property.owner === 'joint'
                          ? `Joint (${property.ownershipShare}% mine)`
                          : 'Partner'}
                      </span>
                    )}
                    {property.hasMortgage && property.interestRatePercent !== null && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300 font-semibold">
                        {property.interestRatePercent.toFixed(2)}%
                        {dealStatus.dealTypeLabel ? ` ${dealStatus.dealTypeLabel}` : ''}
                      </span>
                    )}
                  </div>

                  {valPence > 0 && (
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">
                        Live Equity:{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {formatGBP(liveEquity, {
                            showPence: false,
                            privacyMode: settings.privacyMode
                          })}
                        </strong>
                      </span>
                      {liveLtv !== null && property.hasMortgage && !settings.privacyMode && (
                        <span className="text-slate-500 dark:text-slate-400">
                          LTV:{' '}
                          <strong className="text-amber-600 dark:text-amber-400">
                            {liveLtv.toFixed(1)}%
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Paired Valuation & Mortgage Rows */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {assetAccount &&
                    renderAccountRow(
                      assetAccount,
                      accountIndexById.get(assetAccount.id) ?? 0,
                      {
                        label: 'Estimated Property Value',
                        sublabel: property.valuationSource
                          ? `Valuation via ${property.valuationSource}`
                          : 'Property Asset',
                        badgeText: '+£ Asset',
                        badgeTone: 'asset'
                      }
                    )}
                  {mortgageAccount &&
                    renderAccountRow(
                      mortgageAccount,
                      accountIndexById.get(mortgageAccount.id) ?? 0,
                      {
                        label: 'Mortgage Balance',
                        sublabel: property.mortgageLender
                          ? `Mortgage Liability · ${property.mortgageLender}`
                          : 'Mortgage Liability',
                        badgeText: '−£ Debt',
                        badgeTone: 'liability'
                      }
                    )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-y-auto p-6 lg:p-8 pb-32 max-w-6xl w-full mx-auto space-y-6">
        {/* Header & Month Picker */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                1st-of-the-Month Balance Entry
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  existingSnapshot
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {existingSnapshot ? 'Saved Snapshot' : 'New Snapshot'}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Recording balances for{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatMonthLabel(monthKey, 'firstOfMonth')}
              </strong>
              {previousSummary && (
                <>
                  {' '}
                  · comparing against{' '}
                  <strong>{formatMonthLabel(previousSummary.month, 'firstOfMonth')}</strong>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => requestMonthChange(shiftMonth(monthKey, -1))}
              className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <input
              type="month"
              value={monthInputValue}
              onChange={(e) => {
                const raw = e.target.value
                setMonthInputValue(raw)
                if (raw) {
                  const normalized = tryNormalizeMonthKey(raw)
                  if (normalized) {
                    if (normalized !== monthKey && isDirty) {
                      setPendingMonthKey(normalized)
                      setMonthInputValue(monthKey.slice(0, 7))
                    } else {
                      setMonthKey(normalized)
                    }
                  }
                }
              }}
              onBlur={() => {
                const normalized = tryNormalizeMonthKey(monthInputValue)
                setMonthInputValue(normalized ? normalized.slice(0, 7) : monthKey.slice(0, 7))
              }}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 dark:[color-scheme:dark] px-3 py-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            <button
              type="button"
              onClick={() => requestMonthChange(shiftMonth(monthKey, 1))}
              className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
              title="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {monthKey !== currentMonthKey && (
              <button
                type="button"
                onClick={() => requestMonthChange(currentMonthKey)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                This Month ({formatMonthLabel(currentMonthKey, 'short')})
              </button>
            )}
          </div>
        </div>

        {/* Quick Carry-Forward & Inline Math Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-2.5 text-xs">
          <span className="text-slate-600 dark:text-slate-400">
            Tips: Press{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">
              Enter
            </kbd>{' '}
            to advance rows, type math like{' '}
            <code className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono">
              1450.20 + 300
            </code>
            , or click the note icon to annotate an account.
          </span>
          {previousSummary && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyPreviousIntoEmpty}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 transition"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Fill Blank Rows from {formatMonthLabel(previousSummary.month, 'short')}</span>
              </button>
              <button
                type="button"
                onClick={copyAllPrevious}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 transition"
              >
                <span>Copy All Prev Balances</span>
              </button>
            </div>
          )}
        </div>

        {/* Asset, Property & Liability Entry Tables */}
        {renderSection(
          'Assets (Cash, ISAs, Investments, Pensions)',
          'Enter positive £ values owned on the 1st of the month (enter full 100% balance for Joint accounts)',
          assetAccounts,
          0
        )}

        {renderPropertiesSection()}

        {renderSection(
          'Liabilities (Loans, Credit Cards, Car Finance)',
          'Enter £ balances owed as positive numbers — NetTrack subtracts these from Net Worth automatically',
          liabilityAccounts,
          assetAccounts.length + propertyEntryAccounts.length
        )}

        {/* Monthly Commentary + Delete Snapshot */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-bold text-slate-900 dark:text-white">
              Monthly Snapshot Summary Note (Optional)
            </label>
            {existingSnapshot && (
              <div>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-400 font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete {formatMonthLabel(monthKey, 'short')} Snapshot</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-rose-500 font-semibold">Delete this month?</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteSnapshot(monthKey)
                        setConfirmDelete(false)
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <textarea
            rows={2}
            placeholder="e.g., Annual bonus received, topped up Stocks & Shares ISA, paid off car finance..."
            value={monthlyNotes}
            onChange={(e) => setMonthlyNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* Pre-Save Anomaly Review Drawer */}
      {showAnomalyReview && activeAnomalies.length > 0 && (
        <div className="border-t border-amber-500/30 bg-amber-50/95 dark:bg-amber-950/40 backdrop-blur px-5 xl:px-6 py-3.5">
          <div className="max-w-6xl mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="text-sm font-bold">
                  Review {activeAnomalies.length}{' '}
                  {activeAnomalies.length === 1 ? 'flagged entry' : 'flagged entries'} before saving
                </span>
                {hasInvalidInputs && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    Fix invalid £ inputs before saving
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAnomalyReview(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/30 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/10 transition"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Keep Editing</span>
                </button>
                <button
                  type="button"
                  disabled={saving || hasInvalidInputs}
                  onClick={executeSave}
                  title={hasInvalidInputs ? 'Fix invalid £ inputs before saving' : undefined}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition"
                >
                  {saving ? 'Saving...' : 'Save Anyway'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeAnomalies.map((a) => (
                <button
                  key={a.accountId}
                  type="button"
                  onClick={() => focusAccountInput(a.accountId)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition ${
                    a.severity === 'high'
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                      : 'bg-white/80 dark:bg-slate-900/80 border-amber-500/30 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15'
                  }`}
                >
                  <span className="font-bold">{a.accountName}:</span>
                  <span>
                    {a.kind === 'missing_previous'
                      ? 'Blank (had balance last month)'
                      : a.message}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Live Calculation & Save Footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-5 xl:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 xl:gap-6">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Projected Assets
            </p>
            <p className="text-sm font-bold text-sky-600 dark:text-sky-400 tabular-nums">
              {formatGBP(livePreview.assetsPence, {
                showPence: settings.showPence,
                privacyMode: settings.privacyMode
              })}
            </p>
          </div>

          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Projected Liabilities
            </p>
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {formatGBP(livePreview.liabilitiesPence, {
                showPence: settings.showPence,
                privacyMode: settings.privacyMode
              })}
            </p>
          </div>

          <div className="pl-3 xl:pl-4 border-l border-slate-200 dark:border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Projected Net Worth
            </p>
            <div className="flex items-center gap-2.5">
              <span className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatGBP(livePreview.netWorthPence, {
                  showPence: settings.showPence,
                  privacyMode: settings.privacyMode
                })}
              </span>
              <DeltaBadge
                deltaPence={livePreview.deltaPence}
                percentChange={livePreview.deltaPercent}
                showPence={settings.showPence}
                privacyMode={settings.privacyMode}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {activeAnomalies.length > 0 && !savedBanner && (
            <button
              type="button"
              onClick={() => setShowAnomalyReview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-500/20 transition whitespace-nowrap"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {activeAnomalies.length}{' '}
                {activeAnomalies.length === 1 ? 'check' : 'checks'}
              </span>
            </button>
          )}
          {savedBanner && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="w-4 h-4" />
              <span>{savedBanner}</span>
            </span>
          )}
          <button
            type="button"
            disabled={
              saving ||
              (!existingSnapshot && livePreview.filledCount === 0 && monthlyNotes.trim() === '')
            }
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 xl:px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow-sm transition whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Saving...'
                : `Save ${formatMonthLabel(monthKey, 'firstOfMonth')} (${livePreview.filledCount}/${orderedEntryAccounts.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Unsaved Month Switch Confirmation Modal */}
      {pendingMonthKey && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingMonthKey(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Discard unsaved balance changes?
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  You have unsaved entries for{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatMonthLabel(monthKey, 'firstOfMonth')}
                  </strong>
                  . Switching to{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {formatMonthLabel(pendingMonthKey, 'firstOfMonth')}
                  </strong>{' '}
                  will discard them.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingMonthKey(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextMonth = pendingMonthKey
                  setPendingMonthKey(null)
                  setMonthKey(nextMonth)
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition"
              >
                Discard &amp; Switch Month
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
