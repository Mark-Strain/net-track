import React, { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  LifeBuoy,
  PiggyBank,
  ShieldAlert,
  ShieldCheck,
  X
} from 'lucide-react'
import {
  AppSettings,
  MonthlySummary,
  OwnerFilter,
  TaxYearAllowance,
  UpsertTaxYearAllowanceInput
} from '@shared/types'
import { formatGBP, parseGBPToPence, penceToInputString } from '@shared/currency'
import {
  computeEmergencyFundRunway,
  computeFscsExposure,
  computeTaxYearAllowanceSummary,
  UK_DEFAULT_PENSION_LIMIT_PENCE
} from '@shared/calculations'

interface UkHealthSectionProps {
  activeOwnerTotalSummary: MonthlySummary | null
  taxYearAllowances: TaxYearAllowance[]
  ownerFilter: OwnerFilter
  hasMultiOwnerAccounts: boolean
  hasPartnerAccounts: boolean
  settings: AppSettings
  onUpsertTaxYearAllowance: (input: UpsertTaxYearAllowanceInput) => Promise<void>
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>
}

export const UkHealthSection: React.FC<UkHealthSectionProps> = ({
  activeOwnerTotalSummary,
  taxYearAllowances,
  ownerFilter,
  hasMultiOwnerAccounts,
  hasPartnerAccounts,
  settings,
  onUpsertTaxYearAllowance,
  onUpdateSettings
}) => {
  const allowanceSummary = useMemo(
    () =>
      computeTaxYearAllowanceSummary(taxYearAllowances, activeOwnerTotalSummary, {
        ownerFilter,
        isMultiPersonHousehold: hasPartnerAccounts
      }),
    [taxYearAllowances, activeOwnerTotalSummary, ownerFilter, hasPartnerAccounts]
  )

  const fscs = useMemo(
    () => computeFscsExposure(activeOwnerTotalSummary, ownerFilter),
    [activeOwnerTotalSummary, ownerFilter]
  )

  const runway = useMemo(
    () =>
      computeEmergencyFundRunway(
        activeOwnerTotalSummary,
        settings.monthlyEssentialExpensesPence
      ),
    [activeOwnerTotalSummary, settings.monthlyEssentialExpensesPence]
  )

  // Inline editor state for Tax-Year Allowances
  const [editingAllowance, setEditingAllowance] = useState(false)
  const [editOwner, setEditOwner] = useState<'me' | 'partner'>(
    ownerFilter === 'partner' ? 'partner' : 'me'
  )
  const [isaInput, setIsaInput] = useState('')
  const [lisaInput, setLisaInput] = useState('')
  const [pensionInput, setPensionInput] = useState('')
  const [pensionLimitInput, setPensionLimitInput] = useState('')
  const [savingAllowance, setSavingAllowance] = useState(false)
  const [allowanceError, setAllowanceError] = useState<string | null>(null)

  // Inline editor state for Monthly Essential Expenses (Emergency Fund Runway)
  const [editingExpenses, setEditingExpenses] = useState(false)
  const [expensesInput, setExpensesInput] = useState('')
  const [savingExpenses, setSavingExpenses] = useState(false)
  const [expensesError, setExpensesError] = useState<string | null>(null)

  const loadAllowanceIntoForm = (targetOwner: 'me' | 'partner') => {
    const existing = taxYearAllowances.find(
      (a) => a.taxYear === allowanceSummary.info.taxYear && a.owner === targetOwner
    )
    setEditOwner(targetOwner)
    setIsaInput(existing ? penceToInputString(existing.isaUsedPence) : '0')
    setLisaInput(existing ? penceToInputString(existing.lisaUsedPence) : '0')
    setPensionInput(existing ? penceToInputString(existing.pensionUsedPence) : '0')
    setPensionLimitInput(
      penceToInputString(existing?.pensionLimitPence ?? UK_DEFAULT_PENSION_LIMIT_PENCE)
    )
  }

  const openAllowanceEditor = () => {
    const defaultOwner = ownerFilter === 'partner' ? 'partner' : 'me'
    loadAllowanceIntoForm(defaultOwner)
    setAllowanceError(null)
    setEditingAllowance(true)
  }

  const handleSaveAllowance = async (e: React.FormEvent) => {
    e.preventDefault()
    setAllowanceError(null)
    const parseNonEmpty = (raw: string, fallback: number): number | null => {
      if (raw.trim() === '') return fallback
      return parseGBPToPence(raw)
    }
    const isaUsed = parseNonEmpty(isaInput, 0)
    const lisaUsed = parseNonEmpty(lisaInput, 0)
    const pensionUsed = parseNonEmpty(pensionInput, 0)
    const pensionLimit = parseNonEmpty(pensionLimitInput, UK_DEFAULT_PENSION_LIMIT_PENCE)
    if (isaUsed === null || lisaUsed === null || pensionUsed === null || pensionLimit === null) {
      setAllowanceError('Please enter valid £ amounts (or clear a field for £0).')
      return
    }
    setSavingAllowance(true)
    try {
      await onUpsertTaxYearAllowance({
        taxYear: allowanceSummary.info.taxYear,
        owner: editOwner,
        isaUsedPence: Math.max(0, isaUsed),
        lisaUsedPence: Math.max(0, lisaUsed),
        pensionUsedPence: Math.max(0, pensionUsed),
        pensionLimitPence: Math.max(0, pensionLimit)
      })
      setEditingAllowance(false)
    } finally {
      setSavingAllowance(false)
    }
  }

  const openExpensesEditor = () => {
    setExpensesInput(
      settings.monthlyEssentialExpensesPence > 0
        ? penceToInputString(settings.monthlyEssentialExpensesPence)
        : ''
    )
    setExpensesError(null)
    setEditingExpenses(true)
  }

  const handleSaveExpenses = async (e: React.FormEvent) => {
    e.preventDefault()
    setExpensesError(null)
    const trimmed = expensesInput.trim()
    const parsed = trimmed === '' ? 0 : parseGBPToPence(trimmed)
    if (parsed === null) {
      setExpensesError('Please enter a valid monthly £ amount (or leave blank to clear).')
      return
    }
    setSavingExpenses(true)
    try {
      await onUpdateSettings({ monthlyEssentialExpensesPence: Math.max(0, parsed) })
      setEditingExpenses(false)
    } finally {
      setSavingExpenses(false)
    }
  }

  const runwayBarPercent =
    runway.runwayMonths !== null ? Math.min(100, (runway.runwayMonths / 12) * 100) : 0

  const runwayBadge =
    runway.status === 'low'
      ? {
          label: 'Below 3m Target',
          cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
        }
      : runway.status === 'building'
        ? {
            label: 'Building (3–6m)',
            cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
          }
        : runway.status === 'healthy'
          ? {
              label: 'Healthy (6–12m)',
              cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
            }
          : runway.status === 'strong'
            ? {
                label: 'Strong (12m+)',
                cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
              }
            : null

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {/* 1. UK Tax-Year Allowance Tracker (6 Apr – 5 Apr) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <PiggyBank className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Tax-Year Allowances
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                <CalendarClock className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {allowanceSummary.info.taxYear} · {allowanceSummary.info.daysRemaining}{' '}
                  {allowanceSummary.info.daysRemaining === 1 ? 'day' : 'days'} until 5 Apr
                  {allowanceSummary.personCount === 2 ? ' · 2×' : ''}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (editingAllowance ? setEditingAllowance(false) : openAllowanceEditor())}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 transition shrink-0"
          >
            {editingAllowance ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <Edit3 className="w-3 h-3" />
                <span>Update</span>
              </>
            )}
          </button>
        </div>

        {editingAllowance ? (
          <form onSubmit={handleSaveAllowance} className="space-y-3 text-xs">
            {hasMultiOwnerAccounts && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  Editing allowance for:
                </span>
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                  {(['me', 'partner'] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => loadAllowanceIntoForm(o)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition ${
                        editOwner === o
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {o === 'me' ? 'Me' : 'Partner'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Cash / S&amp;S ISA Used (£)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={isaInput}
                  onChange={(e) => setIsaInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Lifetime ISA Used (£ / £4k)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={lisaInput}
                  onChange={(e) => setLisaInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Pension Contrib Used (£)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={pensionInput}
                  onChange={(e) => setPensionInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Pension Annual Limit (£)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={pensionLimitInput}
                  onChange={(e) => setPensionLimitInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {allowanceError && (
              <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                {allowanceError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={savingAllowance}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold transition"
              >
                {savingAllowance ? 'Saving...' : 'Save Allowances'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {/* Total ISA (£20k) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1 gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  ISA Allowance
                </span>
                <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  <strong
                    className={
                      allowanceSummary.isaOverLimitPence > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-800 dark:text-slate-100'
                    }
                  >
                    {formatGBP(allowanceSummary.isaTotalUsedPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </strong>{' '}
                  /{' '}
                  {formatGBP(allowanceSummary.isaLimitPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    allowanceSummary.isaOverLimitPence > 0 ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, allowanceSummary.isaPercent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span>Includes LISA sub-limit</span>
                <span className="tabular-nums">
                  {allowanceSummary.isaOverLimitPence > 0
                    ? `${formatGBP(allowanceSummary.isaOverLimitPence, { showPence: false, privacyMode: settings.privacyMode })} over limit`
                    : `${formatGBP(allowanceSummary.isaRemainingPence, { showPence: false, privacyMode: settings.privacyMode })} left`}
                </span>
              </div>
            </div>

            {/* LISA (£4k sub-limit + £1k bonus) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1 gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Lifetime ISA (Sub-limit)
                </span>
                <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  <strong
                    className={
                      allowanceSummary.lisaOverLimitPence > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-800 dark:text-slate-100'
                    }
                  >
                    {formatGBP(allowanceSummary.lisaUsedPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </strong>{' '}
                  /{' '}
                  {formatGBP(allowanceSummary.lisaLimitPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    allowanceSummary.lisaOverLimitPence > 0 ? 'bg-rose-500' : 'bg-teal-500'
                  }`}
                  style={{ width: `${Math.min(100, allowanceSummary.lisaPercent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  +
                  {formatGBP(allowanceSummary.lisaBonusPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}{' '}
                  govt bonus (25%)
                </span>
                <span className="tabular-nums">
                  {formatGBP(allowanceSummary.lisaRemainingPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}{' '}
                  left
                </span>
              </div>
            </div>

            {/* Pension (£60k) */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1 gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Pension Annual Allowance
                </span>
                <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  <strong
                    className={
                      allowanceSummary.pensionOverLimitPence > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-800 dark:text-slate-100'
                    }
                  >
                    {formatGBP(allowanceSummary.pensionUsedPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </strong>{' '}
                  /{' '}
                  {formatGBP(allowanceSummary.pensionLimitPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    allowanceSummary.pensionOverLimitPence > 0 ? 'bg-rose-500' : 'bg-violet-500'
                  }`}
                  style={{ width: `${Math.min(100, allowanceSummary.pensionPercent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span>Annual contribution cap</span>
                <span className="tabular-nums">
                  {allowanceSummary.pensionOverLimitPence > 0
                    ? `${formatGBP(allowanceSummary.pensionOverLimitPence, { showPence: false, privacyMode: settings.privacyMode })} over limit`
                    : `${formatGBP(allowanceSummary.pensionRemainingPence, { showPence: false, privacyMode: settings.privacyMode })} left`}
                </span>
              </div>
            </div>

            {/* Premium Bonds (£50k cap from balances) */}
            {allowanceSummary.hasPremiumBondsAccount && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    NS&amp;I Premium Bonds Cap
                  </span>
                  <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-800 dark:text-slate-100">
                      {formatGBP(allowanceSummary.premiumBondsBalancePence, {
                        showPence: false,
                        privacyMode: settings.privacyMode
                      })}
                    </strong>{' '}
                    /{' '}
                    {formatGBP(allowanceSummary.premiumBondsCapPence, {
                      showPence: false,
                      privacyMode: settings.privacyMode
                    })}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${Math.min(100, allowanceSummary.premiumBondsPercent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Emergency Fund Runway */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Emergency Fund Runway
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cash, Savings, Cash ISA &amp; Premium Bonds
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (editingExpenses ? setEditingExpenses(false) : openExpensesEditor())}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 transition shrink-0"
          >
            {editingExpenses ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <Edit3 className="w-3 h-3" />
                <span>{runway.status === 'unconfigured' ? 'Set Expenses' : 'Edit'}</span>
              </>
            )}
          </button>
        </div>

        {editingExpenses ? (
          <form onSubmit={handleSaveExpenses} className="space-y-3 text-xs">
            <p className="text-slate-500 dark:text-slate-400">
              Enter your monthly essential living costs (mortgage/rent, bills, groceries) to
              calculate how many months your liquid cash covers.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Monthly Essential Expenses (£)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">
                  £
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 2500"
                  value={expensesInput}
                  onChange={(e) => setExpensesInput(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
            {expensesError && (
              <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                {expensesError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingExpenses}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold transition"
              >
                {savingExpenses ? 'Saving...' : 'Save Monthly Expenses'}
              </button>
            </div>
          </form>
        ) : runway.status === 'unconfigured' ? (
          <div className="space-y-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                Liquid Cash Buffer
              </p>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatGBP(runway.liquidCashPence, {
                  showPence: settings.showPence,
                  privacyMode: settings.privacyMode
                })}
              </p>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Set your monthly essential expenses to see how many months of runway your liquid cash
              provides against the 3–6 month UK benchmark.
            </p>
            <button
              type="button"
              onClick={openExpensesEditor}
              className="w-full py-2 rounded-xl border border-dashed border-sky-500/40 bg-sky-500/5 hover:bg-sky-500/10 text-xs font-semibold text-sky-600 dark:text-sky-400 transition"
            >
              + Set Monthly Essential Expenses (£)
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Cash Runway
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {settings.privacyMode
                    ? '•• mo'
                    : `${(runway.runwayMonths ?? 0).toFixed(1)} months`}
                </p>
              </div>
              {runwayBadge && (
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${runwayBadge.cls}`}
                >
                  {runwayBadge.label}
                </span>
              )}
            </div>

            {/* 0–12 Month Gauge Bar with 3m and 6m benchmark ticks */}
            <div className="space-y-1.5">
              <div className="relative h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    runway.status === 'low'
                      ? 'bg-rose-500'
                      : runway.status === 'building'
                        ? 'bg-amber-500'
                        : runway.status === 'healthy'
                          ? 'bg-emerald-500'
                          : 'bg-sky-500'
                  }`}
                  style={{ width: `${Math.max(2, runwayBarPercent)}%` }}
                />
                {/* 3m (25%) and 6m (50%) markers */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white/80 dark:bg-slate-950/80"
                  style={{ left: '25%' }}
                  title="3 months"
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white/80 dark:bg-slate-950/80"
                  style={{ left: '50%' }}
                  title="6 months"
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>0m</span>
                <span>3m</span>
                <span>6m target</span>
                <span>12m+</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Liquid Cash</p>
                <p className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {formatGBP(runway.liquidCashPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Essential / mo</p>
                <p className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {formatGBP(runway.monthlyEssentialExpensesPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </p>
              </div>
            </div>

            {runway.shortfallTo6MonthsPence > 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                  {formatGBP(runway.shortfallTo6MonthsPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </strong>{' '}
                more cash needed to reach a 6-month buffer.
              </p>
            ) : (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                6-month target met with{' '}
                <strong className="tabular-nums">
                  {formatGBP(runway.surplusAbove6MonthsPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </strong>{' '}
                surplus cash.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 3. FSCS £120k Deposit Protection Alert */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                fscs.exceededCount > 0
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : fscs.approachingCount > 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {fscs.exceededCount > 0 ? (
                <ShieldAlert className="w-5 h-5" />
              ) : fscs.approachingCount > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                FSCS £120k Protection
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cash deposits grouped by UK banking licence
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
              fscs.exceededCount > 0
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                : fscs.approachingCount > 0
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
            }`}
          >
            {fscs.exceededCount > 0
              ? `${fscs.exceededCount} Over Limit`
              : fscs.approachingCount > 0
                ? `${fscs.approachingCount} Near Limit`
                : 'Protected'}
          </span>
        </div>

        {fscs.institutions.length === 0 ? (
          <div className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
            <p>
              No UK cash deposit accounts (Current, Savings, or Cash ISA) with an institution name
              recorded in this month.
            </p>
            <p className="text-[11px] text-slate-400">
              Add a bank/building society name to your cash accounts to automatically monitor the
              £120,000 (£240,000 joint) FSCS limit.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {fscs.exceededCount > 0 ? (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <strong className="tabular-nums">
                  {formatGBP(fscs.totalAtRiskPence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </strong>{' '}
                above FSCS deposit limits across {fscs.exceededCount}{' '}
                {fscs.exceededCount === 1 ? 'institution' : 'institutions'}.
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  All {fscs.institutions.length}{' '}
                  {fscs.institutions.length === 1 ? 'institution' : 'institutions'} within FSCS
                  deposit protection limits.
                </span>
              </div>
            )}

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {fscs.institutions.map((inst) => (
                <div key={inst.institution}>
                  <div className="flex items-center justify-between text-xs mb-1 gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {inst.institution}
                      {inst.isJointLimit && (
                        <span className="ml-1 text-[10px] font-medium text-slate-400">
                          (Joint £240k)
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums text-[11px] shrink-0 text-slate-500 dark:text-slate-400">
                      <strong
                        className={
                          inst.status === 'exceeded'
                            ? 'text-rose-600 dark:text-rose-400'
                            : inst.status === 'approaching'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-800 dark:text-slate-100'
                        }
                      >
                        {formatGBP(inst.totalPence, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}
                      </strong>{' '}
                      /{' '}
                      {formatGBP(inst.limitPence, {
                        showPence: false,
                        privacyMode: settings.privacyMode
                      })}
                    </span>
                  </div>
                  {inst.isSharedLicenceGroup && (
                    <div className="mb-1">
                      <span
                        title={`Shared licence: ${inst.brands.join(' + ')}`}
                        className="inline-block max-w-full truncate px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        Shared licence: {inst.brands.join(' + ')}
                      </span>
                    </div>
                  )}
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        inst.status === 'exceeded'
                          ? 'bg-rose-500'
                          : inst.status === 'approaching'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, inst.utilizationPercent))}%` }}
                    />
                  </div>
                  {inst.status === 'exceeded' && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium mt-0.5 tabular-nums">
                      +
                      {formatGBP(inst.overLimitPence, {
                        showPence: false,
                        privacyMode: settings.privacyMode
                      })}{' '}
                      unprotected ({inst.accountNames.join(', ')})
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
