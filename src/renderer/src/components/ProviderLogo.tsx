import React from 'react'
import { Building2 } from 'lucide-react'
import { FinancialProvider, findProvider } from '@shared/providers'

interface ProviderLogoProps {
  provider?: FinancialProvider | string | null
  size?: 'xs' | 'sm' | 'md' | 'lg'
  fallbackColor?: string
  className?: string
}

const SIZE_CLASSES: Record<NonNullable<ProviderLogoProps['size']>, string> = {
  xs: 'w-4 h-4 rounded-[4px]',
  sm: 'w-6 h-6 rounded-md',
  md: 'w-8 h-8 rounded-lg',
  lg: 'w-10 h-10 rounded-xl'
}

/**
 * Renders an offline-safe, crisp vector brand mark for known UK financial providers.
 * Falls back to a clean branded monogram badge for custom provider names.
 */
function renderBrandSvg(provider: FinancialProvider): React.ReactNode {
  switch (provider.id) {
    case 'monzo':
      // Iconic 4-ribbon geometric M
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#14233C" />
          <polygon points="6,11 11,6 11,22 6,17" fill="#14B8A6" />
          <polygon points="11,6 16,11 16,18 11,13" fill="#F59E0B" />
          <polygon points="21,6 16,11 16,18 21,13" fill="#FF4D4D" />
          <polygon points="26,11 21,6 21,22 26,17" fill="#E11D48" />
        </svg>
      )

    case 'starling':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#6935D3" />
          <path
            d="M11 22C11 15.5 15.5 11 22 11"
            fill="none"
            stroke="#00D4B4"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M10 10C10 16.5 14.5 21 21 21"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'chase':
      // Chase octagon 4-bar emblem
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#117ACA" />
          <polygon points="12,6 20,6 20,11 12,11" fill="#FFFFFF" />
          <polygon points="21,12 26,12 26,20 21,20" fill="#FFFFFF" />
          <polygon points="12,21 20,21 20,26 12,26" fill="#FFFFFF" />
          <polygon points="6,12 11,12 11,20 6,20" fill="#FFFFFF" />
        </svg>
      )

    case 'revolut':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#191C1F" />
          <path
            d="M10 8h7.5c3.2 0 5.5 1.9 5.5 4.8 0 2.3-1.4 4-3.7 4.5L23.5 24h-4.2l-3.7-6.2H13.5V24H10V8zm3.5 3.1v4h3.6c1.4 0 2.3-.7 2.3-2s-.9-2-2.3-2h-3.6z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'barclays':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#00AEEF" />
          <path
            d="M16 7l3.2 4.2 5.8-1.8-3.8 5.2 2.8 4.4-5.2-.8L16 25l-2.8-6.8-5.2.8 2.8-4.4-3.8-5.2 5.8 1.8z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'hsbc':
      // Iconic HSBC red hexagonal bowtie
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFFFFF" />
          <polygon points="4,16 10,10 10,22" fill="#DB0011" />
          <polygon points="28,16 22,10 22,22" fill="#DB0011" />
          <polygon points="10,10 22,10 16,16" fill="#DB0011" />
          <polygon points="10,22 22,22 16,16" fill="#DB0011" />
        </svg>
      )

    case 'lloyds':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#006A4D" />
          <path
            d="M11 23c1.5-2.5 2.5-5.5 2.5-8.5 0-2.5 1.8-5 4.8-5.5l2.2 1.2-1.2 1.8c1.5 1 2.2 2.8 2.2 5.2 0 2-.8 4-2.2 5.8h-2.5c1-1.6 1.5-3.2 1.5-4.8 0-1.6-.6-2.8-1.8-3.2-.6 2.8-1.4 5.5-2.8 8H11z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'natwest':
      // Iconic 3-chevron triangle cluster
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#42145F" />
          <polygon points="16,6 20.5,13 11.5,13" fill="#FF0055" />
          <polygon points="10.5,15.5 15,22.5 6,22.5" fill="#FF0055" />
          <polygon points="21.5,15.5 26,22.5 17,22.5" fill="#FF0055" />
        </svg>
      )

    case 'rbs':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#0A2F64" />
          <polygon points="16,5 19,12 13,12" fill="#38BDF8" />
          <polygon points="16,27 19,20 13,20" fill="#38BDF8" />
          <polygon points="5,16 12,13 12,19" fill="#FFFFFF" />
          <polygon points="27,16 20,13 20,19" fill="#FFFFFF" />
        </svg>
      )

    case 'santander':
      // Iconic white flame on red
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#EC0000" />
          <path
            d="M16 7c1.6 2.8 3.6 4.4 3.6 7.4 0 1.4-.5 2.4-1.2 3.2 1.8-.3 3.6.7 3.6 2.6 0 2.5-2.7 4.3-6 4.3s-6-1.8-6-4.3c0-1.9 1.8-2.9 3.6-2.6-.7-.8-1.2-1.8-1.2-3.2 0-3 2-4.6 3.6-7.4z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'halifax':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#0040BB" />
          <path
            d="M8 9l6.5 7L8 23h4.2l3.8-4.3 3.8 4.3H24l-6.5-7L24 9h-4.2L16 13.3 12.2 9H8z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'nationwide':
      // Rising red sun over white roof on navy
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#00205B" />
          <circle cx="16" cy="14" r="5" fill="#E4002B" />
          <polygon points="6,20 16,13 26,20 26,24 6,24" fill="#FFFFFF" />
          <rect x="13.5" y="18.5" width="5" height="5.5" fill="#00205B" />
        </svg>
      )

    case 'first-direct':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#111111" />
          <text
            x="16"
            y="21"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13.5"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="-0.5"
          >
            fd
          </text>
        </svg>
      )

    case 'tsb':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#0056A3" />
          <circle cx="12" cy="16" r="6" fill="#009FE3" fillOpacity="0.85" />
          <circle cx="20" cy="16" r="6" fill="#FFFFFF" fillOpacity="0.9" />
          <circle cx="16" cy="12" r="4.5" fill="#002D72" fillOpacity="0.85" />
        </svg>
      )

    case 'vanguard':
      // Vanguard crimson ship sail / V emblem
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#96151D" />
          <path d="M8 9h4.2l3.8 10.6L19.8 9H24l-6.2 15h-3.6L8 9z" fill="#FFFFFF" />
        </svg>
      )

    case 'trading-212':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#0A0E17" />
          <rect x="2" y="2" width="28" height="28" rx="6" fill="none" stroke="#00A7E1" strokeWidth="2" />
          <text
            x="16"
            y="20.5"
            textAnchor="middle"
            fill="#00A7E1"
            fontSize="11"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            212
          </text>
        </svg>
      )

    case 'fidelity':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#006633" />
          <polygon points="16,7 25,24 7,24" fill="#8CC63F" />
          <circle cx="16" cy="18" r="3.2" fill="#FFFFFF" />
        </svg>
      )

    case 'interactive-investor':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#111827" />
          <circle cx="12.5" cy="10" r="2.2" fill="#FF5A36" />
          <rect x="10.7" y="14" width="3.6" height="10" rx="1" fill="#FFFFFF" />
          <circle cx="19.5" cy="10" r="2.2" fill="#FF5A36" />
          <rect x="17.7" y="14" width="3.6" height="10" rx="1" fill="#FFFFFF" />
        </svg>
      )

    case 'freetrade':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#F7618B" />
          <path d="M10 9h13v3.5h-9v3h7.5V19H14v5h-4V9z" fill="#FFFFFF" />
        </svg>
      )

    case 'moneybox':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#4DC3C2" />
          <rect x="8" y="12" width="16" height="12" rx="2.5" fill="#FFFFFF" />
          <circle cx="16" cy="9" r="2.5" fill="#FFFFFF" />
          <rect x="12.5" y="15.5" width="7" height="2" rx="1" fill="#4DC3C2" />
        </svg>
      )

    case 'aviva':
      // Iconic Aviva yellow with blue & green angled ribbons
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFD900" />
          <polygon points="7,24 14,8 19,8 12,24" fill="#004FB6" />
          <polygon points="15,24 20,12 25,12 20,24" fill="#009A44" />
        </svg>
      )

    case 'pensionbee':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#F6C90E" />
          <ellipse cx="16" cy="17" rx="6.5" ry="5" fill="#1E293B" />
          <rect x="13" y="12.5" width="2.2" height="9" fill="#F6C90E" />
          <rect x="17" y="12.5" width="2.2" height="9" fill="#F6C90E" />
          <ellipse cx="13.5" cy="10.5" rx="3" ry="2" fill="#FFFFFF" />
          <ellipse cx="18.5" cy="10.5" rx="3" ry="2" fill="#FFFFFF" />
        </svg>
      )

    case 'legal-and-general':
      // Iconic 4-color umbrella
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFFFFF" />
          <path d="M6 17a10 10 0 0 1 5-8.7L16 17H6z" fill="#0076D6" />
          <path d="M11 8.3A10 10 0 0 1 16 7v10l-5-8.7z" fill="#00A859" />
          <path d="M16 7a10 10 0 0 1 5 1.3L16 17V7z" fill="#FFD100" />
          <path d="M21 8.3A10 10 0 0 1 26 17H16l5-8.7z" fill="#E31837" />
          <path
            d="M16 17v6.2a1.8 1.8 0 0 1-3.6 0"
            fill="none"
            stroke="#1E293B"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )

    case 'amex':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#006FCF" />
          <text
            x="16"
            y="19.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.8"
            fontWeight="900"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="0.2"
          >
            AMEX
          </text>
        </svg>
      )

    case 'capital-one':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#004977" />
          <path
            d="M7 18c6-5 13-7.5 19-6.5-5.5 2-11.5 5.5-15.5 10.5L7 18z"
            fill="#D03027"
          />
          <text
            x="14"
            y="15"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            C1
          </text>
        </svg>
      )

    case 'klarna':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFB3C7" />
          <text
            x="16"
            y="21.5"
            textAnchor="middle"
            fill="#0A0B09"
            fontSize="14.5"
            fontWeight="900"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            K.
          </text>
        </svg>
      )

    case 'wise':
      // Wise lime green with dark forest chevron flag
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#9FE870" />
          <path
            d="M11.5 9h11.5l-4.5 14h-3.8l3.2-10.5h-4.6l1.7 3.2-2.6 2.8h5.2l-1 3.2H9l3.8-4.3L10 12.2 11.5 9z"
            fill="#163300"
          />
        </svg>
      )

    case 'paypal':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#003087" />
          <path
            d="M11 8h6.5c2.8 0 4.5 1.5 4.2 4.1-.3 2.7-2.2 4.4-5.1 4.4h-2.5L13 23H9.5L11 8z"
            fill="#FFFFFF"
          />
          <path
            d="M14.5 12h5.5c2.3 0 3.7 1.2 3.4 3.4-.3 2.2-1.8 3.6-4.2 3.6h-2l-.9 5h-3L14.5 12z"
            fill="#009CDE"
            fillOpacity="0.9"
          />
        </svg>
      )

    case 'coinbase':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#0052FF" />
          <path
            d="M21.5 18.8a6 6 0 1 1 0-5.6h3.8a9.5 9.5 0 1 0 0 5.6h-3.8z"
            fill="#FFFFFF"
          />
        </svg>
      )

    case 'binance':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#1E2329" />
          <polygon points="16,6 20,10 16,14 12,10" fill="#F0B90B" />
          <polygon points="16,18 20,22 16,26 12,22" fill="#F0B90B" />
          <polygon points="10,12 14,16 10,20 6,16" fill="#F0B90B" />
          <polygon points="22,12 26,16 22,20 18,16" fill="#F0B90B" />
          <polygon points="16,13.5 18.5,16 16,18.5 13.5,16" fill="#F0B90B" />
        </svg>
      )

    case 'zoopla':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#8046F1" />
          <path d="M9 9h14v3.4L13.8 20H23v3H9v-3.4L18.2 12H9V9z" fill="#FFFFFF" />
        </svg>
      )

    case 'rightmove':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#262637" />
          <polygon points="16,7 25,15 22.5,15 22.5,24 9.5,24 9.5,15 7,15" fill="#00DEB6" />
          <rect x="13.5" y="17" width="5" height="7" fill="#262637" />
        </svg>
      )

    case 'ibkr':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill="#1E293B" />
          <polygon points="10,25 18,7 18,25" fill="#D81222" />
          <circle cx="22" cy="19" r="3" fill="#D81222" />
        </svg>
      )

    default: {
      // Crisp branded monogram badge with subtle accent stripe
      const label = provider.shortLabel
      const fontSize = label.length >= 4 ? 8.5 : label.length === 3 ? 10 : label.length === 2 ? 12 : 14.5
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect width="32" height="32" fill={provider.brandColor} />
          {provider.accentColor && provider.accentColor !== provider.brandColor && (
            <rect x="0" y="27" width="32" height="5" fill={provider.accentColor} />
          )}
          <text
            x="16"
            y={provider.accentColor && provider.accentColor !== provider.brandColor ? 19.5 : 21}
            textAnchor="middle"
            fill={provider.textColor ?? '#FFFFFF'}
            fontSize={fontSize}
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {label}
          </text>
        </svg>
      )
    }
  }
}

