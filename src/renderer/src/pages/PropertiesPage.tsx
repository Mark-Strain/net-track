import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Building2,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Edit3,
  Home,
  Percent,
  Plus,
  StickyNote,
  Trash2,
  X
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AccountOwner,
  AppSettings,
  CreatePropertyInput,
  MonthlySnapshot,
  MORTGAGE_DEAL_TYPES,
  MortgageDealType,
  Property,
  UpdatePropertyInput
} from '@shared/types'
import {
  formatGBP,
  formatMonthLabel,
  parseGBPToPence,
  penceToInputString
} from '@shared/currency'
import { ProviderGroup } from '@shared/providers'
import {
  buildMonthlySummaries,
  buildPropertyHistory,
  computeDealEndDate,
  computeDealLengthMonths,
  computeMortgageDealStatus,
  computePropertyPortfolioSummary,
  computeUkLtvBand,
  formatIsoDateUK,
  formatMonthsDuration
} from '@shared/calculations'
import { DeltaBadge } from '../components/DeltaBadge'
import { ProviderLogo } from '../components/ProviderLogo'
import { ProviderPicker } from '../components/ProviderPicker'

interface PropertiesPageProps {
  properties: Property[]
  accounts: Account[]
  snapshots: MonthlySnapshot[]
  balances: AccountBalance[]
  focusedPropertyId: string | null
  onClearFocusedProperty?: () => void
  settings: AppSettings
  onCreateProperty: (input: CreatePropertyInput) => Promise<void>
  onUpdateProperty: (input: UpdatePropertyInput) => Promise<void>
  onDeleteProperty: (id: string) => Promise<void>
  onReorderProperties: (orderedIds: string[]) => Promise<void>
  onGoToCheckIn: () => void
}

const PROPERTY_COLORS = [
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#f97316',
  '#ec4899',
  '#14b8a6',
  '#6366f1'
]

const DEAL_LENGTH_PRESETS = [
  { label: '2 yr', months: 24 },
  { label: '3 yr', months: 36 },
  { label: '5 yr', months: 60 },
  { label: '7 yr', months: 84 },
  { label: '10 yr', months: 120 }
]

const VALUATION_SOURCE_GROUPS: ProviderGroup[] = [
  'Property & Alternatives',
  'Banks & Building Societies'
]

const VALUATION_EXCLUDE_IDS = ['wise', 'paypal', 'coinbase', 'kraken', 'binance']

const VALUATION_QUICK_SOURCES = [
  'Zoopla',
  'Rightmove',
  'OnTheMarket',
  'HM Land Registry',
  'Estate Agent'
]

const MORTGAGE_LENDER_GROUPS: ProviderGroup[] = [
  'Banks & Building Societies',
  'Credit Cards & Loans'
]

