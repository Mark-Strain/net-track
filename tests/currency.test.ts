import { describe, expect, it } from 'vitest'
import {
  evaluateGBPExpression,
  formatGBP,
  formatMonthLabel,
  formatPercent,
  normalizeMonthKey,
  parseGBPToPence,
  penceToInputString,
  shiftMonth
} from '../src/shared/currency'

describe('GBP Currency, Inline Math & Date Utilities', () => {
  it('parses user GBP strings into exact integer pence', () => {
    expect(parseGBPToPence('1234.56')).toBe(123456)
    expect(parseGBPToPence('£14,250.55')).toBe(1425055)
    expect(parseGBPToPence('  500  ')).toBe(50000)
    expect(parseGBPToPence('0')).toBe(0)
    expect(parseGBPToPence('-250.5')).toBe(-25050)
    expect(parseGBPToPence('19.99')).toBe(1999)
    expect(parseGBPToPence('')).toBeNull()
    expect(parseGBPToPence('abc')).toBeNull()
  })

  it('evaluates safe inline GBP arithmetic expressions accurately', () => {
    const add = evaluateGBPExpression('1450.20 + 300')
    expect(add.isExpression).toBe(true)
    expect(add.pence).toBe(175020)

    expect(parseGBPToPence('£2,400 / 2')).toBe(120000)
    expect(parseGBPToPence('(1,200 + 800) * 0.5 - 100')).toBe(90000)
    expect(parseGBPToPence('100 / 3')).toBe(3333)
    expect(parseGBPToPence('100 / 0')).toBeNull()
    expect(parseGBPToPence('1450 + ')).toBeNull()
    expect(evaluateGBPExpression('1450.20').isExpression).toBe(false)
  })

  it('formats integer pence into en-GB £ strings cleanly', () => {
    expect(formatGBP(123456)).toBe('£1,234.56')
    expect(formatGBP(123456, { showPence: false })).toBe('£1,235')
    expect(formatGBP(-50000)).toBe('-£500.00')
    expect(formatGBP(45000, { signed: true })).toBe('+£450.00')
    expect(formatGBP(0, { signed: true })).toBe('£0.00')
    expect(formatGBP(0, { compact: true })).toBe('£0')
    expect(formatGBP(999999, { privacyMode: true })).toBe('£••••••')
  })

  it('converts pence back into clean input strings', () => {
    expect(penceToInputString(123400)).toBe('1234')
    expect(penceToInputString(123405)).toBe('1234.05')
    expect(penceToInputString(0)).toBe('0')
    expect(penceToInputString(-5025)).toBe('-50.25')
    expect(penceToInputString(null)).toBe('')
  })

  it('normalizes dates to 1st of the month (YYYY-MM-01)', () => {
    expect(normalizeMonthKey('2026-12')).toBe('2026-12-01')
    expect(normalizeMonthKey('2026-3-15')).toBe('2026-03-01')
    expect(normalizeMonthKey('01/04/2026')).toBe('2026-04-01')
    expect(normalizeMonthKey('11/2026')).toBe('2026-11-01')
    expect(() => normalizeMonthKey('not-a-date')).toThrow()
  })

  it('shifts months across year boundaries accurately', () => {
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01')
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01')
    expect(shiftMonth('2026-12-01', -12)).toBe('2025-12-01')
    expect(formatMonthLabel('2026-12-01', 'firstOfMonth')).toBe('1 Dec 2026')
    expect(formatPercent(3.456)).toBe('+3.5%')
    expect(formatPercent(-1.2)).toBe('-1.2%')
    expect(formatPercent(null)).toBe('—')
  })
})
