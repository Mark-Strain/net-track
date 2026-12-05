/**
 * GBP (£) currency, inline arithmetic expression parser, & date normalization utilities.
 * All internal amounts are integer pence (£1.00 = 100 pence).
 */

const gbpWithPenceFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

const gbpWholeFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
})

const gbpCompactFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  notation: 'compact',
  maximumFractionDigits: 1
})

export interface FormatGBPPOptions {
  showPence?: boolean
  signed?: boolean
  privacyMode?: boolean
  compact?: boolean
}

export function formatGBP(amountPence: number, options: FormatGBPPOptions = {}): string {
  const { showPence = true, signed = false, privacyMode = false, compact = false } = options
  if (privacyMode) {
    return '£••••••'
  }

  const pounds = amountPence / 100
  const absPounds = Math.abs(pounds)

  let formatted: string
  if (compact && absPounds >= 1000) {
    formatted = gbpCompactFormatter.format(absPounds)
  } else if (compact) {
    formatted = gbpWholeFormatter.format(Math.round(absPounds))
  } else if (showPence) {
    formatted = gbpWithPenceFormatter.format(absPounds)
  } else {
    formatted = gbpWholeFormatter.format(Math.round(absPounds))
  }

  if (amountPence < 0) {
    return `-${formatted}`
  }
  if (signed && amountPence > 0) {
    return `+${formatted}`
  }
  return formatted
}

export function formatPercent(value: number | null, signed = true): string {
  if (value === null || !Number.isFinite(value)) {
    return '—'
  }
  const rounded = Math.abs(value) < 0.005 ? 0 : value
  const sign = signed && rounded > 0 ? '+' : ''
  return `${sign}${rounded.toFixed(1)}%`
}

/**
 * Safe recursive-descent arithmetic parser for GBP inputs.
 * Supports plain numbers ("12,345.67", "-250.5") as well as inline math
 * ("1450.20 + 300", "£2,400 / 2", "(1200 + 800) * 0.5") without eval/Function.
 */
export function evaluateGBPExpression(raw: string): {
  pence: number | null
  isExpression: boolean
} {
  if (typeof raw !== 'string') return { pence: null, isExpression: false }
  const cleaned = raw.replace(/[£,\s]/g, '').trim()
  if (cleaned === '' || cleaned === '-' || cleaned === '+') {
    return { pence: null, isExpression: false }
  }

  // Fast path: plain signed decimal number
  if (/^[+-]?(\d+(\.\d{0,4})?|\.\d{1,4})$/.test(cleaned)) {
    const numeric = Number(cleaned)
    if (!Number.isFinite(numeric)) return { pence: null, isExpression: false }
    return { pence: Math.round(numeric * 100), isExpression: false }
  }

  // Reject any characters outside digits, '.', '+', '-', '*', '/', '(', ')'
  if (!/^[0-9.+\-*/()]+$/.test(cleaned)) {
    return { pence: null, isExpression: false }
  }

  let pos = 0

  const parseExpression = (): number | null => {
    let left = parseTerm()
    if (left === null) return null
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++]
      const right = parseTerm()
      if (right === null) return null
      left = op === '+' ? left + right : left - right
    }
    return left
  }

  const parseTerm = (): number | null => {
    let left = parseFactor()
    if (left === null) return null
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/')) {
      const op = cleaned[pos++]
      const right = parseFactor()
      if (right === null) return null
      if (op === '/') {
        if (right === 0) return null
        left = left / right
      } else {
        left = left * right
      }
    }
    return left
  }

  const parseFactor = (): number | null => {
    if (pos >= cleaned.length) return null

    if (cleaned[pos] === '+' || cleaned[pos] === '-') {
      const sign = cleaned[pos++]
      const val = parseFactor()
      if (val === null) return null
      return sign === '-' ? -val : val
    }

    if (cleaned[pos] === '(') {
      pos++ // consume '('
      const inner = parseExpression()
      if (inner === null || cleaned[pos] !== ')') return null
      pos++ // consume ')'
      return inner
    }

    const start = pos
    let dotCount = 0
    while (pos < cleaned.length && ((cleaned[pos] >= '0' && cleaned[pos] <= '9') || cleaned[pos] === '.')) {
      if (cleaned[pos] === '.') dotCount++
      pos++
    }
    if (pos === start || dotCount > 1) return null
    const token = cleaned.slice(start, pos)
    if (token === '.') return null
    const num = Number(token)
    return Number.isFinite(num) ? num : null
  }

  const result = parseExpression()
  if (result === null || pos !== cleaned.length || !Number.isFinite(result)) {
    return { pence: null, isExpression: true }
  }

  return {
    pence: Math.round(result * 100),
    isExpression: true
  }
}

