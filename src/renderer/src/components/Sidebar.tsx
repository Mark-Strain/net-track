import React from 'react'
import {
  LayoutDashboard,
  CalendarCheck2,
  WalletCards,
  Home,
  Table2,
  Target,
  ShieldCheck,
  Settings,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Lock,
  PoundSterling
} from 'lucide-react'
import { AppSettings } from '@shared/types'
import { formatMonthLabel } from '@shared/currency'

export type NavTab =
  | 'dashboard'
  | 'checkin'
  | 'accounts'
  | 'properties'
  | 'health'
  | 'goals'
  | 'matrix'
  | 'settings'

interface SidebarProps {
  activeTab: NavTab
  onSelectTab: (tab: NavTab) => void
  currentMonthKey: string
  isCurrentMonthLogged: boolean
  accountCount: number
  propertyCount: number
  remortgageAlertCount: number
  fscsExceededCount: number
  fscsApproachingCount: number
  milestoneCount: number
  settings: AppSettings
  appVersion?: string
  onUpdateSettings: (partial: Partial<AppSettings>) => void
  onLockApp: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  currentMonthKey,
  isCurrentMonthLogged,
  accountCount,
  propertyCount,
  remortgageAlertCount,
  fscsExceededCount,
  fscsApproachingCount,
  milestoneCount,
  settings,
  appVersion,
  onUpdateSettings,
  onLockApp
}) => {
  const isMac =
    typeof window !== 'undefined' &&
    (window.api?.platform
      ? window.api.platform === 'darwin'
      : /mac/i.test(navigator.platform || ''))
  const privacyShortcut = isMac ? '⌘⇧H' : 'Ctrl+Shift+H'
  const lockShortcut = isMac ? '⌘⇧L' : 'Ctrl+Shift+L'

  const navItems: Array<{
    id: NavTab
    label: string
    icon: React.FC<{ className?: string }>
    badge?: string
    badgeTone?: 'amber' | 'emerald' | 'rose'
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard
    },
    {
      id: 'checkin',
      label: '1st-of-Month Entry',
      icon: CalendarCheck2,
      badge: accountCount + propertyCount > 0 ? (isCurrentMonthLogged ? 'Done' : 'Due') : undefined,
      badgeTone: isCurrentMonthLogged ? 'emerald' : 'amber'
    },
    {
      id: 'accounts',
      label: 'Accounts & Trends',
      icon: WalletCards,
      badge: accountCount > 0 ? String(accountCount) : undefined
    },
    {
      id: 'properties',
      label: 'Properties',
      icon: Home,
      badge:
        remortgageAlertCount > 0
          ? `${remortgageAlertCount} Due`
          : propertyCount > 0
            ? String(propertyCount)
            : undefined,
      badgeTone: remortgageAlertCount > 0 ? 'amber' : undefined
    },
    {
      id: 'health',
      label: 'UK Tax & Health',
      icon: ShieldCheck,
      badge:
        fscsExceededCount > 0
          ? `${fscsExceededCount} Risk`
          : fscsApproachingCount > 0
            ? 'Near'
            : undefined,
      badgeTone: fscsExceededCount > 0 ? 'rose' : fscsApproachingCount > 0 ? 'amber' : undefined
    },
    {
      id: 'goals',
      label: 'Goals & Forecast',
      icon: Target,
      badge: milestoneCount > 0 ? String(milestoneCount) : undefined
    },
    {
      id: 'matrix',
      label: 'History Matrix',
      icon: Table2
    },
    {
      id: 'settings',
      label: 'Backup & Settings',
      icon: Settings
    }
  ]

  return (
    <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/90 flex flex-col justify-between select-none">
      <div>
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800/80 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-sm shadow-emerald-500/20">
            <PoundSterling className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white leading-none">
                NetTrack
              </h1>
              {appVersion && (
                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                  v{appVersion}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Monthly £ Net Worth
            </p>
          </div>
        </div>

        {/* 1st-of-Month Quick Status */}
        <div className="px-4 pt-4 pb-2">
          <button
            onClick={() => onSelectTab('checkin')}
            className={`w-full text-left rounded-xl p-3 border transition ${
              isCurrentMonthLogged
                ? 'bg-emerald-500/8 border-emerald-500/20 hover:bg-emerald-500/12'
                : 'bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-slate-600 dark:text-slate-300">
                {formatMonthLabel(currentMonthKey, 'firstOfMonth')}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                  isCurrentMonthLogged
                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isCurrentMonthLogged ? 'Logged' : 'Pending'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {isCurrentMonthLogged
                ? 'Snapshot saved — click to review or edit'
                : 'Click to enter your 1st-of-month £ balances'}
            </p>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 py-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = activeTab === item.id
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums ${
                      item.badgeTone === 'rose'
                        ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                        : item.badgeTone === 'amber'
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : item.badgeTone === 'emerald'
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Footer Quick Toggles */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onUpdateSettings({ privacyMode: !settings.privacyMode })}
            title={`Toggle Privacy Mode (${privacyShortcut})`}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition ${
              settings.privacyMode
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {settings.privacyMode ? (
              <EyeOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Eye className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{settings.privacyMode ? 'Hidden' : 'Privacy'}</span>
          </button>

          <button
            onClick={() =>
              onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
            }
            title="Switch Dark / Light Theme"
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            {settings.theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>

        {settings.hasPinLock && (
          <button
            onClick={onLockApp}
            title={`Lock App Now (${lockShortcut})`}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Lock NetTrack ({lockShortcut})</span>
          </button>
        )}
      </div>
    </aside>
  )
}
