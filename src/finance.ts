export interface LoanConfig { amount: number; annualRate: number; months: number; feeValue?: number; feeType?: 'fixed' | 'percent'; firstEmiDate?: string }
export interface Payment { number: number; date: Date; opening: number; payment: number; principal: number; interest: number; prepayment: number; balance: number }
export interface LoanResult { emi: number; principal: number; interest: number; total: number; fee: number; borrowingCost: number; months: number; completion: Date; schedule: Payment[] }
export interface PrepaymentPlan { amount: number; startMonth: number; type: 'once' | 'monthly' }
export const DEFAULT_CONFIG: LoanConfig = { amount: 1_000_000, annualRate: 8.5, months: 60 }
export const limits = { amount: [10_000, 50_000_000], annualRate: [0, 30], months: [1, 360] } as const
export const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
export const moneyExact = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
export const monthLabel = (date: Date) => new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(date)
export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100
export function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}
export function paymentDate(first: Date, offset: number): Date {
  const target = new Date(first.getFullYear(), first.getMonth() + offset, 1)
  return new Date(target.getFullYear(), target.getMonth(), Math.min(first.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()))
}
export function feeAmount(config: LoanConfig): number {
  const value = config.feeValue ?? 0
  return round2(config.feeType === 'percent' ? config.amount * value / 100 : value)
}
export function validateExtras(config: LoanConfig): { fee: string; date: string } {
  const value = config.feeValue ?? 0
  const fee = !Number.isFinite(value) || value < 0 || (config.feeType !== undefined && config.feeType !== 'fixed' && config.feeType !== 'percent') || (config.feeType === 'percent' ? value > 100 : value > config.amount) ? 'Enter a valid fee from 0 to the loan amount (or 100%).' : ''
  const date = config.firstEmiDate && !parseDate(config.firstEmiDate) ? 'Enter a valid first EMI date.' : ''
  return { fee, date }
}
export function parseSharedConfig(query: URLSearchParams): LoanConfig | null {
  const keys = ['amount', 'annualRate', 'months', 'feeValue', 'feeType', 'firstEmiDate']
  if (Array.from(query.keys()).some(key => !keys.includes(key) || query.getAll(key).length !== 1)) return null
  if (!['amount', 'annualRate', 'months'].every(key => query.has(key))) return null
  const decimal = /^\d+(?:\.\d+)?$/
  for (const key of ['amount', 'annualRate', 'months', 'feeValue']) {
    const value = query.get(key)
    if (value !== null && !decimal.test(value)) return null
  }
  const feeType = query.get('feeType')
  if (feeType !== null && feeType !== 'fixed' && feeType !== 'percent') return null
  const config: LoanConfig = { amount: Number(query.get('amount')), annualRate: Number(query.get('annualRate')), months: Number(query.get('months')), feeValue: Number(query.get('feeValue') ?? 0), feeType: feeType === 'percent' ? 'percent' : 'fixed', firstEmiDate: query.get('firstEmiDate') || undefined }
  return Object.values(validate(config)).some(Boolean) || Object.values(validateExtras(config)).some(Boolean) ? null : config
}
export function validate(config: LoanConfig): Record<'amount' | 'annualRate' | 'months', string> {
  const error = { amount: '', annualRate: '', months: '' }
  for (const key of Object.keys(error) as ('amount' | 'annualRate' | 'months')[]) {
    const value = config[key]
    const [min, max] = limits[key]
    if (!Number.isFinite(value)) error[key] = 'Enter a valid number.'
    else if (value < min || value > max) error[key] = `Enter a value from ${key === 'amount' ? money(min) + ' to ' + money(max) : min + ' to ' + max + (key === 'annualRate' ? '%' : ' months')}.`
    else if (key === 'months' && !Number.isInteger(value)) error[key] = 'Tenure must be a whole number of months.'
  }
  return error
}
export function calculate(config: LoanConfig, start = new Date(), prepayment?: PrepaymentPlan): LoanResult | null {
  if (Object.values(validate(config)).some(Boolean) || Object.values(validateExtras(config)).some(Boolean)) return null
  if (prepayment && ((prepayment.type !== 'once' && prepayment.type !== 'monthly') || !Number.isFinite(prepayment.amount) || prepayment.amount < 0 || !Number.isInteger(prepayment.startMonth) || prepayment.startMonth < 1 || prepayment.startMonth > config.months)) return null
  const { amount, annualRate, months } = config
  const r = annualRate / 1200
  const rawEmi = r === 0 ? amount / months : amount * r / (1 - Math.pow(1 + r, -months))
  if (!Number.isFinite(rawEmi)) return null
  const emi = round2(rawEmi)
  const first = config.firstEmiDate ? parseDate(config.firstEmiDate)! : paymentDate(new Date(start.getFullYear(), start.getMonth() + 1, 1), 0)
  let balance = round2(amount)
  const schedule: Payment[] = []
  for (let number = 1; number <= months; number++) {
    const opening = balance
    const interest = round2(opening * r)
    const principal = number === months ? opening : Math.min(opening, Math.max(0, round2(emi - interest)))
    const payment = round2(principal + interest)
    const desired = prepayment && number >= prepayment.startMonth && (prepayment.type === 'monthly' || number === prepayment.startMonth) ? prepayment.amount : 0
    const extra = Math.min(round2(opening - principal), round2(desired))
    balance = round2(opening - principal - extra)
    const date = paymentDate(first, number - 1)
    schedule.push({ number, date, opening, payment, principal, interest, prepayment: extra, balance })
    if (balance === 0) break
  }
  const total = round2(schedule.reduce((sum, row) => sum + row.payment + row.prepayment, 0))
  const fee = feeAmount(config)
  return { emi, principal: amount, interest: round2(total - amount), total, fee, borrowingCost: round2(total + fee), months: schedule.length, completion: schedule.at(-1)!.date, schedule }
}
export function scheduleCsv(result: LoanResult): string {
  const rows = [['Installment', 'Payment date', 'Opening balance', 'EMI payment', 'Principal', 'Interest', 'Prepayment', 'Remaining balance'], ...result.schedule.map(row => [String(row.number), `${row.date.getFullYear()}-${String(row.date.getMonth() + 1).padStart(2, '0')}-${String(row.date.getDate()).padStart(2, '0')}`, ...([row.opening, row.payment, row.principal, row.interest, row.prepayment, row.balance].map(value => value.toFixed(2)) )])]
  return '\uFEFF' + rows.map(row => row.join(',')).join('\r\n')
}
export function compareOffers(offers: LoanConfig[]) {
  return offers.slice(0, 3).map(config => ({ config, result: calculate(config) })).filter((item): item is { config: LoanConfig; result: LoanResult } => item.result !== null)
}
export function sensitivity(config: LoanConfig) {
  return [-2, -1, 0, 1, 2].map(change => {
    const rate = Math.max(0, Math.min(30, round2(config.annualRate + change)))
    return { rate, result: calculate({ ...config, annualRate: rate })! }
  })
}
