import React, { useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  Award,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  Flame,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  X
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AppSettings,
  CreateMilestoneInput,
  Milestone,
  MilestoneTargetType,
  MonthlySnapshot,
  OwnerFilter,
  UpdateMilestoneInput,
  WealthLens
} from '@shared/types'
import {
  formatGBP,
  formatMonthLabel,
  getCurrentFirstOfMonth,
  parseGBPToPence,
  penceToInputString
} from '@shared/currency'
import {
  applyScopeFilters,
  buildMonthlySummaries,
  computeMilestoneStatuses,
  computeWealthProjection,
  monthDiff
} from '@shared/calculations'

interface GoalsPageProps {
  accounts: Account[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  milestones: Milestone[]
  ownerFilter: OwnerFilter
  settings: AppSettings
  onCreateMilestone: (input: CreateMilestoneInput) => Promise<void>
  onUpdateMilestone: (input: UpdateMilestoneInput) => Promise<void>
  onDeleteMilestone: (id: string) => Promise<void>
}

const MILESTONE_COLORS = [
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#f43f5e',
  '#2dd4bf',
  '#eab308'
]

export const GoalsPage: React.FC<GoalsPageProps> = ({
  accounts,
  snapshots,
  balances,
  milestones,
  ownerFilter,
  settings,
  onCreateMilestone,
  onUpdateMilestone,
  onDeleteMilestone
}) => {
  // Scope accounts/balances to active Household Owner filter
  const ownerScoped = useMemo(
    () => applyScopeFilters(accounts, balances, { wealthLens: 'total', ownerFilter }),
    [accounts, balances, ownerFilter]
  )

  const milestoneStatuses = useMemo(
    () =>
      computeMilestoneStatuses(
        milestones,
        ownerScoped.accounts,
        snapshots,
        ownerScoped.balances
      ),
    [milestones, ownerScoped, snapshots]
  )

  // Starting pot options for FIRE / Projection Sandbox
  const [potLens, setPotLens] = useState<WealthLens>('ex_property')
  const projectionScope = useMemo(
    () => applyScopeFilters(accounts, balances, { wealthLens: potLens, ownerFilter }),
    [accounts, balances, potLens, ownerFilter]
  )
  const projectionSummaries = useMemo(
    () => buildMonthlySummaries(projectionScope.accounts, snapshots, projectionScope.balances),
    [projectionScope, snapshots]
  )

  const latestSummary =
    projectionSummaries.length > 0 ? projectionSummaries[projectionSummaries.length - 1] : null
  const startingPence = latestSummary ? latestSummary.netWorthPence : 0
  const startMonth = latestSummary ? latestSummary.month : getCurrentFirstOfMonth()

  // Compute trailing 6-month average monthly gain for smart pre-seeding
  const trailingMonthlyGainPence = useMemo(() => {
    if (projectionSummaries.length < 2) return 1000_00
    const recent = projectionSummaries.slice(-7)
    const elapsedMonths = Math.max(1, monthDiff(recent[0].month, recent[recent.length - 1].month))
    const diff = recent[recent.length - 1].netWorthPence - recent[0].netWorthPence
    return Math.max(0, Math.round(diff / elapsedMonths))
  }, [projectionSummaries])

  const [monthlyContribInput, setMonthlyContribInput] = useState<string>(() =>
    penceToInputString(trailingMonthlyGainPence)
  )
  const [hasCustomContrib, setHasCustomContrib] = useState(false)
  const [annualReturnPct, setAnnualReturnPct] = useState<number>(5.0)
  const [horizonYears, setHorizonYears] = useState<number>(15)
  const [swrPercent, setSwrPercent] = useState<number>(4.0)
  const [targetIncomeInput, setTargetIncomeInput] = useState<string>('30000')

  useEffect(() => {
    if (!hasCustomContrib) {
      setMonthlyContribInput(penceToInputString(trailingMonthlyGainPence))
    }
  }, [trailingMonthlyGainPence, hasCustomContrib])

  const monthlyContributionPence = useMemo(
    () => Math.max(0, parseGBPToPence(monthlyContribInput) ?? 0),
    [monthlyContribInput]
  )
  const targetAnnualIncomePence = useMemo(
    () => Math.max(0, parseGBPToPence(targetIncomeInput) ?? 0),
    [targetIncomeInput]
  )

  const forecast = useMemo(
    () =>
      computeWealthProjection({
        startingPence,
        startMonth,
        monthlyContributionPence,
        annualRealReturnPercent: annualReturnPct,
        horizonYears,
        swrPercent,
        targetAnnualIncomePence
      }),
    [
      startingPence,
      startMonth,
      monthlyContributionPence,
      annualReturnPct,
      horizonYears,
      swrPercent,
      targetAnnualIncomePence
    ]
  )

  // Milestone Create/Edit Modal State
  const [modalOpen, setModalOpen] = useState(false)
  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [formTitle, setFormTitle] = useState('')
  const [formType, setFormType] = useState<MilestoneTargetType>('net_worth')
  const [formTargetInput, setFormTargetInput] = useState('100000')
  const [formTargetRef, setFormTargetRef] = useState('')
  const [formColor, setFormColor] = useState('#10b981')

  useEffect(() => {
    if (!modalOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [modalOpen])

  const assetAccounts = accounts.filter(
    (a) =>
      a.type === 'asset' &&
      !a.isArchived &&
      (!a.excludeFromDashboard || a.id === editingMilestone?.targetRef)
  )
  const liabilityAccounts = accounts.filter(
    (a) =>
      a.type === 'liability' &&
      !a.isArchived &&
      (!a.excludeFromDashboard || a.id === editingMilestone?.targetRef)
  )

  const openCreateModal = () => {
    setEditingMilestone(null)
    setFormTitle('')
    setFormType('net_worth')
    setFormTargetInput('100000')
    setFormTargetRef('')
    setFormColor('#10b981')
    setModalOpen(true)
  }

  const openEditModal = (ms: Milestone) => {
    setEditingMilestone(ms)
    setFormTitle(ms.title)
    setFormType(ms.targetType)
    setFormTargetInput(penceToInputString(ms.targetPence))
    setFormTargetRef(ms.targetRef)
    setFormColor(ms.color)
    setModalOpen(true)
  }

  const applyPreset = (
    title: string,
    type: MilestoneTargetType,
    pounds: number,
    color: string,
    ref = ''
  ) => {
    setFormTitle(title)
    setFormType(type)
    setFormTargetInput(String(pounds))
    setFormTargetRef(ref)
    setFormColor(color)
  }

  const handleSaveMilestone = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitle.trim()) return
    if (formType === 'account' && !formTargetRef) return
    const targetPence =
      formType === 'debt_payoff'
        ? Math.max(0, parseGBPToPence(formTargetInput) ?? 0)
        : Math.max(100, parseGBPToPence(formTargetInput) ?? 0)

    if (editingMilestone) {
      await onUpdateMilestone({
        id: editingMilestone.id,
        title: formTitle,
        targetType: formType,
        targetPence,
        targetRef: formType === 'account' || formType === 'debt_payoff' ? formTargetRef : '',
        color: formColor
      })
    } else {
      await onCreateMilestone({
        title: formTitle,
        targetType: formType,
        targetPence,
        targetRef: formType === 'account' || formType === 'debt_payoff' ? formTargetRef : '',
        color: formColor
      })
    }
    setModalOpen(false)
  }

  const fireTargetPounds = forecast.fireTargetPence / 100
  const maxChartPounds = Math.max(...forecast.points.map((p) => p.projectedPounds), 1)
  const showFireLine =
    fireTargetPounds > 0 && fireTargetPounds <= maxChartPounds * 1.45 && !settings.privacyMode

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Goals, Milestones &amp; Trajectory Forecast
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track UK wealth &amp; debt-payoff milestones with automatic ETA predictions, and model
            your long-term compounding / FIRE trajectory.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
        >
          <Plus className="w-4 h-4" />
          <span>New Milestone</span>
        </button>
      </div>

      {/* Section 1: Milestones & ETA Predictor */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Milestones &amp; ETA Predictor
            </h3>
          </div>
          {milestoneStatuses.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              ETAs estimated from your trailing 6-month pace
            </span>
          )}
        </div>

        {milestoneStatuses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-8 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Set Your First Financial Milestone
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Add targets like £100k Net Worth, £50k Liquid ISA Pot, or Mortgage-Free to track
                progress bars and predicted crossing dates automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Milestone</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {milestoneStatuses.map((ms) => (
              <div
                key={ms.milestone.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ms.milestone.color }}
                      />
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {ms.milestone.title}
                      </h4>
                      {ms.isAchieved && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Achieved</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {ms.targetLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {confirmDeleteId !== ms.milestone.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null)
                            openEditModal(ms.milestone)
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          title="Edit milestone"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ms.milestone.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                          title="Delete milestone"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteMilestone(ms.milestone.id)
                            setConfirmDeleteId(null)
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-bold text-base text-slate-900 dark:text-white tabular-nums">
                      {formatGBP(ms.currentPence, {
                        showPence: settings.showPence,
                        privacyMode: settings.privacyMode
                      })}
                      <span className="text-xs font-normal text-slate-400">
                        {' '}
                        /{' '}
                        {formatGBP(ms.milestone.targetPence, {
                          showPence: false,
                          privacyMode: settings.privacyMode
                        })}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums text-slate-700 dark:text-slate-200">
                      {settings.privacyMode ? '••%' : `${ms.progressPercent.toFixed(1)}%`}
                    </span>
                  </div>

                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(2, ms.progressPercent)}%`,
                        backgroundColor: ms.milestone.color
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {ms.isAchieved ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        Crossed on{' '}
                        {ms.achievedMonth
                          ? formatMonthLabel(ms.achievedMonth, 'firstOfMonth')
                          : 'latest snapshot'}
                      </span>
                    ) : (
                      <>
                        <span>
                          {formatGBP(ms.remainingPence, {
                            showPence: false,
                            privacyMode: settings.privacyMode
                          })}{' '}
                          remaining
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {ms.estimatedMonth ? (
                            <span>
                              Est. <strong>{formatMonthLabel(ms.estimatedMonth)}</strong> (
                              {ms.monthsRemaining}{' '}
                              {ms.monthsRemaining === 1 ? 'mo' : 'mos'}
                              {ms.avgMonthlyGainPence !== null && !settings.privacyMode
                                ? ` @ ${formatGBP(ms.avgMonthlyGainPence, {
                                    showPence: false,
                                    signed: true
                                  })}/mo`
                                : ''}
                              )
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              Log positive trend to estimate ETA
                            </span>
                          )}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Projection & FIRE Sandbox */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-5 lg:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Compounding &amp; FIRE Trajectory Sandbox
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seeded from your{' '}
                <strong>{formatMonthLabel(startMonth, 'firstOfMonth')}</strong> balances (in
                today&apos;s real £ purchasing power)
              </p>
            </div>
          </div>

          {/* Starting Pot Selector */}
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            {(
              [
                { id: 'ex_property', label: 'Investable (Ex-Property)' },
                { id: 'liquid', label: 'Liquid Only' },
                { id: 'total', label: 'Total Net Worth' }
              ] as Array<{ id: WealthLens; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPotLens(opt.id)}
                className={`px-3 py-1.5 rounded-lg transition ${
                  potLens === opt.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Controls Strip */}
        <div className="p-5 lg:p-6 bg-slate-50/60 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Control 1: Monthly Contribution */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                Monthly Contribution
              </label>
              {hasCustomContrib && (
                <button
                  type="button"
                  onClick={() => {
                    setHasCustomContrib(false)
                    setMonthlyContribInput(penceToInputString(trailingMonthlyGainPence))
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>6M Avg</span>
                </button>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                £
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={monthlyContribInput}
                onChange={(e) => {
                  setHasCustomContrib(true)
                  setMonthlyContribInput(e.target.value)
                }}
                className="w-full pl-7 pr-12 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                /mo
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Starting pot:{' '}
              <strong className="text-slate-600 dark:text-slate-300">
                {formatGBP(startingPence, {
                  showPence: false,
                  privacyMode: settings.privacyMode
                })}
              </strong>
            </p>
          </div>

          {/* Control 2: Expected Real Return % */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                Real Annual Return
              </label>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {annualReturnPct.toFixed(1)}% / yr
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={11}
              step={0.5}
              value={annualReturnPct}
              onChange={(e) => setAnnualReturnPct(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer mt-2"
            />
            <div className="flex items-center gap-1.5 pt-0.5">
              {[
                { label: '3% Cautious', val: 3 },
                { label: '5% Balanced', val: 5 },
                { label: '7% Equity', val: 7 }
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => setAnnualReturnPct(p.val)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition ${
                    annualReturnPct === p.val
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Control 3: Horizon */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Projection Horizon
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[5, 10, 15, 20, 25, 30].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setHorizonYears(yr)}
                  className={`py-1.5 rounded-lg text-xs font-semibold border transition ${
                    horizonYears === yr
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {yr}Y
                </button>
              ))}
            </div>
          </div>

          {/* Control 4: Target Retirement Income & SWR */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-slate-700 dark:text-slate-200">
                Target Income &amp; SWR
              </label>
              <div className="inline-flex rounded bg-slate-200/80 dark:bg-slate-800 p-0.5 text-[10px] font-bold">
                {[3.5, 4.0].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setSwrPercent(rate)}
                    className={`px-1.5 py-0.5 rounded transition ${
                      swrPercent === rate
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white'
                        : 'text-slate-500'
                    }`}
                  >
                    {rate.toFixed(1)}%
                  </button>
                ))}
              </div>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                £
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={targetIncomeInput}
                onChange={(e) => setTargetIncomeInput(e.target.value)}
                className="w-full pl-7 pr-12 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                /yr
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              FIRE Pot:{' '}
              <strong className="text-purple-600 dark:text-purple-400">
                {formatGBP(forecast.fireTargetPence, {
                  showPence: false,
                  privacyMode: settings.privacyMode
                })}
              </strong>
            </p>
          </div>
        </div>

        {/* 4 Projection Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          <div className="p-5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
              Projected in {horizonYears} Years
            </p>
            <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatGBP(forecast.finalPence, {
                showPence: false,
                privacyMode: settings.privacyMode
              })}
            </p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1 tabular-nums">
              {formatGBP(forecast.totalGrowthPence, {
                showPence: false,
                signed: true,
                privacyMode: settings.privacyMode
              })}{' '}
              compound growth
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>FIRE Target Crossing</span>
            </p>
            <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {forecast.fireCrossedMonth
                ? forecast.yearsToFire === 0
                  ? 'Reached Now!'
                  : formatMonthLabel(forecast.fireCrossedMonth)
                : `>${horizonYears} Years`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {forecast.yearsToFire !== null && forecast.yearsToFire > 0
                ? `In ~${forecast.yearsToFire} years at current settings`
                : forecast.yearsToFire === 0
                  ? 'Current pot exceeds target'
                  : 'Increase horizon, return, or savings'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-sky-500" />
              <span>Coast FIRE ({horizonYears}Y)</span>
            </p>
            <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {forecast.isCoastFireReached ? (
                <span className="text-emerald-600 dark:text-emerald-400">Coast Reached</span>
              ) : (
                formatGBP(forecast.coastFireTodayPence, {
                  showPence: false,
                  privacyMode: settings.privacyMode
                })
              )}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {forecast.isCoastFireReached
                ? '£0/mo needed to reach target by horizon'
                : 'Pot needed today to coast with £0/mo'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
              Drawdown in {horizonYears}Y ({swrPercent.toFixed(1)}% SWR)
            </p>
            <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatGBP(forecast.sustainableAnnualIncomePence, {
                showPence: false,
                privacyMode: settings.privacyMode
              })}
              <span className="text-xs font-normal text-slate-400"> /yr</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {formatGBP(forecast.sustainableMonthlyIncomePence, {
                showPence: false,
                privacyMode: settings.privacyMode
              })}{' '}
              / month sustainable
            </p>
          </div>
        </div>

        {/* Trajectory Chart */}
        <div className="p-5 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Projected Pot (with contributions)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                <span>Starting Pot + Contributions</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                <span>Coast Path (£0/mo added)</span>
              </span>
            </div>
          </div>

          <div className="h-76">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={forecast.points}
                margin={{ top: 20, right: 16, left: 10, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="prinGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={settings.theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                />
                <XAxis
                  dataKey="yearLabel"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                  tickFormatter={(val: number) =>
                    settings.privacyMode
                      ? '£•••'
                      : formatGBP(Math.round(val * 100), { compact: true })
                  }
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null
                    const pt = payload[0].payload as (typeof forecast.points)[number]
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg text-xs space-y-1.5">
                        <p className="font-bold text-slate-900 dark:text-white">
                          Year {pt.yearOffset} ({pt.yearLabel})
                        </p>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Projected Total:</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatGBP(pt.projectedPence, {
                              showPence: false,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Principal + Saved:</span>
                          <span className="font-medium text-sky-500 tabular-nums">
                            {formatGBP(pt.principalAndContributionsPence, {
                              showPence: false,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-5">
                          <span className="text-slate-500">Compound Growth:</span>
                          <span className="font-medium text-emerald-500 tabular-nums">
                            {formatGBP(pt.compoundGrowthPence, {
                              showPence: false,
                              signed: true,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                        <div className="pt-1 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-5">
                          <span className="text-slate-500">Coast (£0/mo):</span>
                          <span className="font-medium text-purple-500 tabular-nums">
                            {formatGBP(pt.coastPence, {
                              showPence: false,
                              privacyMode: settings.privacyMode
                            })}
                          </span>
                        </div>
                      </div>
                    )
                  }}
                />
                {showFireLine && (
                  <ReferenceLine
                    y={fireTargetPounds}
                    stroke="#a855f7"
                    strokeDasharray="5 4"
                    label={{
                      value: `FIRE Target (${formatGBP(forecast.fireTargetPence, { compact: true })})`,
                      position: 'insideTopLeft',
                      fill: '#a855f7',
                      fontSize: 11,
                      dy: -16
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="projectedPounds"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#projGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="principalPounds"
                  stroke="#0ea5e9"
                  strokeWidth={1.75}
                  fill="url(#prinGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="coastPounds"
                  stroke="#a855f7"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Create / Edit Milestone Modal */}
      {modalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false)
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingMilestone ? 'Edit Milestone' : 'Create Milestone'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingMilestone && (
              <div className="mb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Quick Presets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      applyPreset('£100,000 Net Worth', 'net_worth', 100000, '#10b981')
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    £100k Net Worth
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPreset('£250,000 Net Worth', 'net_worth', 250000, '#10b981')
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    £250k Net Worth
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPreset('£100,000 Liquid / ISA Pot', 'liquid_net_worth', 100000, '#0ea5e9')
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    £100k Liquid
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyPreset(
                        'Mortgage / Debt-Free',
                        'debt_payoff',
                        0,
                        '#f43f5e',
                        liabilityAccounts[0]?.id ?? ''
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Debt Payoff
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveMilestone} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Milestone Title *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g., £100,000 Stocks & Shares ISA"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Metric to Track
                </label>
                <select
                  value={formType}
                  onChange={(e) => {
                    const next = e.target.value as MilestoneTargetType
                    setFormType(next)
                    if (next === 'debt_payoff') {
                      setFormTargetInput('0')
                      setFormTargetRef(liabilityAccounts[0]?.id ?? '')
                    } else if (next === 'account') {
                      setFormTargetRef(assetAccounts[0]?.id ?? '')
                    } else {
                      setFormTargetRef('')
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="net_worth">Total Net Worth</option>
                  <option value="liquid_net_worth">Liquid / Accessible Net Worth</option>
                  <option value="account">Single Asset Account Balance</option>
                  <option value="debt_payoff">Debt Payoff (Liability → £0)</option>
                </select>
              </div>

              {formType === 'account' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Asset Account
                  </label>
                  <select
                    value={formTargetRef}
                    onChange={(e) => setFormTargetRef(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {assetAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {formType === 'debt_payoff' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Liability to Pay Off
                  </label>
                  <select
                    value={formTargetRef}
                    onChange={(e) => setFormTargetRef(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">All Liabilities Combined (Total Debt → £0)</option>
                    {liabilityAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {formType === 'debt_payoff' ? 'Target Remaining Debt (£)' : 'Target Amount (£) *'}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                    £
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formTargetInput}
                    onChange={(e) => setFormTargetInput(e.target.value)}
                    className="w-full pl-7 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Accent Colour
                </label>
                <div className="flex flex-wrap gap-2">
                  {MILESTONE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormColor(c)}
                      className={`w-6 h-6 rounded-full transition ${
                        formColor === c
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110'
                          : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formType === 'account' && !formTargetRef}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition"
                >
                  {editingMilestone ? 'Save Changes' : 'Create Milestone'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
