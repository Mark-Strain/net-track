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
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  Home,
  MoreVertical,
  Plus,
  StickyNote,
  Trash2,
  X
} from 'lucide-react'
import {
  Account,
  AccountBalance,
  AccountOwner,
  AccountType,
  AppSettings,
  ASSET_CATEGORIES,
  CATEGORY_COLORS,
  CreateAccountInput,
  LIABILITY_CATEGORIES,
  Property,
  UpdateAccountInput
} from '@shared/types'
import { formatGBP, formatMonthLabel, formatPercent } from '@shared/currency'
import {
  buildAccountHistory,
  calculatePercentChange,
  formatInterestRate
} from '@shared/calculations'
import { DeltaBadge } from '../components/DeltaBadge'
import { ProviderLogo } from '../components/ProviderLogo'
import { ProviderPicker } from '../components/ProviderPicker'

interface AccountsPageProps {
  accounts: Account[]
  properties: Property[]
  balances: AccountBalance[]
  focusedAccountId: string | null
  onClearFocusedAccount?: () => void
  settings: AppSettings
  onCreateAccount: (input: CreateAccountInput) => Promise<void>
  onUpdateAccount: (input: UpdateAccountInput) => Promise<void>
  onDeleteAccount: (id: string) => Promise<void>
  onReorderAccounts: (orderedIds: string[]) => Promise<void>
  onGoToProperties: (propertyId?: string) => void
}

const PRESET_COLORS = [
  '#10b981',
  '#0ea5e9',
  '#38bdf8',
  '#2dd4bf',
  '#8b5cf6',
  '#a855f7',
  '#f59e0b',
  '#eab308',
  '#f97316',
  '#ef4444',
  '#f43f5e',
  '#ec4899'
]