export const ProviderLogo: React.FC<ProviderLogoProps> = ({
  provider,
  size = 'sm',
  fallbackColor,
  className = ''
}) => {
  const resolved = typeof provider === 'string' ? findProvider(provider) : provider
  const sizeClass = SIZE_CLASSES[size]

  if (resolved) {
    return (
      <span
        className={`inline-flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-black/10 dark:ring-white/15 shadow-2xs ${sizeClass} ${className}`}
        title={resolved.name}
      >
        {renderBrandSvg(resolved)}
      </span>
    )
  }

  // Fallback for custom provider names not in the catalog
  const customName = typeof provider === 'string' ? provider.trim() : ''
  if (customName) {
    const initials = customName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
    return (
      <span
        className={`inline-flex items-center justify-center overflow-hidden shrink-0 font-bold text-white ring-1 ring-black/10 dark:ring-white/15 ${sizeClass} ${className}`}
        style={{ backgroundColor: fallbackColor ?? '#475569' }}
        title={customName}
      >
        <span className={size === 'xs' ? 'text-[8px]' : size === 'sm' ? 'text-[10px]' : 'text-xs'}>
          {initials || '?'}
        </span>
      </span>
    )
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 bg-slate-100 dark:bg-slate-800 text-slate-400 ring-1 ring-slate-200 dark:ring-slate-700 ${sizeClass} ${className}`}
    >
      <Building2 className={size === 'xs' ? 'w-2.5 h-2.5' : size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
    </span>
  )
}