/**
 * Parses user-typed GBP input or inline arithmetic (e.g. "12,345.67", "£1450.20 + 300", "2400 / 2")
 * into integer pence. Returns null when empty or invalid.
 */
export function parseGBPToPence(raw: string): number | null {
  return evaluateGBPExpression(raw).pence
}

/**
 * Formats integer pence into a clean editable input string (e.g. "12345.67" or "12345").
 */
export function penceToInputString(amountPence: number | null | undefined): string {
  if (amountPence === null || amountPence === undefined) return ''
  const isNegative = amountPence < 0
  const abs = Math.abs(amountPence)
  const whole = Math.floor(abs / 100)
  const pence = abs % 100
  const sign = isNegative ? '-' : ''
  if (pence === 0) {
    return `${sign}${whole}`
  }
  return `${sign}${whole}.${String(pence).padStart(2, '0')}`
}

/**
 * Normalizes 'YYYY-MM' or 'YYYY-MM-DD' into 'YYYY-MM-01' (the 1st of the month).
 */
export function normalizeMonthKey(input: string): string {
  const trimmed = input.trim()
  const isoMatch = /^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/.exec(trimmed)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    const month = Number(isoMatch[2])
    if (year >= 1970 && year <= 2200 && month >= 1 && month <= 12) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`
    }
  }

  // Also support UK 'DD/MM/YYYY' or '01/MM/YYYY' or 'MM/YYYY' in CSV imports
  const ukFullMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed)
  if (ukFullMatch) {
    const month = Number(ukFullMatch[2])
    const year = Number(ukFullMatch[3])
    if (year >= 1970 && year <= 2200 && month >= 1 && month <= 12) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`
    }
  }

  const ukMonthYearMatch = /^(\d{1,2})\/(\d{4})$/.exec(trimmed)
  if (ukMonthYearMatch) {
    const month = Number(ukMonthYearMatch[1])
    const year = Number(ukMonthYearMatch[2])
    if (year >= 1970 && year <= 2200 && month >= 1 && month <= 12) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`
    }
  }

  throw new Error(`Invalid month date "${input}". Expected YYYY-MM or YYYY-MM-01.`)
}

export function tryNormalizeMonthKey(input: string): string | null {
  try {
    return normalizeMonthKey(input)
  } catch {
    return null
  }
}

export function getCurrentFirstOfMonth(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${year}-${month}-01`
}

export function shiftMonth(monthKey: string, deltaMonths: number): string {
  const normalized = normalizeMonthKey(monthKey)
  const [yearStr, monthStr] = normalized.split('-')
  const totalMonths = Number(yearStr) * 12 + (Number(monthStr) - 1) + deltaMonths
  const newYear = Math.floor(totalMonths / 12)
  const newMonth = (totalMonths % 12) + 1
  return `${String(newYear).padStart(4, '0')}-${String(newMonth).padStart(2, '0')}-01`
}

const monthShortFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

const monthLongFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
})

const firstOfMonthFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

export function formatMonthLabel(
  monthKey: string,
  style: 'short' | 'long' | 'firstOfMonth' = 'short'
): string {
  const normalized = tryNormalizeMonthKey(monthKey)
  if (!normalized) return monthKey
  const [yearStr, monthStr] = normalized.split('-')
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 1))
  if (style === 'firstOfMonth') {
    return firstOfMonthFormatter.format(date)
  }
  if (style === 'long') {
    return monthLongFormatter.format(date)
  }
  return monthShortFormatter.format(date)
}