export const AccountsPage: React.FC<AccountsPageProps> = ({
  accounts,
  properties,
  balances,
  focusedAccountId,
  onClearFocusedAccount,
  settings,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onReorderAccounts,
  onGoToProperties
}) => {
  const propertyLinkedAccountIds = useMemo(() => {
    const ids = new Set<string>()
    for (const p of properties) {
      ids.add(p.assetAccountId)
      if (p.mortgageAccountId) ids.add(p.mortgageAccountId)
    }
    return ids
  }, [properties])

  const regularAccounts = useMemo(
    () => accounts.filter((a) => !propertyLinkedAccountIds.has(a.id)),
    [accounts, propertyLinkedAccountIds]
  )

  const [selectedId, setSelectedId] = useState<string | null>(
    focusedAccountId ?? regularAccounts[0]?.id ?? null
  )
  const [showArchived, setShowArchived] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false)
  const actionsMenuRef = useRef<HTMLDivElement | null>(null)
  const modalRef = useRef<HTMLDivElement | null>(null)

  // Modal Form State
  const [formType, setFormType] = useState<AccountType>('asset')
  const [formName, setFormName] = useState('')
  const [formCategory, setFormCategory] = useState<string>(ASSET_CATEGORIES[0])
  const [formInstitution, setFormInstitution] = useState('')
  const [formColor, setFormColor] = useState('#10b981')
  const [formOwner, setFormOwner] = useState<AccountOwner>('me')
  const [formOwnershipShare, setFormOwnershipShare] = useState<number>(50)
  const [formInterestRate, setFormInterestRate] = useState<string>('')
  const [formExcludeFromDashboard, setFormExcludeFromDashboard] = useState<boolean>(false)

  useEffect(() => {
    if (focusedAccountId && regularAccounts.some((a) => a.id === focusedAccountId)) {
      setSelectedId(focusedAccountId)
      onClearFocusedAccount?.()
    }
  }, [focusedAccountId, regularAccounts, onClearFocusedAccount])

  useEffect(() => {
    if (!selectedId && regularAccounts.length > 0) {
      setSelectedId(regularAccounts[0].id)
    } else if (selectedId && !regularAccounts.some((a) => a.id === selectedId)) {
      setSelectedId(regularAccounts[0]?.id ?? null)
    }
  }, [regularAccounts, selectedId])

  useEffect(() => {
    setActionsMenuOpen(false)
    setConfirmDeleteId(null)
  }, [selectedId])

  useEffect(() => {
    if (!actionsMenuOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false)
        setConfirmDeleteId(null)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActionsMenuOpen(false)
        setConfirmDeleteId(null)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [actionsMenuOpen])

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

  const visibleAccounts = useMemo(
    () => regularAccounts.filter((a) => (showArchived ? true : !a.isArchived)),
    [regularAccounts, showArchived]
  )

  const assetList = visibleAccounts.filter((a) => a.type === 'asset')
  const liabilityList = visibleAccounts.filter((a) => a.type === 'liability')
  const archivedCount = regularAccounts.filter((a) => a.isArchived).length

  const selectedAccount = useMemo(
    () => regularAccounts.find((a) => a.id === selectedId) ?? regularAccounts[0] ?? null,
    [regularAccounts, selectedId]
  )

  const accountHistory = useMemo(
    () => (selectedAccount ? buildAccountHistory(selectedAccount, balances) : []),
    [selectedAccount, balances]
  )

  // Latest balance per account for quick list display
  const latestBalanceByAccount = useMemo(() => {
    const map = new Map<string, { month: string; amountPence: number }>()
    for (const b of balances) {
      const prev = map.get(b.accountId)
      if (!prev || b.month >= prev.month) {
        map.set(b.accountId, { month: b.month, amountPence: b.amountPence })
      }
    }
    return map
  }, [balances])

  const openCreateModal = (defaultType: AccountType = 'asset') => {
    setEditingAccount(null)
    setFormType(defaultType)
    const defaultCat = defaultType === 'asset' ? ASSET_CATEGORIES[0] : LIABILITY_CATEGORIES[0]
    setFormCategory(defaultCat)
    setFormName('')
    setFormInstitution('')
    setFormColor(CATEGORY_COLORS[defaultCat] ?? '#10b981')
    setFormOwner('me')
    setFormOwnershipShare(50)
    setFormInterestRate('')
    setFormExcludeFromDashboard(false)
    setModalOpen(true)
  }

  const openEditModal = (acc: Account) => {
    setEditingAccount(acc)
    setFormType(acc.type)
    setFormName(acc.name)
    setFormCategory(acc.category)
    setFormInstitution(acc.institution)
    setFormColor(acc.color)
    setFormOwner(acc.owner ?? 'me')
    setFormOwnershipShare(acc.owner === 'joint' ? acc.ownershipShare : 50)
    setFormInterestRate(
      acc.type === 'liability' && acc.interestRatePercent !== null
        ? String(acc.interestRatePercent)
        : ''
    )
    setFormExcludeFromDashboard(Boolean(acc.excludeFromDashboard))
    setModalOpen(true)
  }

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formName.trim()) return

    const ownershipShare = formOwner === 'joint' ? formOwnershipShare : 100
    const parsedRate =
      formType === 'liability' &&
      formInterestRate.trim() !== '' &&
      Number.isFinite(Number(formInterestRate))
        ? Number(formInterestRate)
        : null

    if (editingAccount) {
      await onUpdateAccount({
        id: editingAccount.id,
        name: formName,
        type: formType,
        category: formCategory,
        institution: formInstitution,
        color: formColor,
        owner: formOwner,
        ownershipShare,
        interestRatePercent: parsedRate,
        excludeFromDashboard: formExcludeFromDashboard
      })
    } else {
      await onCreateAccount({
        name: formName,
        type: formType,
        category: formCategory,
        institution: formInstitution,
        color: formColor,
        owner: formOwner,
        ownershipShare,
        interestRatePercent: parsedRate,
        excludeFromDashboard: formExcludeFromDashboard
      })
    }
    setModalOpen(false)
  }

  const moveAccount = async (group: Account[], idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= group.length) return
    const itemA = group[idx]
    const itemB = group[targetIdx]
    const sameTypeAll = accounts.filter((a) => a.type === itemA.type)
    const fullIdxA = sameTypeAll.findIndex((a) => a.id === itemA.id)
    const fullIdxB = sameTypeAll.findIndex((a) => a.id === itemB.id)
    if (fullIdxA === -1 || fullIdxB === -1) return
    const copy = [...sameTypeAll]
    const temp = copy[fullIdxA]
    copy[fullIdxA] = copy[fullIdxB]
    copy[fullIdxB] = temp
    await onReorderAccounts(copy.map((a) => a.id))
  }

  const latestPoint =
    accountHistory.length > 0 ? accountHistory[accountHistory.length - 1] : null
  const firstPoint = accountHistory.length > 0 ? accountHistory[0] : null
  const allTimeDelta =
    latestPoint && firstPoint && accountHistory.length > 1
      ? latestPoint.amountPence - firstPoint.amountPence
      : null
  const allTimeImpact =
    allTimeDelta !== null && selectedAccount
      ? selectedAccount.type === 'asset'
        ? allTimeDelta
        : -allTimeDelta
      : null
  const allTimePct =
    latestPoint && firstPoint && accountHistory.length > 1
      ? calculatePercentChange(latestPoint.amountPence, firstPoint.amountPence)
      : null

  const renderGroupList = (title: string, items: Account[], type: AccountType) => (
    <div>
      <div className="flex items-center justify-between px-2 mb-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {title} ({items.length})
        </span>
        <button
          type="button"
          onClick={() => openCreateModal(type)}
          className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
        >
          + Add {type === 'asset' ? 'Asset' : 'Liability'}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-400">
          No {type === 'asset' ? 'asset' : 'liability'} accounts yet.
        </div>
      ) : (
        <div className="space-y-1.5">
          {items.map((acc, idx) => {
            const latest = latestBalanceByAccount.get(acc.id)
            const isSelected = selectedAccount?.id === acc.id
            return (
              <div
                key={acc.id}
                onClick={() => setSelectedId(acc.id)}
                className={`group rounded-xl p-3 border cursor-pointer transition flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-emerald-500/10 border-emerald-500/35'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                } ${acc.isArchived ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {acc.institution ? (
                    <div className="relative shrink-0">
                      <ProviderLogo
                        provider={acc.institution}
                        size="md"
                        fallbackColor={acc.color}
                      />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900"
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
                        {acc.name}
                      </p>
                      {acc.type === 'liability' && acc.interestRatePercent !== null && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold tabular-nums">
                          {formatInterestRate(acc.interestRatePercent)}
                        </span>
                      )}
                      {acc.excludeFromDashboard && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold"
                          title="Excluded from Dashboard & app-wide calculations"
                        >
                          <EyeOff className="w-2.5 h-2.5" />
                          <span>Hidden</span>
                        </span>
                      )}
                      {acc.owner !== 'me' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                          {acc.owner === 'joint' ? `Joint ${acc.ownershipShare}%` : 'Partner'}
                        </span>
                      )}
                      {acc.isArchived && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500">
                          Archived
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {acc.category}
                      {acc.institution ? ` · ${acc.institution}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {latest
                        ? formatGBP(latest.amountPence, {
                            showPence: settings.showPence,
                            privacyMode: settings.privacyMode
                          })
                        : '—'}
                    </p>
                    {latest && (
                      <p className="text-[10px] text-slate-400">
                        {formatMonthLabel(latest.month, 'short')}
                      </p>
                    )}
                  </div>

                  <div
                    className="hidden group-hover:flex flex-col gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveAccount(items, idx, -1)}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400"
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveAccount(items, idx, 1)}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-25 text-slate-400"
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Accounts &amp; Individual History
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage your asset, liability, and joint household accounts, and inspect month-over-month
            £ changes per account.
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
            onClick={() => openCreateModal('asset')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>New Account</span>
          </button>
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-6">
          {renderGroupList('Assets', assetList, 'asset')}
          {renderGroupList('Liabilities', liabilityList, 'liability')}

          {/* Properties Link Card */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Home className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Properties &amp; Mortgages ({properties.filter((p) => !p.isArchived).length})
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Tracked together with LTV, rates &amp; deal dates
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToProperties()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-slate-800 transition shrink-0"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Detail: Single Account Trend + Month-over-Month Ledger */}
        <div className="lg:col-span-7">
          {!selectedAccount ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Create or select an account on the left to inspect its monthly £ history and
                gains/losses.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              {/* Detail Header */}
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {selectedAccount.institution ? (
                    <div className="relative shrink-0">
                      <ProviderLogo
                        provider={selectedAccount.institution}
                        size="lg"
                        fallbackColor={selectedAccount.color}
                      />
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white dark:ring-slate-900"
                        style={{ backgroundColor: selectedAccount.color }}
                      />
                    </div>
                  ) : (
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: selectedAccount.color }}
                    />
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedAccount.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase ${
                          selectedAccount.type === 'asset'
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {selectedAccount.type}
                      </span>
                      {selectedAccount.type === 'liability' &&
                        selectedAccount.interestRatePercent !== null && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 tabular-nums">
                            {formatInterestRate(selectedAccount.interestRatePercent)} APR
                          </span>
                        )}
                      {selectedAccount.excludeFromDashboard && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          title="Tracked month-on-month here, but excluded from Dashboard and all app-wide calculations"
                        >
                          <EyeOff className="w-3 h-3" />
                          <span>Excluded from Dashboard</span>
                        </span>
                      )}
                      {selectedAccount.owner !== 'me' && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {selectedAccount.owner === 'joint'
                            ? `Joint (${selectedAccount.ownershipShare}% / ${100 - selectedAccount.ownershipShare}%)`
                            : 'Partner Account'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {selectedAccount.category}
                      {selectedAccount.institution ? ` · ${selectedAccount.institution}` : ''}
                    </p>
                  </div>
                </div>

                <div ref={actionsMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen((open) => {
                        if (open) setConfirmDeleteId(null)
                        return !open
                      })
                    }}
                    aria-label="Account actions"
                    aria-haspopup="menu"
                    aria-expanded={actionsMenuOpen}
                    title="Account actions"
                    className={`p-2 rounded-lg border transition ${
                      actionsMenuOpen
                        ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {actionsMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-30"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setActionsMenuOpen(false)
                          setConfirmDeleteId(null)
                          await onUpdateAccount({
                            id: selectedAccount.id,
                            excludeFromDashboard: !selectedAccount.excludeFromDashboard
                          })
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium transition ${
                          selectedAccount.excludeFromDashboard
                            ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-500/10'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                        title={
                          selectedAccount.excludeFromDashboard
                            ? 'Excluded from Dashboard & app-wide calculations. Click to include again.'
                            : 'Shown on Dashboard & included in totals. Click to exclude and track in Accounts only.'
                        }
                      >
                        {selectedAccount.excludeFromDashboard ? (
                          <>
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>Show on Dashboard</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 shrink-0" />
                            <span>Hide from Dashboard</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false)
                          setConfirmDeleteId(null)
                          openEditModal(selectedAccount)
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setActionsMenuOpen(false)
                          setConfirmDeleteId(null)
                          await onUpdateAccount({
                            id: selectedAccount.id,
                            isArchived: !selectedAccount.isArchived
                          })
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Archiving hides closed/paid-off accounts from future monthly check-ins while keeping past history"
                      >
                        {selectedAccount.isArchived ? (
                          <>
                            <ArchiveRestore className="w-3.5 h-3.5 shrink-0" />
                            <span>Restore</span>
                          </>
                        ) : (
                          <>
                            <Archive className="w-3.5 h-3.5 shrink-0" />
                            <span>Archive</span>
                          </>
                        )}
                      </button>

                      <div className="my-1.5 border-t border-slate-200 dark:border-slate-800" />

                      {confirmDeleteId !== selectedAccount.id ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setConfirmDeleteId(selectedAccount.id)}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                          title="Permanently delete account and all its historical entries"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Delete</span>
                        </button>
                      ) : (
                        <div className="px-3 py-2 space-y-2">
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            Delete account and all history?
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteAccount(selectedAccount.id)
                                setConfirmDeleteId(null)
                                setActionsMenuOpen(false)
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition"
                            >
                              Delete All
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Single Account Summary Strip */}
              <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
                <div className="p-4">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    Latest Balance
                  </p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                    {latestPoint
                      ? formatGBP(latestPoint.amountPence, {
                          showPence: settings.showPence,
                          privacyMode: settings.privacyMode
                        })
                      : '—'}
                  </p>
                  {selectedAccount.type === 'liability' &&
                    selectedAccount.interestRatePercent !== null &&
                    latestPoint &&
                    latestPoint.amountPence > 0 && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-0.5 tabular-nums">
                        ~
                        {formatGBP(
                          Math.round(
                            latestPoint.amountPence * (selectedAccount.interestRatePercent / 100)
                          ),
                          { showPence: false, privacyMode: settings.privacyMode }
                        )}
                        /yr est. interest ({formatInterestRate(selectedAccount.interestRatePercent)})
                      </p>
                    )}
                </div>

                <div className="p-4">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    Latest MoM Change
                  </p>
                  <div className="mt-1.5">
                    <DeltaBadge
                      deltaPence={latestPoint?.balanceDeltaPence ?? null}
                      impactPence={latestPoint?.netWorthImpactPence ?? null}
                      percentChange={latestPoint?.percentChange ?? null}
                      showPence={settings.showPence}
                      privacyMode={settings.privacyMode}
                    />
                  </div>
                </div>

                <div className="p-4">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    All-Time Change
                  </p>
                  <div className="mt-1.5">
                    <DeltaBadge
                      deltaPence={allTimeDelta}
                      impactPence={allTimeImpact}
                      percentChange={allTimePct}
                      showPence={settings.showPence}
                      privacyMode={settings.privacyMode}
                    />
                  </div>
                </div>
              </div>

              {/* Single Account Chart */}
              {accountHistory.length > 0 ? (
                <>
                  <div className="p-5 h-60 border-b border-slate-200 dark:border-slate-800">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={accountHistory.map((pt) => ({
                          ...pt,
                          label: formatMonthLabel(pt.month, 'short'),
                          pounds: pt.amountPence / 100
                        }))}
                        margin={{ top: 8, right: 12, left: 6, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="singleAccGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="5%"
                              stopColor={selectedAccount.color}
                              stopOpacity={0.32}
                            />
                            <stop
                              offset="95%"
                              stopColor={selectedAccount.color}
                              stopOpacity={0.0}
                            />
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
                            const pt = payload[0].payload as (typeof accountHistory)[number]
                            return (
                              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 shadow-lg text-xs space-y-1 max-w-xs">
                                <p className="font-bold text-slate-900 dark:text-white">
                                  {formatMonthLabel(pt.month, 'firstOfMonth')}
                                </p>
                                <p className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                                  Balance:{' '}
                                  {formatGBP(pt.amountPence, {
                                    showPence: settings.showPence,
                                    privacyMode: settings.privacyMode
                                  })}
                                </p>
                                {pt.balanceDeltaPence !== null && (
                                  <p className="tabular-nums text-slate-500">
                                    MoM:{' '}
                                    {formatGBP(pt.balanceDeltaPence, {
                                      showPence: settings.showPence,
                                      signed: true,
                                      privacyMode: settings.privacyMode
                                    })}{' '}
                                    ({formatPercent(pt.percentChange)})
                                  </p>
                                )}
                                {pt.note && (
                                  <p className="pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px] text-amber-600 dark:text-amber-300 italic">
                                    &ldquo;{pt.note}&rdquo;
                                  </p>
                                )}
                              </div>
                            )
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="pounds"
                          stroke={selectedAccount.color}
                          strokeWidth={2.5}
                          fill="url(#singleAccGrad)"
                          dot={{ r: 3, fill: selectedAccount.color }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Month-by-Month Ledger Table */}
                  <div className="max-h-80 overflow-y-auto rounded-b-2xl">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                        <tr>
                          <th className="text-left px-5 py-2.5">1st of Month</th>
                          <th className="text-right px-4 py-2.5">Balance (£)</th>
                          <th className="text-right px-5 py-2.5">Month-over-Month Change</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {[...accountHistory].reverse().map((pt) => (
                          <tr
                            key={pt.month}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-5 py-2.5">
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {formatMonthLabel(pt.month, 'firstOfMonth')}
                              </div>
                              {pt.note && (
                                <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300">
                                  <StickyNote className="w-3 h-3 shrink-0" />
                                  <span>{pt.note}</span>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                              {formatGBP(pt.amountPence, {
                                showPence: settings.showPence,
                                privacyMode: settings.privacyMode
                              })}
                            </td>
                            <td className="px-5 py-2.5 text-right">
                              <DeltaBadge
                                deltaPence={pt.balanceDeltaPence}
                                impactPence={pt.netWorthImpactPence}
                                percentChange={pt.percentChange}
                                showPence={settings.showPence}
                                privacyMode={settings.privacyMode}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="p-8 text-center text-sm text-slate-500">
                  No monthly £ balances have been recorded for this account yet.
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Account Modal */}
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
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingAccount ? 'Edit Account' : 'Create Account'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              {/* Type Toggle */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Account Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['asset', 'liability'] as AccountType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setFormType(t)
                        const nextCat =
                          t === 'asset' ? ASSET_CATEGORIES[0] : LIABILITY_CATEGORIES[0]
                        setFormCategory(nextCat)
                        setFormColor(CATEGORY_COLORS[nextCat] ?? '#10b981')
                        if (t === 'asset') {
                          setFormInterestRate('')
                        }
                      }}
                      className={`py-2 rounded-xl text-sm font-semibold border capitalize transition ${
                        formType === t
                          ? t === 'asset'
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500'
                      }`}
                    >
                      {t === 'asset' ? 'Asset (+£)' : 'Liability (−£)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Account Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder={
                    formType === 'asset'
                      ? 'e.g., Vanguard Stocks & Shares ISA'
                      : 'e.g., Nationwide Residential Mortgage'
                  }
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => {
                    setFormCategory(e.target.value)
                    if (CATEGORY_COLORS[e.target.value]) {
                      setFormColor(CATEGORY_COLORS[e.target.value])
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {(formType === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {(formCategory === 'Property' || formCategory === 'Mortgage') && !editingAccount && (
                  <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span>
                      Tip: Track properties &amp; mortgages paired together with rates and deal dates
                      in the <strong>Properties</strong> tab.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false)
                        onGoToProperties()
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-semibold shrink-0 hover:bg-amber-400 transition"
                    >
                      Go to Properties
                    </button>
                  </div>
                )}
              </div>

              {/* Institution */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Provider / Bank (Optional)
                </label>
                <ProviderPicker value={formInstitution} onChange={setFormInstitution} />
              </div>

              {/* Optional Interest Rate for Liabilities */}
              {formType === 'liability' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Interest Rate / APR % (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="e.g., 6.9"
                      value={formInterestRate}
                      onChange={(e) => setFormInterestRate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-9 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 select-none">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Optional annual rate for loans, car finance, credit cards, etc.
                  </p>
                </div>
              )}

              {/* Household / Joint Account Ownership */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Household Ownership
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'me', label: 'Me (100%)' },
                      { id: 'joint', label: 'Joint Split' },
                      { id: 'partner', label: 'Partner' }
                    ] as Array<{ id: AccountOwner; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormOwner(opt.id)}
                      className={`py-1.5 rounded-xl text-xs font-semibold border transition ${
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
                  <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-2 border border-slate-200 dark:border-slate-800 text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      My Ownership Share:
                    </span>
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
                      <span className="text-slate-400">
                        % ({100 - formOwnershipShare}% Partner)
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Dashboard & Calculations Visibility Toggle */}
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition">
                <input
                  type="checkbox"
                  checked={formExcludeFromDashboard}
                  onChange={(e) => setFormExcludeFromDashboard(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Exclude from Dashboard &amp; calculations
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Keep tracking month-on-month history in Accounts, without reflecting this
                    account in Dashboard, Net Worth, Matrix, Goals, or UK Health totals.
                  </p>
                </div>
              </label>

              {/* Color Swatch */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Chart Accent Colour
                </label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((c) => (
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
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm transition"
                >
                  {editingAccount ? 'Save Changes' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