export const PropertiesPage: React.FC<PropertiesPageProps> = ({
  properties,
  accounts,
  snapshots,
  balances,
  focusedPropertyId,
  onClearFocusedProperty,
  settings,
  onCreateProperty,
  onUpdateProperty,
  onDeleteProperty,
  onReorderProperties,
  onGoToCheckIn
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    focusedPropertyId ?? properties[0]?.id ?? null
  )
  const [showArchived, setShowArchived] = useState(false)
  const [chartMode, setChartMode] = useState<'split' | 'equity'>('split')
  const [modalOpen, setModalOpen] = useState(false)
  const modalRef = useRef<HTMLDivElement | null>(null)
  const [editingProperty, setEditingProperty] = useState<Property | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [savingForm, setSavingForm] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Modal Form State
  const [formName, setFormName] = useState('')
  const [formAddress, setFormAddress] = useState('')
  const [formValuationSource, setFormValuationSource] = useState('')
  const [useLenderValuation, setUseLenderValuation] = useState(false)
  const [formColor, setFormColor] = useState('#f59e0b')
  const [formOwner, setFormOwner] = useState<AccountOwner>('me')
  const [formOwnershipShare, setFormOwnershipShare] = useState<number>(50)
  const [formHasMortgage, setFormHasMortgage] = useState(true)
  const [formMortgageLender, setFormMortgageLender] = useState('')
  const [formDealType, setFormDealType] = useState<MortgageDealType>('fixed')
  const [formInterestRate, setFormInterestRate] = useState('')
  const [formDealYears, setFormDealYears] = useState('')
  const [formDealMonths, setFormDealMonths] = useState('')
  const [formDealStartDate, setFormDealStartDate] = useState('')
  const [formDealEndDate, setFormDealEndDate] = useState('')
  const [formMonthlyPayment, setFormMonthlyPayment] = useState('')
  const [formRemainingTermYears, setFormRemainingTermYears] = useState('')
  const [formRemainingTermMonths, setFormRemainingTermMonths] = useState('')

  useEffect(() => {
    if (focusedPropertyId && properties.some((p) => p.id === focusedPropertyId)) {
      setSelectedId(focusedPropertyId)
      onClearFocusedProperty?.()
    }
  }, [focusedPropertyId, properties, onClearFocusedProperty])

  useEffect(() => {
    if (!selectedId && properties.length > 0) {
      setSelectedId(properties[0].id)
    } else if (selectedId && !properties.some((p) => p.id === selectedId)) {
      setSelectedId(properties[0]?.id ?? null)
    }
  }, [properties, selectedId])

  useEffect(() => {
    if (!modalOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Don't close the modal if an open portaled dropdown (e.g., ProviderPicker) is handling Escape
      if (document.querySelector('.fixed.z-\\[60\\]')) return
      if (
        modalRef.current &&
        document.activeElement instanceof Node &&
        document.activeElement !== document.body &&
        !modalRef.current.contains(document.activeElement)
      ) {
        return
      }
      setModalOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [modalOpen])

  const summaries = useMemo(
    () => buildMonthlySummaries(accounts, snapshots, balances),
    [accounts, snapshots, balances]
  )

  const latestSummary = summaries.length > 0 ? summaries[summaries.length - 1] : null

  const portfolio = useMemo(
    () =>
      computePropertyPortfolioSummary(properties, latestSummary, {
        ownerFilter: 'household',
        includeArchived: false
      }),
    [properties, latestSummary]
  )

  const visibleProperties = useMemo(
    () => properties.filter((p) => (showArchived ? true : !p.isArchived)),
    [properties, showArchived]
  )

  const archivedCount = properties.filter((p) => p.isArchived).length

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedId) ?? visibleProperties[0] ?? properties[0] ?? null,
    [properties, visibleProperties, selectedId]
  )

  const selectedHistory = useMemo(
    () => (selectedProperty ? buildPropertyHistory(selectedProperty, balances) : []),
    [selectedProperty, balances]
  )

  const selectedDealStatus = useMemo(
    () => (selectedProperty ? computeMortgageDealStatus(selectedProperty) : null),
    [selectedProperty]
  )

  // Latest valuation + mortgage snapshot per property for left list cards (single O(B) pass)
  const latestByPropertyId = useMemo(() => {
    const balancesByAccount = new Map<string, Map<string, number>>()
    const latestMonthByAccount = new Map<string, string>()

    for (const b of balances) {
      let accMap = balancesByAccount.get(b.accountId)
      if (!accMap) {
        accMap = new Map()
        balancesByAccount.set(b.accountId, accMap)
      }
      accMap.set(b.month, b.amountPence)
      const prevMax = latestMonthByAccount.get(b.accountId)
      if (!prevMax || b.month > prevMax) {
        latestMonthByAccount.set(b.accountId, b.month)
      }
    }

    const map = new Map<
      string,
      {
        month: string | null
        valuePence: number
        mortgagePence: number
        equityPence: number
        ltvPercent: number | null
      }
    >()
    for (const prop of properties) {
      const valLatest = latestMonthByAccount.get(prop.assetAccountId) ?? null
      const mortLatest = prop.mortgageAccountId
        ? (latestMonthByAccount.get(prop.mortgageAccountId) ?? null)
        : null
      const latestMonth =
        valLatest && mortLatest
          ? valLatest >= mortLatest
            ? valLatest
            : mortLatest
          : (valLatest ?? mortLatest)

      const valuePence = valLatest
        ? (balancesByAccount.get(prop.assetAccountId)?.get(valLatest) ?? 0)
        : 0
      const mortgagePence =
        mortLatest && prop.mortgageAccountId
          ? (balancesByAccount.get(prop.mortgageAccountId)?.get(mortLatest) ?? 0)
          : 0
      const equityPence = valuePence - mortgagePence
      const ltvPercent = valuePence > 0 ? (mortgagePence / valuePence) * 100 : null

      map.set(prop.id, {
        month: latestMonth,
        valuePence,
        mortgagePence,
        equityPence,
        ltvPercent
      })
    }
    return map
  }, [properties, balances])

  const computeTotalFormMonths = (yearsStr: string, monthsStr: string): number | null => {
    const y = yearsStr.trim() === '' ? 0 : Number(yearsStr)
    const m = monthsStr.trim() === '' ? 0 : Number(monthsStr)
    if (!Number.isFinite(y) || !Number.isFinite(m)) return null
    const total = Math.round(y * 12 + m)
    return total > 0 ? total : null
  }

  const openCreateModal = () => {
    setFormError(null)
    setEditingProperty(null)
    setFormName('')
    setFormAddress('')
    setFormValuationSource('')
    setUseLenderValuation(false)
    setFormColor('#f59e0b')
    setFormOwner('me')
    setFormOwnershipShare(50)
    setFormHasMortgage(true)
    setFormMortgageLender('')
    setFormDealType('fixed')
    setFormInterestRate('')
    setFormDealYears('')
    setFormDealMonths('')
    setFormDealStartDate('')
    setFormDealEndDate('')
    setFormMonthlyPayment('')
    setFormRemainingTermYears('')
    setFormRemainingTermMonths('')
    setModalOpen(true)
  }

  const openEditModal = (prop: Property) => {
    setFormError(null)
    setEditingProperty(prop)
    setFormName(prop.name)
    setFormAddress(prop.address)
    setFormValuationSource(prop.valuationSource)
    setUseLenderValuation(
      Boolean(
        prop.hasMortgage &&
          prop.mortgageLender.trim() &&
          prop.valuationSource.trim().toLowerCase() === prop.mortgageLender.trim().toLowerCase()
      )
    )
    setFormColor(prop.color)
    setFormOwner(prop.owner ?? 'me')
    setFormOwnershipShare(prop.owner === 'joint' ? prop.ownershipShare : 50)
    setFormHasMortgage(prop.hasMortgage)
    setFormMortgageLender(prop.mortgageLender)
    setFormDealType(prop.mortgageDealType || 'fixed')
    setFormInterestRate(prop.interestRatePercent !== null ? String(prop.interestRatePercent) : '')
    if (prop.dealLengthMonths && prop.dealLengthMonths > 0) {
      const yrs = Math.floor(prop.dealLengthMonths / 12)
      const mos = prop.dealLengthMonths % 12
      setFormDealYears(yrs > 0 ? String(yrs) : '')
      setFormDealMonths(mos > 0 ? String(mos) : '')
    } else {
      setFormDealYears('')
      setFormDealMonths('')
    }
    setFormDealStartDate(prop.dealStartDate)
    setFormDealEndDate(prop.dealEndDate)
    setFormMonthlyPayment(
      prop.monthlyPaymentPence !== null ? penceToInputString(prop.monthlyPaymentPence) : ''
    )
    if (prop.remainingTermMonths && prop.remainingTermMonths > 0) {
      const yrs = Math.floor(prop.remainingTermMonths / 12)
      const mos = prop.remainingTermMonths % 12
      setFormRemainingTermYears(yrs > 0 ? String(yrs) : '')
      setFormRemainingTermMonths(mos > 0 ? String(mos) : '')
    } else {
      setFormRemainingTermYears('')
      setFormRemainingTermMonths('')
    }
    setModalOpen(true)
  }

  const syncEndDateFromStartAndLength = (startDate: string, yearsStr: string, monthsStr: string) => {
    const totalMonths = computeTotalFormMonths(yearsStr, monthsStr)
    if (startDate && totalMonths) {
      const computedEnd = computeDealEndDate(startDate, totalMonths)
      if (computedEnd) {
        setFormDealEndDate(computedEnd)
      }
    }
  }

  const applyDealLengthPreset = (months: number) => {
    const yrs = Math.floor(months / 12)
    const rem = months % 12
    const nextYears = yrs > 0 ? String(yrs) : ''
    const nextMonths = rem > 0 ? String(rem) : ''
    setFormDealYears(nextYears)
    setFormDealMonths(nextMonths)
    if (formDealStartDate) {
      const computedEnd = computeDealEndDate(formDealStartDate, months)
      if (computedEnd) setFormDealEndDate(computedEnd)
    }
  }

  const handleDealStartChange = (nextStart: string) => {
    setFormDealStartDate(nextStart)
    const totalMonths = computeTotalFormMonths(formDealYears, formDealMonths)
    if (nextStart && totalMonths) {
      const computedEnd = computeDealEndDate(nextStart, totalMonths)
      if (computedEnd) setFormDealEndDate(computedEnd)
    } else if (nextStart && formDealEndDate) {
      const computedLen = computeDealLengthMonths(nextStart, formDealEndDate)
      if (computedLen) {
        const yrs = Math.floor(computedLen / 12)
        const rem = computedLen % 12
        setFormDealYears(yrs > 0 ? String(yrs) : '')
        setFormDealMonths(rem > 0 ? String(rem) : '')
      }
    }
  }

  const handleDealEndChange = (nextEnd: string) => {
    setFormDealEndDate(nextEnd)
    if (formDealStartDate && nextEnd) {
      const computedLen = computeDealLengthMonths(formDealStartDate, nextEnd)
      if (computedLen) {
        const yrs = Math.floor(computedLen / 12)
        const rem = computedLen % 12
        setFormDealYears(yrs > 0 ? String(yrs) : '')
        setFormDealMonths(rem > 0 ? String(rem) : '')
      }
    }
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formName.trim()) return
    setFormError(null)

    const monthlyPaymentPence =
      formMonthlyPayment.trim() !== '' ? parseGBPToPence(formMonthlyPayment) : null
    if (formHasMortgage && formMonthlyPayment.trim() !== '' && monthlyPaymentPence === null) {
      setFormError('Please enter a valid monthly payment £ amount.')
      return
    }

    setSavingForm(true)
    try {
      const ownershipShare = formOwner === 'joint' ? formOwnershipShare : 100
      const parsedRate =
        formInterestRate.trim() !== '' && Number.isFinite(Number(formInterestRate))
          ? Number(formInterestRate)
          : null
      const dealLengthMonths = computeTotalFormMonths(formDealYears, formDealMonths)
      const remainingTermMonths = computeTotalFormMonths(
        formRemainingTermYears,
        formRemainingTermMonths
      )

      const effectiveValuationSource =
        useLenderValuation && formHasMortgage && formMortgageLender.trim()
          ? formMortgageLender.trim()
          : formValuationSource.trim()

      const payload = {
        name: formName.trim(),
        address: formAddress.trim(),
        valuationSource: effectiveValuationSource,
        color: formColor,
        owner: formOwner,
        ownershipShare,
        hasMortgage: formHasMortgage,
        mortgageLender: formHasMortgage ? formMortgageLender.trim() : '',
        mortgageDealType: formHasMortgage ? formDealType : ('' as MortgageDealType),
        interestRatePercent: formHasMortgage ? parsedRate : null,
        dealLengthMonths: formHasMortgage ? dealLengthMonths : null,
        dealStartDate: formHasMortgage ? formDealStartDate : '',
        dealEndDate: formHasMortgage ? formDealEndDate : '',
        monthlyPaymentPence: formHasMortgage ? monthlyPaymentPence : null,
        remainingTermMonths: formHasMortgage ? remainingTermMonths : null
      }

      if (editingProperty) {
        await onUpdateProperty({ id: editingProperty.id, ...payload })
      } else {
        await onCreateProperty(payload)
      }
      setModalOpen(false)
    } finally {
      setSavingForm(false)
    }
  }

  const moveProperty = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= visibleProperties.length) return
    const propA = visibleProperties[idx]
    const propB = visibleProperties[targetIdx]
    const fullIdxA = properties.findIndex((p) => p.id === propA.id)
    const fullIdxB = properties.findIndex((p) => p.id === propB.id)
    if (fullIdxA === -1 || fullIdxB === -1) return
    const copy = [...properties]
    const temp = copy[fullIdxA]
    copy[fullIdxA] = copy[fullIdxB]
    copy[fullIdxB] = temp
    await onReorderProperties(copy.map((p) => p.id))
  }

  const showMortgageHistoryCols =
    Boolean(selectedProperty?.hasMortgage) ||
    selectedHistory.some((pt) => pt.mortgageBalancePence > 0)

  const selectedLatest =
    selectedHistory.length > 0 ? selectedHistory[selectedHistory.length - 1] : null
  const selectedLtvBand = selectedLatest
    ? computeUkLtvBand(selectedLatest.propertyValuePence, selectedLatest.mortgageBalancePence)
    : null
  const selectedEquityShare =
    selectedLatest && selectedLatest.propertyValuePence > 0
      ? Math.max(0, (selectedLatest.equityPence / selectedLatest.propertyValuePence) * 100)
      : 0
  const selectedAnnualInterestPence =
    selectedProperty &&
    selectedProperty.hasMortgage &&
    selectedLatest &&
    selectedLatest.mortgageBalancePence > 0 &&
    selectedProperty.interestRatePercent !== null
      ? Math.round(
          selectedLatest.mortgageBalancePence * (selectedProperty.interestRatePercent / 100)
        )
      : null

  const renderDealBadge = (prop: Property) => {
    if (!prop.hasMortgage) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
          Owned Outright
        </span>
      )
    }
    const status = computeMortgageDealStatus(prop)
    const parts: string[] = []
    if (prop.interestRatePercent !== null) {
      parts.push(`${prop.interestRatePercent.toFixed(2)}%`)
    }
    if (status.dealTypeLabel) {
      parts.push(status.dealTypeLabel)
    }
    if (status.hasDealDates && status.countdownLabel) {
      parts.push(status.countdownLabel)
    }
    if (parts.length === 0) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
          Add mortgage deal details
        </span>
      )
    }

    const tone =
      status.status === 'expired'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
        : status.status === 'expiring_soon' || status.status === 'remortgage_window'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'

    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${tone}`}>
        {parts.join(' · ')}
      </span>
    )
  }

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Properties &amp; Mortgages
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track one or more properties with paired valuations, mortgage balances, equity, LTV
            bands, interest rates, and remortgage deal dates.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {showArchived ? 'Hide Archived' : `Show Archived (${archivedCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Property</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {properties.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center max-w-xl mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
            <Home className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            No Properties Tracked Yet
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
            Add your home or buy-to-let properties to keep each property&apos;s estimated valuation
            and mortgage paired together — including interest rate, deal length, start &amp; end
            dates, LTV tier, and monthly equity growth.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Your First Property</span>
          </button>
        </div>
      ) : (
        <>
          {/* Remortgage Window / Expired Deal Alert Banner */}
          {portfolio && portfolio.remortgageAlerts.length > 0 && (
            <div className="space-y-2">
              {portfolio.remortgageAlerts.map((alert) => {
                const isExpired = alert.dealStatus.status === 'expired'
                return (
                  <div
                    key={alert.property.id}
                    onClick={() => setSelectedId(alert.property.id)}
                    className={`rounded-2xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition ${
                      isExpired
                        ? 'border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15'
                        : 'border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isExpired
                            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                            : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {alert.property.name}:{' '}
                          {isExpired
                            ? `Mortgage deal expired (${formatIsoDateUK(alert.property.dealEndDate)})`
                            : `Remortgage window open — deal ends ${formatIsoDateUK(alert.property.dealEndDate)}`}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {alert.property.mortgageLender ? `${alert.property.mortgageLender} · ` : ''}
                          {alert.property.interestRatePercent !== null
                            ? `${alert.property.interestRatePercent.toFixed(2)}% `
                            : ''}
                          {alert.dealStatus.dealTypeLabel}
                          {alert.dealStatus.countdownLabel ? ` · ${alert.dealStatus.countdownLabel}` : ''}
                          {!isExpired && ' · UK lenders typically let you lock in a new rate up to 6 months ahead'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedId(alert.property.id)
                        openEditModal(alert.property)
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition shrink-0"
                    >
                      Update Deal
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {/* Portfolio Summary Strip */}
          {portfolio && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Total Property Equity
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {formatGBP(portfolio.totalEquityPence, {
                    showPence: settings.showPence,
                    privacyMode: settings.privacyMode
                  })}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <DeltaBadge
                    deltaPence={portfolio.totalEquityDeltaPence}
                    percentChange={null}
                    showPence={settings.showPence}
                    privacyMode={settings.privacyMode}
                  />
                  {!settings.privacyMode && portfolio.totalPropertyValuePence > 0 && (
                    <span className="text-[11px] text-slate-400">
                      {portfolio.equitySharePercent.toFixed(1)}% owned
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Total Property Value
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {formatGBP(portfolio.totalPropertyValuePence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </p>
                <p className="text-[11px] text-slate-400 mt-2">
                  Across {portfolio.items.length}{' '}
                  {portfolio.items.length === 1 ? 'active property' : 'active properties'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Total Mortgage Debt
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {formatGBP(portfolio.totalMortgageBalancePence, {
                    showPence: false,
                    privacyMode: settings.privacyMode
                  })}
                </p>
                <p className="text-[11px] text-slate-400 mt-2">
                  {settings.privacyMode
                    ? 'LTV hidden'
                    : portfolio.weightedLtvPercent !== null
                      ? `Portfolio LTV: ${portfolio.weightedLtvPercent.toFixed(1)}%`
                      : 'No valuation logged yet'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  Mortgage Rate &amp; Payments
                </p>
                <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {portfolio.weightedInterestRatePercent !== null
                    ? `${portfolio.weightedInterestRatePercent.toFixed(2)}%`
                    : '—'}
                </p>
                <p className="text-[11px] text-slate-400 mt-2">
                  {portfolio.totalMonthlyPaymentPence > 0
                    ? `${formatGBP(portfolio.totalMonthlyPaymentPence, {
                        showPence: false,
                        privacyMode: settings.privacyMode
                      })} / month total`
                    : 'Weighted avg rate across mortgages'}
                </p>
              </div>
            </div>
          )}

          {/* Master-Detail Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left List of Properties */}
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Your Properties ({visibleProperties.length})
                </span>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  + Add Property
                </button>
              </div>

              {visibleProperties.map((prop, idx) => {
                const snap = latestByPropertyId.get(prop.id)
                const isSelected = selectedProperty?.id === prop.id
                return (
                  <div
                    key={prop.id}
                    onClick={() => setSelectedId(prop.id)}
                    className={`group rounded-2xl p-4 border cursor-pointer transition space-y-2.5 ${
                      isSelected
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    } ${prop.isArchived ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {prop.mortgageLender ? (
                          <div className="relative shrink-0">
                            <ProviderLogo
                              provider={prop.mortgageLender}
                              size="md"
                              fallbackColor={prop.color}
                            />
                            <span
                              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900"
                              style={{ backgroundColor: prop.color }}
                            />
                          </div>
                        ) : (
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: prop.color }}
                          >
                            <Home className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {prop.name}
                            </p>
                            {prop.owner !== 'me' && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                                {prop.owner === 'joint'
                                  ? `Joint ${prop.ownershipShare}%`
                                  : 'Partner'}
                              </span>
                            )}
                            {prop.isArchived && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500">
                                Archived
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {prop.address || prop.valuationSource || 'Residential Property'}
                            {prop.hasMortgage && prop.mortgageLender
                              ? ` · ${prop.mortgageLender}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {snap?.month
                              ? formatGBP(snap.equityPence, {
                                  showPence: false,
                                  privacyMode: settings.privacyMode
                                })
                              : '—'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {snap?.month ? 'Net Equity' : 'No balances'}
                          </p>
                        </div>

                        <div
                          className="hidden group-hover:flex flex-col gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveProperty(idx, -1)}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === visibleProperties.length - 1}
                            onClick={() => moveProperty(idx, 1)}
                            className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Value / Mortgage / LTV mini-strip + deal badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                      <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          Val:{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {snap?.month
                              ? formatGBP(snap.valuePence, {
                                  showPence: false,
                                  privacyMode: settings.privacyMode
                                })
                              : '—'}
                          </strong>
                        </span>
                        {prop.hasMortgage && (
                          <span>
                            Debt:{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {snap?.month
                                ? formatGBP(snap.mortgagePence, {
                                    showPence: false,
                                    privacyMode: settings.privacyMode
                                  })
                                : '—'}
                            </strong>
                          </span>
                        )}
                        {snap?.ltvPercent !== null &&
                          snap?.ltvPercent !== undefined &&
                          prop.hasMortgage &&
                          !settings.privacyMode && (
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              {snap.ltvPercent.toFixed(1)}% LTV
                            </span>
                          )}
                      </div>
                      {renderDealBadge(prop)}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Right Detail Panel */}
            <div className="lg:col-span-7 space-y-5">
              {selectedProperty && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  {/* Detail Header */}
                  <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white shadow-xs"
                        style={{ backgroundColor: selectedProperty.color }}
                      >
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                            {selectedProperty.name}
                          </h3>
                          {selectedProperty.owner !== 'me' && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {selectedProperty.owner === 'joint'
                                ? `Joint (${selectedProperty.ownershipShare}% / ${100 - selectedProperty.ownershipShare}%)`
                                : 'Partner'}
                            </span>
                          )}
                          {!selectedProperty.hasMortgage && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                              Mortgage-Free
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {[selectedProperty.address, selectedProperty.valuationSource]
                            .filter(Boolean)
                            .join(' · ') || 'Property asset & mortgage pair'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={onGoToCheckIn}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-xs font-semibold transition"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>Log Balances</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(selectedProperty)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProperty({
                            id: selectedProperty.id,
                            isArchived: !selectedProperty.isArchived
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                        title="Archive hides sold properties from future check-ins while preserving past history"
                      >
                        {selectedProperty.isArchived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </>
                        )}
                      </button>

                      {confirmDeleteId !== selectedProperty.id ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedProperty.id)}
                          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-rose-500/40 hover:text-rose-500 text-slate-400 transition"
                          title="Delete property, mortgage, and all historical entries"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteProperty(selectedProperty.id)
                              setConfirmDeleteId(null)
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                          >
                            Delete All History
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-500"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4-Metric Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
                    <div className="p-4">
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                        Net Equity
                      </p>
                      <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                        {selectedLatest
                          ? formatGBP(selectedLatest.equityPence, {
                              showPence: settings.showPence,
                              privacyMode: settings.privacyMode
                            })
                          : '—'}
                      </p>
                      {selectedLatest?.equityDeltaPence !== null &&
                        selectedLatest?.equityDeltaPence !== undefined && (
                          <div className="mt-1">
                            <DeltaBadge
                              deltaPence={selectedLatest.equityDeltaPence}
                              percentChange={null}
                              showPence={settings.showPence}
                              privacyMode={settings.privacyMode}
                            />
                          </div>
                        )}
                    </div>

                    <div className="p-4">
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                        Est. Value
                      </p>
                      <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                        {selectedLatest
                          ? formatGBP(selectedLatest.propertyValuePence, {
                              showPence: false,
                              privacyMode: settings.privacyMode
                            })
                          : '—'}
                      </p>
                      {selectedLatest?.valueDeltaPence !== null &&
                        selectedLatest?.valueDeltaPence !== undefined && (
                          <div className="mt-1">
                            <DeltaBadge
                              deltaPence={selectedLatest.valueDeltaPence}
                              percentChange={null}
                              showPence={false}
                              privacyMode={settings.privacyMode}
                            />
                          </div>
                        )}
                      {selectedProperty.valuationSource && (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 max-w-full">
                          <ProviderLogo
                            provider={selectedProperty.valuationSource}
                            size="sm"
                            fallbackColor={selectedProperty.color}
                          />
                          <span className="truncate font-medium">
                            {selectedProperty.valuationSource}
                            {selectedProperty.hasMortgage &&
                            selectedProperty.mortgageLender &&
                            selectedProperty.valuationSource.trim().toLowerCase() ===
                              selectedProperty.mortgageLender.trim().toLowerCase()
                              ? ' (Lender)'
                              : ''}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="p-4">
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                        Mortgage Debt
                      </p>
                      <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                        {!selectedProperty.hasMortgage
                          ? '£0'
                          : selectedLatest
                            ? formatGBP(selectedLatest.mortgageBalancePence, {
                                showPence: false,
                                privacyMode: settings.privacyMode
                              })
                            : '—'}
                      </p>
                      {selectedProperty.hasMortgage &&
                        selectedLatest?.mortgageDeltaPence !== null &&
                        selectedLatest?.mortgageDeltaPence !== undefined && (
                          <div className="mt-1">
                            <DeltaBadge
                              deltaPence={selectedLatest.mortgageDeltaPence}
                              impactPence={-selectedLatest.mortgageDeltaPence}
                              percentChange={null}
                              showPence={false}
                              privacyMode={settings.privacyMode}
                            />
                          </div>
                        )}
                    </div>

                    <div className="p-4">
                      <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                        Loan-to-Value
                      </p>
                      <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                        {settings.privacyMode
                          ? '••.%'
                          : selectedLtvBand?.ltvPercent !== null &&
                              selectedLtvBand?.ltvPercent !== undefined
                            ? `${selectedLtvBand.ltvPercent.toFixed(1)}%`
                            : '—'}
                      </p>
                      {selectedLtvBand && !settings.privacyMode && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-1 truncate">
                          {selectedLtvBand.currentBandLabel}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Equity vs Mortgage Bar */}
                  {selectedLatest && selectedLatest.propertyValuePence > 0 && (
                    <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="h-2.5 rounded-full bg-rose-500/25 overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, selectedEquityShare))}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {settings.privacyMode
                            ? 'Equity / LTV masked'
                            : `${selectedEquityShare.toFixed(1)}% Owned Equity`}
                        </span>
                        {selectedLtvBand?.nextBandTargetPercent !== null &&
                          selectedLtvBand?.penceToNextBand !== null &&
                          (selectedLtvBand?.penceToNextBand ?? 0) > 0 && (
                            <span>
                              <strong className="text-slate-700 dark:text-slate-200">
                                {formatGBP(selectedLtvBand!.penceToNextBand!, {
                                  showPence: false,
                                  privacyMode: settings.privacyMode
                                })}
                              </strong>{' '}
                              mortgage reduction to unlock ≤{selectedLtvBand!.nextBandTargetPercent}
                              % LTV
                            </span>
                          )}
                      </div>
                    </div>
                  )}

                  {/* Mortgage Deal & Terms Panel */}
                  {selectedProperty.hasMortgage && selectedDealStatus && (
                    <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Percent className="w-4 h-4 text-sky-500" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            Mortgage Deal &amp; Terms
                          </h4>
                          {selectedDealStatus.dealTypeLabel && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-500/12 text-sky-700 dark:text-sky-300">
                              {selectedDealStatus.dealTypeLabel}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditModal(selectedProperty)}
                          className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          Edit Deal Details
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Lender</p>
                          <div className="mt-1 flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                            {selectedProperty.mortgageLender ? (
                              <>
                                <ProviderLogo
                                  provider={selectedProperty.mortgageLender}
                                  size="sm"
                                  fallbackColor="#ef4444"
                                />
                                <span className="truncate">{selectedProperty.mortgageLender}</span>
                              </>
                            ) : (
                              <span className="text-slate-400 font-normal">Not set</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Current Interest Rate</p>
                          <p className="mt-1 text-base font-bold text-slate-900 dark:text-white tabular-nums">
                            {selectedProperty.interestRatePercent !== null
                              ? `${selectedProperty.interestRatePercent.toFixed(2)}%`
                              : '—'}
                          </p>
                          {selectedAnnualInterestPence !== null && (
                            <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                              ~
                              {formatGBP(selectedAnnualInterestPence, {
                                showPence: false,
                                privacyMode: settings.privacyMode
                              })}
                              /yr interest
                            </p>
                          )}
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Deal Length</p>
                          <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                            {formatMonthsDuration(selectedDealStatus.effectiveDealLengthMonths)}
                          </p>
                          {selectedDealStatus.effectiveDealLengthMonths && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {selectedDealStatus.effectiveDealLengthMonths} months
                            </p>
                          )}
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Deal Start Date</p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {selectedProperty.dealStartDate
                              ? formatIsoDateUK(selectedProperty.dealStartDate)
                              : '—'}
                          </p>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Deal End Date</p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                            {selectedProperty.dealEndDate
                              ? formatIsoDateUK(selectedProperty.dealEndDate)
                              : '—'}
                          </p>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 p-3">
                          <p className="text-[11px] text-slate-400">Payment &amp; Full Term</p>
                          <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {selectedProperty.monthlyPaymentPence !== null
                              ? `${formatGBP(selectedProperty.monthlyPaymentPence, {
                                  showPence: settings.showPence,
                                  privacyMode: settings.privacyMode
                                })}/mo`
                              : '—'}
                          </p>
                          {selectedProperty.remainingTermMonths !== null && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {formatMonthsDuration(selectedProperty.remainingTermMonths)} remaining
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Deal Timeline Progress Bar */}
                      {selectedDealStatus.hasDealDates && (
                        <div
                          className={`rounded-xl border p-3.5 space-y-2 ${
                            selectedDealStatus.status === 'expired'
                              ? 'bg-rose-500/8 border-rose-500/25'
                              : selectedDealStatus.status === 'expiring_soon' ||
                                  selectedDealStatus.status === 'remortgage_window'
                                ? 'bg-amber-500/8 border-amber-500/25'
                                : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                              {selectedDealStatus.status === 'expired' ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                              ) : selectedDealStatus.status === 'expiring_soon' ||
                                selectedDealStatus.status === 'remortgage_window' ? (
                                <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                              )}
                              <span>
                                {selectedDealStatus.status === 'expired'
                                  ? 'Deal Ended — Check if on Standard Variable Rate (SVR)'
                                  : selectedDealStatus.status === 'expiring_soon' ||
                                      selectedDealStatus.status === 'remortgage_window'
                                    ? 'UK 6-Month Remortgage Window Open'
                                    : 'Active Mortgage Deal Timeline'}
                              </span>
                            </span>
                            <span
                              className={`font-bold tabular-nums ${
                                selectedDealStatus.status === 'expired'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : selectedDealStatus.status === 'expiring_soon' ||
                                      selectedDealStatus.status === 'remortgage_window'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {selectedDealStatus.countdownLabel}
                            </span>
                          </div>

                          {selectedDealStatus.elapsedPercent !== null && (
                            <>
                              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    selectedDealStatus.status === 'expired'
                                      ? 'bg-rose-500'
                                      : selectedDealStatus.status === 'expiring_soon' ||
                                          selectedDealStatus.status === 'remortgage_window'
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                  }`}
                                  style={{
                                    width: `${Math.max(2, selectedDealStatus.elapsedPercent)}%`
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                                <span>Start: {formatIsoDateUK(selectedProperty.dealStartDate)}</span>
                                <span>{selectedDealStatus.elapsedPercent.toFixed(0)}% elapsed</span>
                                <span>End: {formatIsoDateUK(selectedProperty.dealEndDate)}</span>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Combined Value / Mortgage / Equity History Chart & Ledger */}
                  {selectedHistory.length > 0 ? (
                    <>
                      <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                              {chartMode === 'split'
                                ? 'Property Value vs Mortgage Debt'
                                : 'Net Equity Progression'}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              1st-of-the-month £ history
                            </p>
                          </div>
                          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-medium">
                            <button
                              type="button"
                              onClick={() => setChartMode('split')}
                              className={`px-2.5 py-1 rounded-md transition ${
                                chartMode === 'split'
                                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Value vs Debt
                            </button>
                            <button
                              type="button"
                              onClick={() => setChartMode('equity')}
                              className={`px-2.5 py-1 rounded-md transition ${
                                chartMode === 'equity'
                                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Net Equity
                            </button>
                          </div>
                        </div>

                        <div className="h-56">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                              data={selectedHistory.map((pt) => ({
                                ...pt,
                                label: formatMonthLabel(pt.month, 'short'),
                                valuePounds: pt.propertyValuePence / 100,
                                mortgagePounds: pt.mortgageBalancePence / 100,
                                equityPounds: pt.equityPence / 100
                              }))}
                              margin={{ top: 8, right: 12, left: 6, bottom: 0 }}
                            >
                              <defs>
                                <linearGradient id="propValGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                                </linearGradient>
                                <linearGradient id="propMortGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.22} />
                                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                                </linearGradient>
                                <linearGradient id="propEqGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid
                                strokeDasharray="3 3"
                                vertical={false}
                                stroke={settings.theme === 'dark' ? '#1e293b' : '#e2e8f0'}
                              />
                              <XAxis
                                dataKey="label"
                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                tick={{ fontSize: 11, fill: '#94a3b8' }}
                                axisLine={false}
                                tickLine={false}
                                width={64}
                                tickFormatter={(val: number) =>
                                  settings.privacyMode
                                    ? '£••'
                                    : formatGBP(Math.round(val * 100), { compact: true })
                                }
                              />
                              <Tooltip
                                content={({ active, payload }) => {
                                  if (!active || !payload || payload.length === 0) return null
                                  const pt = payload[0].payload as (typeof selectedHistory)[number]
                                  return (
                                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg text-xs space-y-1 max-w-xs">
                                      <p className="font-bold text-slate-900 dark:text-white">
                                        {formatMonthLabel(pt.month, 'firstOfMonth')}
                                      </p>
                                      <div className="flex justify-between gap-4">
                                        <span className="text-slate-500">Property Value:</span>
                                        <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                          {formatGBP(pt.propertyValuePence, {
                                            showPence: false,
                                            privacyMode: settings.privacyMode
                                          })}
                                        </span>
                                      </div>
                                      {selectedProperty.hasMortgage && (
                                        <div className="flex justify-between gap-4">
                                          <span className="text-slate-500">Mortgage:</span>
                                          <span className="font-semibold text-rose-500 tabular-nums">
                                            {formatGBP(pt.mortgageBalancePence, {
                                              showPence: false,
                                              privacyMode: settings.privacyMode
                                            })}
                                          </span>
                                        </div>
                                      )}
                                      <div className="pt-1 border-t border-slate-200 dark:border-slate-800 flex justify-between gap-4">
                                        <span className="text-slate-500">Net Equity:</span>
                                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                          {formatGBP(pt.equityPence, {
                                            showPence: false,
                                            privacyMode: settings.privacyMode
                                          })}
                                        </span>
                                      </div>
                                      {pt.ltvPercent !== null && !settings.privacyMode && (
                                        <div className="flex justify-between gap-4 text-[11px] text-slate-400">
                                          <span>LTV:</span>
                                          <span className="tabular-nums font-medium">
                                            {pt.ltvPercent.toFixed(1)}%
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  )
                                }}
                              />
                              {chartMode === 'split' && (
                                <Area
                                  type="monotone"
                                  dataKey="valuePounds"
                                  stroke="#f59e0b"
                                  strokeWidth={2.2}
                                  fill="url(#propValGrad)"
                                  dot={{ r: 2.5, fill: '#f59e0b' }}
                                />
                              )}
                              {chartMode === 'split' && selectedProperty.hasMortgage && (
                                <Area
                                  type="monotone"
                                  dataKey="mortgagePounds"
                                  stroke="#f43f5e"
                                  strokeWidth={2.2}
                                  fill="url(#propMortGrad)"
                                  dot={{ r: 2.5, fill: '#f43f5e' }}
                                />
                              )}
                              {chartMode === 'equity' && (
                                <Area
                                  type="monotone"
                                  dataKey="equityPounds"
                                  stroke="#10b981"
                                  strokeWidth={2.5}
                                  fill="url(#propEqGrad)"
                                  dot={{ r: 3, fill: '#10b981' }}
                                />
                              )}
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      {/* Combined Month-by-Month Ledger */}
                      <div className="max-h-80 overflow-y-auto">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                            <tr>
                              <th className="text-left px-5 py-2.5 whitespace-nowrap">1st of Month</th>
                              <th className="text-right px-3 py-2.5 whitespace-nowrap">Value</th>
                              {showMortgageHistoryCols && (
                                <th className="text-right px-3 py-2.5 whitespace-nowrap">Mortgage</th>
                              )}
                              <th className="text-right px-3 py-2.5 whitespace-nowrap">Equity</th>
                              {showMortgageHistoryCols && (
                                <th className="text-right px-3 py-2.5 whitespace-nowrap">LTV</th>
                              )}
                              <th className="text-right px-5 py-2.5 whitespace-nowrap">Equity MoM</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {[...selectedHistory].reverse().map((pt) => {
                              const combinedNote = [pt.propertyNote, pt.mortgageNote]
                                .filter(Boolean)
                                .join(' · ')
                              return (
                                <tr
                                  key={pt.month}
                                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                >
                                  <td className="px-5 py-2.5">
                                    <div className="font-medium text-slate-800 dark:text-slate-200">
                                      {formatMonthLabel(pt.month, 'firstOfMonth')}
                                    </div>
                                    {combinedNote && (
                                      <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300">
                                        <StickyNote className="w-3 h-3 shrink-0" />
                                        <span>{combinedNote}</span>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                                    {formatGBP(pt.propertyValuePence, {
                                      showPence: false,
                                      privacyMode: settings.privacyMode
                                    })}
                                  </td>
                                  {showMortgageHistoryCols && (
                                    <td className="px-3 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                      {formatGBP(pt.mortgageBalancePence, {
                                        showPence: false,
                                        privacyMode: settings.privacyMode
                                      })}
                                    </td>
                                  )}
                                  <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                                    {formatGBP(pt.equityPence, {
                                      showPence: false,
                                      privacyMode: settings.privacyMode
                                    })}
                                  </td>
                                  {showMortgageHistoryCols && (
                                    <td className="px-3 py-2.5 text-right tabular-nums text-xs text-slate-500 dark:text-slate-400">
                                      {settings.privacyMode
                                        ? '••%'
                                        : pt.ltvPercent !== null
                                          ? `${pt.ltvPercent.toFixed(1)}%`
                                          : '—'}
                                    </td>
                                  )}
                                  <td className="px-5 py-2.5 text-right">
                                    <DeltaBadge
                                      deltaPence={pt.equityDeltaPence}
                                      percentChange={null}
                                      showPence={false}
                                      privacyMode={settings.privacyMode}
                                    />
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No monthly property valuations or mortgage balances have been recorded yet.
                      </p>
                      <button
                        type="button"
                        onClick={onGoToCheckIn}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>Log Property Value &amp; Mortgage</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Property Modal */}
      {modalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false)
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            ref={modalRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {editingProperty ? 'Edit Property & Mortgage' : 'Add Property'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Property valuation and mortgage are automatically linked for Net Worth, Equity
                  &amp; LTV tracking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-5">
              {/* Section 1: Property Details */}
              <div className="space-y-3.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Property Details
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Property Name *
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      placeholder="e.g., Primary Residence, Leeds BTL"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Address / Location (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., 24 Oakwood Ave, Bristol"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Estimated Value Source
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Portal, mortgage bank, or custom
                    </span>
                  </div>

                  {/* Quick-select pills for common UK valuation sources + Mortgage Lender */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {formHasMortgage && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseLenderValuation(true)
                          if (formMortgageLender.trim()) {
                            setFormValuationSource(formMortgageLender.trim())
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                          useLenderValuation
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {formMortgageLender.trim()
                          ? `Mortgage Bank (${formMortgageLender.trim()})`
                          : 'Same as Mortgage Bank'}
                      </button>
                    )}
                    {VALUATION_QUICK_SOURCES.map((source) => {
                      const isActive =
                        !useLenderValuation &&
                        formValuationSource.trim().toLowerCase() === source.toLowerCase()
                      return (
                        <button
                          key={source}
                          type="button"
                          onClick={() => {
                            setUseLenderValuation(false)
                            setFormValuationSource(source)
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                            isActive
                              ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {source}
                        </button>
                      )
                    })}
                  </div>

                  <ProviderPicker
                    value={
                      useLenderValuation && formHasMortgage && formMortgageLender.trim()
                        ? formMortgageLender.trim()
                        : formValuationSource
                    }
                    onChange={(val) => {
                      setFormValuationSource(val)
                      setUseLenderValuation(
                        Boolean(
                          formHasMortgage &&
                            formMortgageLender.trim() &&
                            val.trim().toLowerCase() === formMortgageLender.trim().toLowerCase()
                        )
                      )
                    }}
                    groups={VALUATION_SOURCE_GROUPS}
                    excludeIds={VALUATION_EXCLUDE_IDS}
                    placeholder="Select Zoopla, Rightmove, your mortgage bank, or custom..."
                    searchPlaceholder="Search Zoopla, Rightmove, Halifax, Nationwide, or type custom..."
                    customOptionPrefix="Use custom source"
                  />
                  {useLenderValuation && formHasMortgage && !formMortgageLender.trim() && (
                    <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                      Select your Mortgage Lender below and the valuation source will match it
                      automatically.
                    </p>
                  )}
                </div>

                {/* Ownership */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Ownership (Applies to both Property &amp; Mortgage)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'me', label: 'Just Me (100%)' },
                        { id: 'joint', label: 'Joint' },
                        { id: 'partner', label: 'Partner' }
                      ] as Array<{ id: AccountOwner; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormOwner(opt.id)}
                        className={`py-2 rounded-xl text-xs font-semibold border transition ${
                          formOwner === opt.id
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {formOwner === 'joint' && (
                    <div className="mt-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">My Share:</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={formOwnershipShare}
                            onChange={(e) =>
                              setFormOwnershipShare(
                                Math.min(99, Math.max(1, Number(e.target.value) || 50))
                              )
                            }
                            className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold text-slate-900 dark:text-white tabular-nums"
                          />
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                            % Me / {100 - formOwnershipShare}% Partner
                          </span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={99}
                        step={1}
                        value={formOwnershipShare}
                        onChange={(e) => setFormOwnershipShare(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  )}
                </div>

                {/* Colour */}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Accent Colour
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {PROPERTY_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setFormColor(hex)}
                        className={`w-6 h-6 rounded-full transition ${
                          formColor === hex
                            ? 'ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-slate-900 scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Section 2: Mortgage & Deal Details */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Mortgage &amp; Deal Details
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Uncheck if you own this property outright without a mortgage.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={formHasMortgage}
                      onChange={(e) => {
                        setFormHasMortgage(e.target.checked)
                        if (!e.target.checked) {
                          setUseLenderValuation(false)
                        }
                      }}
                      className="w-4 h-4 rounded accent-emerald-600"
                    />
                    <span>Has Mortgage</span>
                  </label>
                </div>

                {formHasMortgage && (
                  <div className="space-y-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4">
                    {/* Lender */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Mortgage Lender
                      </label>
                      <ProviderPicker
                        value={formMortgageLender}
                        onChange={(lender) => {
                          setFormMortgageLender(lender)
                          if (useLenderValuation) {
                            setFormValuationSource(lender)
                          }
                        }}
                        groups={MORTGAGE_LENDER_GROUPS}
                        placeholder="e.g., Nationwide, Halifax, Barclays, NatWest..."
                        searchPlaceholder="Search UK mortgage lenders or type custom..."
                        customOptionPrefix="Use custom lender"
                      />
                    </div>

                    {/* Deal Type & Interest Rate */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Deal Type
                        </label>
                        <select
                          value={formDealType}
                          onChange={(e) => setFormDealType(e.target.value as MortgageDealType)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="">Select deal type...</option>
                          {MORTGAGE_DEAL_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Current Interest Rate (%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max="30"
                            placeholder="e.g., 4.39"
                            value={formInterestRate}
                            onChange={(e) => setFormInterestRate(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-8 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                            %
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Deal Length with Quick Presets */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Length of Deal
                        </label>
                        <div className="flex items-center gap-1">
                          {DEAL_LENGTH_PRESETS.map((preset) => {
                            const currentTotal = computeTotalFormMonths(
                              formDealYears,
                              formDealMonths
                            )
                            const isActive = currentTotal === preset.months
                            return (
                              <button
                                key={preset.months}
                                type="button"
                                onClick={() => applyDealLengthPreset(preset.months)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition ${
                                  isActive
                                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {preset.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="40"
                            placeholder="Years (e.g. 5)"
                            value={formDealYears}
                            onChange={(e) => {
                              setFormDealYears(e.target.value)
                              syncEndDateFromStartAndLength(
                                formDealStartDate,
                                e.target.value,
                                formDealMonths
                              )
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-12 py-2 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                            yrs
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="11"
                            placeholder="Extra months"
                            value={formDealMonths}
                            onChange={(e) => {
                              setFormDealMonths(e.target.value)
                              syncEndDateFromStartAndLength(
                                formDealStartDate,
                                formDealYears,
                                e.target.value
                              )
                            }}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-12 py-2 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                            mos
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Deal Start Date & End Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Deal Start Date
                        </label>
                        <input
                          type="date"
                          value={formDealStartDate}
                          onChange={(e) => handleDealStartChange(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:[color-scheme:dark] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Deal End Date
                        </label>
                        <input
                          type="date"
                          value={formDealEndDate}
                          onChange={(e) => handleDealEndChange(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:[color-scheme:dark] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Monthly Payment & Remaining Full Mortgage Term */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Monthly Payment (£)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                            £
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="e.g., 1250"
                            value={formMonthlyPayment}
                            onChange={(e) => setFormMonthlyPayment(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-7 pr-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Full Remaining Term
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="50"
                              placeholder="25"
                              value={formRemainingTermYears}
                              onChange={(e) => setFormRemainingTermYears(e.target.value)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                              yrs
                            </span>
                          </div>
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="11"
                              placeholder="0"
                              value={formRemainingTermMonths}
                              onChange={(e) => setFormRemainingTermMonths(e.target.value)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-sm tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                              mos
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {formError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{formError}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition"
                >
                  {savingForm
                    ? 'Saving...'
                    : editingProperty
                      ? 'Save Changes'
                      : 'Add Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
