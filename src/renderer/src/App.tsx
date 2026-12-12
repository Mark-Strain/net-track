import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppSettings,
  AppStatePayload,
  CreateAccountInput,
  CreateMilestoneInput,
  CreatePropertyInput,
  LockStatusPayload,
  OwnerFilter,
  SaveMonthlySnapshotInput,
  UpdateAccountInput,
  UpdateMilestoneInput,
  UpdatePropertyInput,
  UpsertSingleBalanceInput,
  UpsertTaxYearAllowanceInput,
  WealthLens
} from '@shared/types'
import { getCurrentFirstOfMonth } from '@shared/currency'
import {
  applyScopeFilters,
  buildMonthlySummaries,
  computeFscsExposure,
  computeMortgageDealStatus
} from '@shared/calculations'
import { NavTab, Sidebar } from './components/Sidebar'
import { LockScreen } from './components/LockScreen'
import { DashboardPage } from './pages/DashboardPage'

const CheckInPage = lazy(() =>
  import('./pages/CheckInPage').then((m) => ({ default: m.CheckInPage }))
)
const AccountsPage = lazy(() =>
  import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage }))
)
const PropertiesPage = lazy(() =>
  import('./pages/PropertiesPage').then((m) => ({ default: m.PropertiesPage }))
)
const UkHealthPage = lazy(() =>
  import('./pages/UkHealthPage').then((m) => ({ default: m.UkHealthPage }))
)
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })))
const MatrixPage = lazy(() => import('./pages/MatrixPage').then((m) => ({ default: m.MatrixPage })))
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)

