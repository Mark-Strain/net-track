import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import {
  FinancialProvider,
  PROVIDER_GROUPS,
  ProviderGroup,
  findProvider,
  searchProviders
} from '@shared/providers'
import { ProviderLogo } from './ProviderLogo'

interface ProviderPickerProps {
  value: string
  onChange: (providerName: string) => void
  placeholder?: string
  groups?: ProviderGroup[]
  excludeIds?: string[]
  searchPlaceholder?: string
  customOptionPrefix?: string
}

export const ProviderPicker: React.FC<ProviderPickerProps> = ({
  value,
  onChange,
  placeholder = 'Select or search a provider (e.g., Monzo, Vanguard, Aviva)',
  groups,
  excludeIds,
  searchPlaceholder = 'Search banks, brokers, pensions, or type custom...',
  customOptionPrefix = 'Use custom provider'
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuStyle, setMenuStyle] = useState<{
    top?: number
    bottom?: number
    left: number
    width: number
    maxListHeight: number
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const excludeSet = useMemo(() => new Set(excludeIds ?? []), [excludeIds])
  const selectedProvider = useMemo(() => findProvider(value), [value])
  const filteredProviders = useMemo(() => {
    const matches = searchProviders(query)
    return excludeSet.size > 0 ? matches.filter((p) => !excludeSet.has(p.id)) : matches
  }, [query, excludeSet])

  const groupedProviders = useMemo(() => {
    const orderedGroups = groups && groups.length > 0 ? groups : PROVIDER_GROUPS
    const result: Array<{ group: string; items: FinancialProvider[] }> = []
    for (const groupName of orderedGroups) {
      const items = filteredProviders.filter((p) => p.group === groupName)
      if (items.length > 0) {
        result.push({ group: groupName, items })
      }
    }
    return result
  }, [filteredProviders, groups])

  const updateMenuPosition = useCallback(() => {
    const trigger = containerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openDownward = spaceBelow >= 260 || spaceBelow >= spaceAbove

    if (openDownward) {
      setMenuStyle({
        top: rect.bottom + 6,
        left: rect.left,
        width: rect.width,
        maxListHeight: Math.min(256, Math.max(140, spaceBelow - 54))
      })
    } else {
      setMenuStyle({
        bottom: window.innerHeight - rect.top + 6,
        left: rect.left,
        width: rect.width,
        maxListHeight: Math.min(256, Math.max(140, spaceAbove - 54))
      })
    }
  }, [])

  useEffect(() => {
    if (!open) {
      setMenuStyle(null)
      return
    }
    updateMenuPosition()
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node
      const insideTrigger = containerRef.current?.contains(target)
      const insideDropdown = dropdownRef.current?.contains(target)
      if (!insideTrigger && !insideDropdown) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }
    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && dropdownRef.current?.contains(e.target as Node)) {
        return
      }
      updateMenuPosition()
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [open, updateMenuPosition])

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 0)
    } else {
      setQuery('')
    }
  }, [open])

  const handleSelect = (name: string) => {
    onChange(name)
    setOpen(false)
  }

  const trimmedQuery = query.trim()
  const exactMatch = trimmedQuery ? findProvider(trimmedQuery) : undefined

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger Button */}
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-left transition focus:outline-none focus:ring-2 focus:ring-emerald-500 hover:border-slate-400 dark:hover:border-slate-600"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <ProviderLogo provider={selectedProvider ?? value} size="sm" />
            {value.trim() ? (
              <span className="font-medium text-slate-900 dark:text-white truncate">
                {selectedProvider ? selectedProvider.name : value}
              </span>
            ) : (
              <span className="text-slate-400 truncate">{placeholder}</span>
            )}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {value.trim() && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Clear provider"
                onClick={(e) => {
                  e.stopPropagation()
                  onChange('')
                }}
                className="p-0.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </div>

      {/* Dropdown Popover (portaled to body so overflow-y-auto modals never clip it) */}
      {open &&
        menuStyle &&
        createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[60] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            style={{
              left: menuStyle.left,
              width: menuStyle.width,
              ...(menuStyle.top !== undefined
                ? { top: menuStyle.top }
                : { bottom: menuStyle.bottom })
            }}
          >
            {/* Search Bar */}
            <div className="p-2 border-b border-slate-200 dark:border-slate-800">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Scrollable Provider List */}
            <div
              className="overflow-y-auto p-1.5 space-y-2"
              style={{ maxHeight: menuStyle.maxListHeight }}
            >
              {/* Custom Provider Option if user typed something not in exact catalog */}
              {trimmedQuery && !exactMatch && (
                <button
                  type="button"
                  onClick={() => handleSelect(trimmedQuery)}
                  className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 transition"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ProviderLogo provider={trimmedQuery} size="sm" />
                    <span className="truncate">
                      {customOptionPrefix} <strong className="font-semibold">&ldquo;{trimmedQuery}&rdquo;</strong>
                    </span>
                  </span>
                </button>
              )}

              {groupedProviders.map(({ group, items }) => (
                <div key={group}>
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((provider) => {
                      const isSelected = selectedProvider?.id === provider.id
                      return (
                        <button
                          key={provider.id}
                          type="button"
                          onClick={() => handleSelect(provider.name)}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-sm transition ${
                            isSelected
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <ProviderLogo provider={provider} size="sm" />
                            <span className="truncate">{provider.name}</span>
                          </span>
                          {isSelected && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}

              {groupedProviders.length === 0 && !trimmedQuery && (
                <p className="py-4 text-center text-xs text-slate-400">No providers found.</p>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
