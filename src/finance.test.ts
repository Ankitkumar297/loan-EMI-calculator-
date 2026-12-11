import { describe, expect, it } from 'vitest'
import { calculate, compareOffers, DEFAULT_CONFIG, parseSharedConfig, paymentDate, scheduleCsv, sensitivity, validate, validateExtras } from './finance'
describe('loan calculation', () => {
  it('calculates a standard reducing-balance EMI', () => {
    const result = calculate(DEFAULT_CONFIG, new Date(2026, 0, 1))!
    expect(result.emi).toBeCloseTo(20516.53, 2)
    expect(result.months).toBe(60)
    expect(result.completion.getFullYear()).toBe(2031)
    expect(result.completion.getMonth()).toBe(0)
  })
  it('handles zero and decimal interest', () => {
    const zero = calculate({ amount: 120000, annualRate: 0, months: 12 })!
    expect(zero.emi).toBe(10000)
    expect(zero.interest).toBe(0)
    expect(calculate({ amount: 100000, annualRate: 8.75, months: 12 })!.emi).toBeGreaterThan(8300)
  })
  it('supports range boundaries and rejects invalid values', () => {
    expect(calculate({ amount: 10000, annualRate: 0, months: 1 })).not.toBeNull()
    expect(calculate({ amount: 50000000, annualRate: 30, months: 360 })).not.toBeNull()
    expect(calculate({ amount: 0, annualRate: 8, months: 12 })).toBeNull()
    expect(validate({ amount: Infinity, annualRate: -1, months: 2.5 })).toEqual({ amount: 'Enter a valid number.', annualRate: expect.any(String), months: 'Tenure must be a whole number of months.' })
  })
  it('repays all principal and clears final balance', () => {
    for (const config of [DEFAULT_CONFIG, { amount: 50000000, annualRate: 30, months: 360 }, { amount: 10000, annualRate: 0, months: 3 }]) {
      const result = calculate(config)!
      expect(result.schedule.reduce((sum, row) => sum + row.principal, 0)).toBeCloseTo(config.amount, 2)
      expect(result.schedule.at(-1)!.balance).toBe(0)
      expect(result.schedule.every(row => row.balance >= 0)).toBe(true)
    }
  })
  it('exports every installment in CSV', () => {
    const csv = scheduleCsv(calculate({ amount: 120000, annualRate: 0, months: 12 })!)
    expect(csv.split('\r\n')).toHaveLength(13)
    expect(csv).toContain('10000.00')
  })
})
describe('advanced loan planning', () => {
  it('applies one-time prepayment without a negative balance', () => {
    const base = calculate(DEFAULT_CONFIG)!
    const revised = calculate(DEFAULT_CONFIG, new Date(2026, 0, 1), { type: 'once', amount: 200000, startMonth: 12 })!
    expect(revised.interest).toBeLessThan(base.interest)
    expect(revised.months).toBeLessThan(base.months)
    expect(revised.schedule[11].prepayment).toBe(200000)
    expect(revised.schedule.at(-1)!.balance).toBe(0)
    expect(revised.schedule.every(row => row.balance >= 0)).toBe(true)
    expect(revised.schedule.reduce((sum, row) => sum + row.principal + row.prepayment, 0)).toBeCloseTo(DEFAULT_CONFIG.amount, 2)
  })
  it('caps recurring prepayments at outstanding principal', () => {
    const revised = calculate({ amount: 10000, annualRate: 0, months: 12 }, new Date(2026, 0, 1), { type: 'monthly', amount: 5000, startMonth: 1 })!
    expect(revised.months).toBe(2)
    expect(revised.schedule.at(-1)!.balance).toBe(0)
    expect(revised.schedule.reduce((sum, row) => sum + row.prepayment + row.principal, 0)).toBeCloseTo(10000, 2)
  })
  it('keeps processing fees separate from loan repayment', () => {
    const config = { ...DEFAULT_CONFIG, feeValue: 1, feeType: 'percent' as const }
    const result = calculate(config)!
    expect(result.fee).toBe(10000)
    expect(result.borrowingCost).toBeCloseTo(result.total + 10000, 2)
    expect(result.emi).toBe(calculate(DEFAULT_CONFIG)!.emi)
  })
  it('uses exact first EMI dates and clamps short months', () => {
    const result = calculate({ ...DEFAULT_CONFIG, months: 3, firstEmiDate: '2027-01-31' })!
    expect(result.schedule.map(row => row.date.getDate())).toEqual([31, 28, 31])
    expect(result.completion.getMonth()).toBe(2)
    expect(paymentDate(new Date(2028, 1, 29), 12).getDate()).toBe(28)
    expect(validateExtras({ ...DEFAULT_CONFIG, firstEmiDate: '2027-02-30' }).date).toBeTruthy()
  })
  it('compares three valid offers and computes sensitivity', () => {
    const offers = compareOffers([{ ...DEFAULT_CONFIG, annualRate: 9 }, { ...DEFAULT_CONFIG, annualRate: 8, feeValue: 20000 }, { ...DEFAULT_CONFIG, annualRate: 7.5 }])
    expect(offers).toHaveLength(3)
    expect(offers[2].result.borrowingCost).toBeLessThan(offers[0].result.borrowingCost)
    expect(sensitivity(DEFAULT_CONFIG)).toHaveLength(5)
  })
  it('exports revised prepayments and rejects invalid plans', () => {
    const revised = calculate(DEFAULT_CONFIG, new Date(), { type: 'once', amount: 50000, startMonth: 3 })!
    expect(scheduleCsv(revised).split('\r\n')[3]).toContain('50000.00')
    expect(calculate(DEFAULT_CONFIG, new Date(), { type: 'once', amount: -1, startMonth: 3 })).toBeNull()
    expect(calculate(DEFAULT_CONFIG, new Date(), { type: 'invalid' as 'once', amount: 1000, startMonth: 3 })).toBeNull()
  })
  it('keeps every schedule row internally consistent at supported extremes', () => {
    for (const config of [{ amount: 10000, annualRate: 0, months: 360 }, { amount: 50000000, annualRate: 30, months: 360 }]) {
      for (const plan of [undefined, { type: 'monthly' as const, amount: config.amount, startMonth: 1 }]) {
        const result = calculate(config, new Date(2028, 0, 1), plan)!
        for (const row of result.schedule) {
          expect(row.payment).toBeCloseTo(row.principal + row.interest, 2)
          expect(row.balance).toBeCloseTo(row.opening - row.principal - row.prepayment, 2)
          expect(row.balance).toBeGreaterThanOrEqual(0)
        }
        expect(result.schedule.at(-1)!.balance).toBe(0)
        expect(result.total).toBeCloseTo(config.amount + result.interest, 2)
      }
    }
  })
  it('rejects malformed shared parameters', () => {
    const good = 'amount=1000000&annualRate=8.5&months=60&feeValue=1&feeType=percent&firstEmiDate=2028-02-29'
    expect(parseSharedConfig(new URLSearchParams(good))?.firstEmiDate).toBe('2028-02-29')
    for (const bad of ['amount=&annualRate=8&months=12', 'amount=0x10&annualRate=8&months=12', 'amount=10000&annualRate=Infinity&months=12', 'amount=10000&annualRate=8&months=1.5', 'amount=10000&annualRate=8&months=12&feeType=bogus', 'amount=10000&annualRate=8&months=12&feeValue=-1', 'amount=10000&annualRate=8&months=12&firstEmiDate=2028-02-30', 'amount=10000&amount=20000&annualRate=8&months=12']) {
      expect(parseSharedConfig(new URLSearchParams(bad))).toBeNull()
    }
  })
})