export const App: React.FC = () => {
  const [state, setState] = useState<AppStatePayload | null>(null)
  const [lockMeta, setLockMeta] = useState<LockStatusPayload | null>(null)
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard')
  const [checkInMonth, setCheckInMonth] = useState<string>(() => getCurrentFirstOfMonth())
  const [focusedAccountId, setFocusedAccountId] = useState<string | null>(null)
  const [focusedPropertyId, setFocusedPropertyId] = useState<string | null>(null)
  const [wealthLens, setWealthLens] = useState<WealthLens>('total')
  const [ownerFilter, setOwnerFilter] = useState<OwnerFilter>('household')
  const [isLocked, setIsLocked] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const currentMonthKey = useMemo(() => getCurrentFirstOfMonth(), [])

  const refreshState = useCallback(async () => {
    try {
      const next = await window.api.getState()
      setState(next)
      setLockMeta({
        isLocked: false,
        hasPinLock: next.settings.hasPinLock,
        windowsHelloAvailable: next.windowsHelloAvailable,
        windowsHelloEnabled: next.settings.windowsHelloEnabled,
        biometricProvider: next.biometricProvider,
        theme: next.settings.theme
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const status = await window.api.getLockStatus()
        if (!active) return
        setLockMeta(status)
        setIsLocked(status.isLocked)
        if (!status.isLocked) {
          await refreshState()
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : String(err))
        }
      }
    })()
    return () => {
      active = false
    }
  }, [refreshState])

  // Apply dark/light class to document root
  const activeTheme = state?.settings.theme ?? lockMeta?.theme
  useEffect(() => {
    if (!activeTheme) return
    const root = document.documentElement
    if (activeTheme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }, [activeTheme])

  // Keep lock metadata synchronized with the latest loaded state
  useEffect(() => {
    if (!state) return
    setLockMeta({
      isLocked: false,
      hasPinLock: state.settings.hasPinLock,
      windowsHelloAvailable: state.windowsHelloAvailable,
      windowsHelloEnabled: state.settings.windowsHelloEnabled,
      biometricProvider: state.biometricProvider,
      theme: state.settings.theme
    })
  }, [
    state,
    state?.settings.hasPinLock,
    state?.settings.windowsHelloEnabled,
    state?.settings.theme,
    state?.windowsHelloAvailable,
    state?.biometricProvider
  ])

  const lockNow = useCallback(async () => {
    if (!(state?.settings.hasPinLock ?? lockMeta?.hasPinLock)) return
    if (state) {
      setLockMeta({
        isLocked: true,
        hasPinLock: state.settings.hasPinLock,
        windowsHelloAvailable: state.windowsHelloAvailable,
        windowsHelloEnabled: state.settings.windowsHelloEnabled,
        biometricProvider: state.biometricProvider,
        theme: state.settings.theme
      })
    }
    await window.api.lockApp()
    setIsLocked(true)
    setState(null)
  }, [state, lockMeta?.hasPinLock])

  const handleUpdateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const next = await window.api.updateSettings(partial)
    setState(next)
  }, [])

  const handleClearFocusedAccount = useCallback(() => {
    setFocusedAccountId(null)
  }, [])

  const handleClearFocusedProperty = useCallback(() => {
    setFocusedPropertyId(null)
  }, [])

  // Keyboard shortcuts: Ctrl+Shift+H / ⌘⇧H (Toggle Privacy Mode) & Ctrl+Shift+L / ⌘⇧L (Lock App)
  const hasState = state !== null
  const hasPinLock = state?.settings.hasPinLock ?? false
  const autoLockMinutes = state?.settings.autoLockMinutes ?? 0
  const privacyMode = state?.settings.privacyMode ?? false
  const privacyModeRef = useRef(privacyMode)
  privacyModeRef.current = privacyMode

  useEffect(() => {
    if (!hasState || isLocked) return
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod || !e.shiftKey) return
      const key = e.key.toLowerCase()
      if (key === 'h') {
        e.preventDefault()
        handleUpdateSettings({ privacyMode: !privacyModeRef.current })
      } else if (key === 'l' && hasPinLock) {
        e.preventDefault()
        lockNow()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hasState, hasPinLock, isLocked, handleUpdateSettings, lockNow])

  // Idle auto-lock timer when configured (throttles high-frequency mousemove events)
  useEffect(() => {
    if (!hasState || !hasPinLock || autoLockMinutes <= 0 || isLocked) {
      return
    }
    const timeoutMs = autoLockMinutes * 60 * 1000
    let timerId = window.setTimeout(() => {
      lockNow()
    }, timeoutMs)
    let lastResetAt = Date.now()

    const resetTimer = (e: Event) => {
      const now = Date.now()
      if (e.type === 'mousemove' && now - lastResetAt < 2000) {
        return
      }
      lastResetAt = now
      window.clearTimeout(timerId)
      timerId = window.setTimeout(() => {
        lockNow()
      }, timeoutMs)
    }

    window.addEventListener('mousemove', resetTimer)
    window.addEventListener('keydown', resetTimer)
    window.addEventListener('mousedown', resetTimer)

    return () => {
      window.clearTimeout(timerId)
      window.removeEventListener('mousemove', resetTimer)
      window.removeEventListener('keydown', resetTimer)
      window.removeEventListener('mousedown', resetTimer)
    }
  }, [hasState, hasPinLock, autoLockMinutes, isLocked, lockNow])

  const summaries = useMemo(() => {
    if (!state || activeTab !== 'checkin') return []
    const included = applyScopeFilters(state.accounts, state.balances)
    return buildMonthlySummaries(included.accounts, state.snapshots, included.balances)
  }, [state, activeTab])

  const ownerTotalSummaries = useMemo(() => {
    if (!state) return []
    const ownerScoped = applyScopeFilters(state.accounts, state.balances, {
      wealthLens: 'total',
      ownerFilter
    })
    return buildMonthlySummaries(
      ownerScoped.accounts,
      state.snapshots,
      ownerScoped.balances
    )
  }, [state, ownerFilter])

  const fscsStatus = useMemo(() => {
    if (ownerTotalSummaries.length === 0) return { exceededCount: 0, approachingCount: 0 }
    const latest = ownerTotalSummaries[ownerTotalSummaries.length - 1]
    const fscs = computeFscsExposure(latest, ownerFilter)
    return { exceededCount: fscs.exceededCount, approachingCount: fscs.approachingCount }
  }, [ownerTotalSummaries, ownerFilter])

  const isCurrentMonthLogged = useMemo(() => {
    if (!state) return false
    return state.balances.some((b) => b.month === currentMonthKey)
  }, [state, currentMonthKey])

  const handleCreateAccount = async (input: CreateAccountInput) => {
    const next = await window.api.createAccount(input)
    setState(next)
  }

  const handleUpdateAccount = async (input: UpdateAccountInput) => {
    const next = await window.api.updateAccount(input)
    setState(next)
  }

  const handleDeleteAccount = async (id: string) => {
    const next = await window.api.deleteAccount(id)
    setState(next)
  }

  const handleReorderAccounts = async (orderedIds: string[]) => {
    const next = await window.api.reorderAccounts(orderedIds)
    setState(next)
  }

  const handleCreateProperty = async (input: CreatePropertyInput) => {
    const next = await window.api.createProperty(input)
    setState(next)
  }

  const handleUpdateProperty = async (input: UpdatePropertyInput) => {
    const next = await window.api.updateProperty(input)
    setState(next)
  }

  const handleDeleteProperty = async (id: string) => {
    const next = await window.api.deleteProperty(id)
    setState(next)
  }

  const handleReorderProperties = async (orderedIds: string[]) => {
    const next = await window.api.reorderProperties(orderedIds)
    setState(next)
  }

  const handleSaveSnapshot = async (input: SaveMonthlySnapshotInput) => {
    const next = await window.api.saveMonthlySnapshot(input)
    setState(next)
  }

  const handleUpsertSingleBalance = async (input: UpsertSingleBalanceInput) => {
    const next = await window.api.upsertSingleBalance(input)
    setState(next)
  }

  const handleDeleteSnapshot = async (month: string) => {
    const next = await window.api.deleteMonthlySnapshot(month)
    setState(next)
  }

  const handleCreateMilestone = async (input: CreateMilestoneInput) => {
    const next = await window.api.createMilestone(input)
    setState(next)
  }

  const handleUpdateMilestone = async (input: UpdateMilestoneInput) => {
    const next = await window.api.updateMilestone(input)
    setState(next)
  }

  const handleDeleteMilestone = async (id: string) => {
    const next = await window.api.deleteMilestone(id)
    setState(next)
  }

  const handleUpsertTaxYearAllowance = async (input: UpsertTaxYearAllowanceInput) => {
    const next = await window.api.upsertTaxYearAllowance(input)
    setState(next)
  }

  const handleLoadDemoData = async () => {
    const next = await window.api.loadDemoData()
    setState(next)
    setActiveTab('dashboard')
  }

  const handleClearAllData = async () => {
    const next = await window.api.clearAllData()
    setState(next)
  }

  if (error) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-rose-400 p-8">
        <div className="max-w-lg rounded-2xl border border-rose-500/30 bg-slate-900 p-6">
          <h2 className="text-lg font-bold text-white">Failed to initialize NetTrack</h2>
          <p className="text-sm mt-2">{error}</p>
        </div>
      </div>
    )
  }

  if (isLocked && (state?.settings.hasPinLock || lockMeta?.hasPinLock)) {
    return (
      <LockScreen
        windowsHelloAvailable={
          state?.windowsHelloAvailable ?? lockMeta?.windowsHelloAvailable ?? false
        }
        windowsHelloEnabled={
          state?.settings.windowsHelloEnabled ?? lockMeta?.windowsHelloEnabled ?? false
        }
        biometricProvider={state?.biometricProvider ?? lockMeta?.biometricProvider ?? null}
        onUnlocked={() => {
          setIsLocked(false)
          refreshState()
        }}
      />
    )
  }

  if (!state) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Loading your NetTrack database...
      </div>
    )
  }

  const propertyLinkedAccountIds = new Set<string>()
  const propertyByAccountId = new Map<string, string>()
  for (const prop of state.properties) {
    propertyLinkedAccountIds.add(prop.assetAccountId)
    propertyByAccountId.set(prop.assetAccountId, prop.id)
    if (prop.mortgageAccountId) {
      propertyLinkedAccountIds.add(prop.mortgageAccountId)
      propertyByAccountId.set(prop.mortgageAccountId, prop.id)
    }
  }

  const activeAccountCount = state.accounts.filter(
    (a) => !a.isArchived && !propertyLinkedAccountIds.has(a.id)
  ).length
  const activePropertyCount = state.properties.filter((p) => !p.isArchived).length
  const remortgageAlertCount = state.properties.filter((p) => {
    if (p.isArchived || !p.hasMortgage) return false
    const st = computeMortgageDealStatus(p).status
    return st === 'expired' || st === 'expiring_soon' || st === 'remortgage_window'
  }).length

  const navigateToAccountOrProperty = (accountId?: string) => {
    if (accountId) {
      const linkedPropId = propertyByAccountId.get(accountId)
      if (linkedPropId) {
        setFocusedPropertyId(linkedPropId)
        setActiveTab('properties')
        return
      }
      setFocusedAccountId(accountId)
    }
    setActiveTab('accounts')
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'checkin') {
            setCheckInMonth(currentMonthKey)
          }
          setActiveTab(tab)
        }}
        currentMonthKey={currentMonthKey}
        isCurrentMonthLogged={isCurrentMonthLogged}
        accountCount={activeAccountCount}
        propertyCount={activePropertyCount}
        remortgageAlertCount={remortgageAlertCount}
        fscsExceededCount={fscsStatus.exceededCount}
        fscsApproachingCount={fscsStatus.approachingCount}
        milestoneCount={state.milestones.length}
        settings={state.settings}
        onUpdateSettings={handleUpdateSettings}
        onLockApp={lockNow}
      />

      <main className="flex-1 overflow-y-auto">
        {activeTab === 'dashboard' && (
          <DashboardPage
            accounts={state.accounts}
            properties={state.properties}
            snapshots={state.snapshots}
            balances={state.balances}
            ownerTotalSummaries={ownerTotalSummaries}
            milestones={state.milestones}
            taxYearAllowances={state.taxYearAllowances}
            wealthLens={wealthLens}
            onChangeWealthLens={setWealthLens}
            ownerFilter={ownerFilter}
            onChangeOwnerFilter={setOwnerFilter}
            currentMonthKey={currentMonthKey}
            isCurrentMonthLogged={isCurrentMonthLogged}
            settings={state.settings}
            onGoToCheckIn={(monthKey) => {
              setCheckInMonth(monthKey ?? currentMonthKey)
              setActiveTab('checkin')
            }}
            onGoToAccounts={navigateToAccountOrProperty}
            onGoToProperties={(propertyId) => {
              if (propertyId) setFocusedPropertyId(propertyId)
              setActiveTab('properties')
            }}
            onGoToHealth={() => setActiveTab('health')}
            onGoToGoals={() => setActiveTab('goals')}
            onGoToMatrix={() => setActiveTab('matrix')}
            onLoadDemoData={handleLoadDemoData}
          />
        )}

        <Suspense
          fallback={
            <div className="p-8 text-sm text-slate-500 dark:text-slate-400">Loading view...</div>
          }
        >
          {activeTab === 'checkin' && (
            <CheckInPage
              accounts={state.accounts}
              properties={state.properties}
              snapshots={state.snapshots}
              balances={state.balances}
              summaries={summaries}
              initialMonthKey={checkInMonth}
              currentMonthKey={currentMonthKey}
              settings={state.settings}
              onSaveSnapshot={handleSaveSnapshot}
              onDeleteSnapshot={handleDeleteSnapshot}
              onGoToAccounts={() => setActiveTab('accounts')}
              onGoToProperties={() => setActiveTab('properties')}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsPage
              accounts={state.accounts}
              properties={state.properties}
              balances={state.balances}
              focusedAccountId={focusedAccountId}
              onClearFocusedAccount={handleClearFocusedAccount}
              settings={state.settings}
              onCreateAccount={handleCreateAccount}
              onUpdateAccount={handleUpdateAccount}
              onDeleteAccount={handleDeleteAccount}
              onReorderAccounts={handleReorderAccounts}
              onGoToProperties={(propertyId) => {
                if (propertyId) setFocusedPropertyId(propertyId)
                setActiveTab('properties')
              }}
            />
          )}

          {activeTab === 'properties' && (
            <PropertiesPage
              properties={state.properties}
              accounts={state.accounts}
              snapshots={state.snapshots}
              balances={state.balances}
              focusedPropertyId={focusedPropertyId}
              onClearFocusedProperty={handleClearFocusedProperty}
              settings={state.settings}
              onCreateProperty={handleCreateProperty}
              onUpdateProperty={handleUpdateProperty}
              onDeleteProperty={handleDeleteProperty}
              onReorderProperties={handleReorderProperties}
              onGoToCheckIn={() => {
                setCheckInMonth(currentMonthKey)
                setActiveTab('checkin')
              }}
            />
          )}

          {activeTab === 'health' && (
            <UkHealthPage
              accounts={state.accounts}
              snapshots={state.snapshots}
              balances={state.balances}
              taxYearAllowances={state.taxYearAllowances}
              ownerFilter={ownerFilter}
              onChangeOwnerFilter={setOwnerFilter}
              currentMonthKey={currentMonthKey}
              settings={state.settings}
              onUpsertTaxYearAllowance={handleUpsertTaxYearAllowance}
              onUpdateSettings={handleUpdateSettings}
              onGoToCheckIn={(monthKey) => {
                setCheckInMonth(monthKey ?? currentMonthKey)
                setActiveTab('checkin')
              }}
              onGoToAccounts={navigateToAccountOrProperty}
              onLoadDemoData={handleLoadDemoData}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsPage
              accounts={state.accounts}
              snapshots={state.snapshots}
              balances={state.balances}
              milestones={state.milestones}
              ownerFilter={ownerFilter}
              settings={state.settings}
              onCreateMilestone={handleCreateMilestone}
              onUpdateMilestone={handleUpdateMilestone}
              onDeleteMilestone={handleDeleteMilestone}
            />
          )}

          {activeTab === 'matrix' && (
            <MatrixPage
              accounts={state.accounts}
              snapshots={state.snapshots}
              balances={state.balances}
              wealthLens={wealthLens}
              onChangeWealthLens={setWealthLens}
              ownerFilter={ownerFilter}
              onChangeOwnerFilter={setOwnerFilter}
              settings={state.settings}
              onSelectAccount={(accountId) => navigateToAccountOrProperty(accountId)}
              onSelectMonth={(monthKey) => {
                setCheckInMonth(monthKey)
                setActiveTab('checkin')
              }}
              onUpsertSingleBalance={handleUpsertSingleBalance}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              dbPath={state.dbPath}
              defaultBackupDir={state.defaultBackupDir}
              windowsHelloAvailable={state.windowsHelloAvailable}
              biometricProvider={state.biometricProvider}
              settings={state.settings}
              accountCount={state.accounts.length}
              snapshotCount={state.snapshots.length}
              onUpdateSettings={handleUpdateSettings}
              onStateUpdated={setState}
              onStateReplaced={refreshState}
              onLoadDemoData={handleLoadDemoData}
              onClearAllData={handleClearAllData}
              onLockNow={lockNow}
            />
          )}
        </Suspense>
      </main>
    </div>
  )
}
