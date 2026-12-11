import { Fragment, lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { ArrowDownToLine, Check, ChevronDown, Copy, RotateCcw, Share2, Printer, Save } from 'lucide-react'
import { calculate, DEFAULT_CONFIG, limits, money, moneyExact, monthLabel, parseSharedConfig, scheduleCsv, validate, validateExtras, type LoanConfig, type LoanResult } from './finance'
const RepaymentDonut = lazy(() => import('./Charts').then(module => ({ default: module.RepaymentDonut })))
const BalanceArea = lazy(() => import('./Charts').then(module => ({ default: module.BalanceArea })))
const Prepayment = lazy(() => import('./Advanced').then(module => ({ default: module.Prepayment })))
const OfferComparison = lazy(() => import('./Advanced').then(module => ({ default: module.OfferComparison })))
const Insights = lazy(() => import('./Advanced').then(module => ({ default: module.Insights })))

type Field = 'amount' | 'annualRate' | 'months'
type Unit = 'years' | 'months'
const plainDecimal = /^\d+(?:\.\d+)?$/
const indianAmount = /^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.\d+)?$/
const storageKey = 'loan-emi-config-v1'
const historyKey = 'loan-emi-history-v1'
interface SavedCalculation { name: string; savedAt: string; config: LoanConfig }
function storedHistory(): SavedCalculation[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(historyKey) || '[]')
    if (!Array.isArray(entries)) return []
    return entries.filter((item): item is SavedCalculation => item && typeof item.name === 'string' && typeof item.savedAt === 'string' && Number.isFinite(Date.parse(item.savedAt)) && item.config && !Object.values(validate(item.config)).some(Boolean) && !Object.values(validateExtras(item.config)).some(Boolean)).slice(0, 10)
  } catch { return [] }
}
function shareConfig(config: LoanConfig): string {
  const url = new URL(window.location.href)
  url.search = ''
  for (const [key, value] of Object.entries(config)) if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
  return url.toString()
}
const presets = [
  { label: 'Home loan', rate: 8.5 }, { label: 'Personal loan', rate: 11.5 },
  { label: 'Car loan', rate: 9 }, { label: 'Custom loan', rate: null },
] as const
function storedConfig(): LoanConfig {
  try {
    const query = new URLSearchParams(window.location.search)
    const shared = parseSharedConfig(query)
    if (shared) return shared
    const parsed = JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (parsed && !Object.values(validate(parsed)).some(Boolean) && !Object.values(validateExtras(parsed)).some(Boolean)) return parsed
  } catch { /* Ignore invalid saved state. */ }
  return DEFAULT_CONFIG
}
function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = filename; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function summaryText(result: LoanResult, config: LoanConfig) {
  return `Loan EMI estimate\nLoan amount: ${moneyExact(config.amount)}\nAnnual interest rate: ${config.annualRate}%\nTenure: ${config.months} months\nFirst EMI: ${result.schedule[0].date.toLocaleDateString('en-IN')}\nMonthly EMI: ${moneyExact(result.emi)}\nTotal interest: ${moneyExact(result.interest)}\nLoan repayment: ${moneyExact(result.total)}\nProcessing fee: ${moneyExact(result.fee)}\nTotal borrowing cost: ${moneyExact(result.borrowingCost)}\nInstallments: ${result.months}\nEstimated completion: ${result.completion.toLocaleDateString('en-IN')}`
}
async function exportPdf(result: LoanResult, config: LoanConfig) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF()
  pdf.setFillColor(16, 39, 54); pdf.rect(0, 0, 210, 42, 'F')
  pdf.setTextColor(255, 255, 255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(20); pdf.text('Loan repayment summary', 18, 25)
  pdf.setTextColor(37, 51, 64); pdf.setFontSize(10); pdf.setFont('helvetica', 'normal')
  pdf.text(`Prepared ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'long' }).format(new Date())}`, 18, 52)
  pdf.setDrawColor(220, 226, 226); pdf.line(18, 60, 192, 60)
  const rows = [
    ['Loan amount', moneyExact(config.amount)], ['Annual interest rate', `${config.annualRate}%`],
    ['Loan tenure', `${config.months} months`], ['Monthly EMI', moneyExact(result.emi)],
    ['Total interest', moneyExact(result.interest)], ['Loan repayment', moneyExact(result.total)],
    ['Processing fee', moneyExact(result.fee)], ['Total borrowing cost', moneyExact(result.borrowingCost)],
    ['First EMI date', result.schedule[0].date.toLocaleDateString('en-IN')], ['Estimated completion', result.completion.toLocaleDateString('en-IN')],
  ]
  rows.forEach(([label, value], index) => {
    const y = 73 + index * 16
    pdf.setFont('helvetica', 'normal'); pdf.text(label, 18, y)
    pdf.setFont('helvetica', 'bold'); pdf.text(value.replace('₹', 'Rs. '), 192, y, { align: 'right' })
    pdf.setDrawColor(237, 240, 239); pdf.line(18, y + 5, 192, y + 5)
  })
  pdf.setFont('helvetica', 'normal'); pdf.setTextColor(96, 108, 114); pdf.setFontSize(9)
  pdf.text('Estimates use a fixed rate and monthly reducing balance. Processing fee is separate from EMI.', 18, 247, { maxWidth: 174 })
  pdf.text('Actual lender terms, additional charges and payment dates may differ.', 18, 254, { maxWidth: 174 })
  pdf.save('loan-repayment-summary.pdf')
}

interface ControlProps { field: Field; label: string; value: string; numeric: number; error: string; min: number; max: number; step: number; prefix?: string; suffix?: string; onChange: (field: Field, value: string) => void; onSlider: (field: Field, value: number) => void }
function LoanInput({ field, label, value, numeric, error, min, max, step, prefix, suffix, onChange, onSlider }: ControlProps) {
  const id = `input-${field}`
  const progress = Number.isFinite(numeric) ? Math.max(0, Math.min(100, (numeric - min) / (max - min) * 100)) : 0
  return <div className="control">
    <div className="control-heading"><label htmlFor={id}>{label}</label><span className="range-note">{field === 'amount' ? `${money(min)} – ${money(max)}` : field === 'annualRate' ? `${min}% – ${max}%` : `${min} – ${max}`}</span></div>
    <div className={`input-shell ${error ? 'has-error' : ''}`}>
      {prefix && <span aria-hidden="true">{prefix}</span>}
      <input id={id} inputMode="decimal" type="text" value={value} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} onChange={event => onChange(field, event.target.value)} />
      {suffix && <span aria-hidden="true">{suffix}</span>}
    </div>
    <input className="range" aria-label={`${label} slider`} type="range" min={min} max={max} step={step} value={Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : min} style={{ '--progress': `${progress}%` } as CSSProperties} onChange={event => onSlider(field, Number(event.target.value))} />
    {error && <p className="error" id={`${id}-error`} role="alert">{error}</p>}
  </div>
}
function Stat({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) { return <div className={`stat ${strong ? 'strong' : ''}`}><span>{label}</span><b>{value}</b></div> }
function Breakdown({ result }: { result: LoanResult }) {
  const data = [{ name: 'Principal', value: result.principal, color: '#183e4d' }, { name: 'Interest', value: result.interest, color: '#c28750' }]
  return <section className="breakdown" aria-label="Repayment composition">
    <h3>Repayment breakdown</h3>
    <div className="breakdown-body"><div className="donut" role="img" aria-label={`Principal ${money(result.principal)}, ${Math.round(result.principal / result.total * 100)} percent. Interest ${money(result.interest)}, ${Math.round(result.interest / result.total * 100)} percent.`}>
      <Suspense fallback={<span className="sr-only">Loading repayment chart</span>}><RepaymentDonut principal={result.principal} interest={result.interest}/></Suspense>
      <div className="donut-center"><span>Total repayment</span><b>{money(result.total)}</b></div>
    </div><div className="legend">{data.map(item => <div key={item.name}><span className="legend-dot" style={{ background: item.color }} /><div><span>{item.name}</span><b>{money(item.value)}</b><small>{(item.value / result.total * 100).toFixed(1)}% of total</small></div></div>)}</div></div>
  </section>
}
function Schedule({ result }: { result: LoanResult }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'yearly' | 'monthly'>('yearly')
  const [page, setPage] = useState(0)
  const [expandedYear, setExpandedYear] = useState<number | null>(null)
  const yearly = useMemo(() => {
    const groups: { year: number; opening: number; payment: number; principal: number; interest: number; balance: number; count: number }[] = []
    result.schedule.forEach(row => {
      const year = Math.ceil(row.number / 12)
      let group = groups.at(-1)
      if (!group || group.year !== year) { group = { year, opening: row.opening, payment: 0, principal: 0, interest: 0, balance: 0, count: 0 }; groups.push(group) }
      group.payment += row.payment; group.principal += row.principal; group.interest += row.interest; group.balance = row.balance; group.count++
    })
    return groups
  }, [result])
  const monthlyRows = result.schedule.slice(page * 12, page * 12 + 12)
  const chart = [{ label: 'Start', balance: result.principal }, ...result.schedule.filter((row) => row.number % 12 === 0 || row.number === result.months).map(row => ({ label: monthLabel(row.date), balance: row.balance }))]
  return <section className="schedule-section"><button className="schedule-trigger" aria-expanded={open} onClick={() => setOpen(!open)}><span><b>Repayment schedule</b><small>Explore how your balance reduces over time</small></span><ChevronDown size={20} className={open ? 'rotated' : ''} /></button>
    {open && <div className="schedule-content"><div className="schedule-toolbar"><div className="segmented" aria-label="Schedule view"><button className={mode === 'yearly' ? 'active' : ''} aria-pressed={mode === 'yearly'} onClick={() => setMode('yearly')}>Yearly</button><button className={mode === 'monthly' ? 'active' : ''} aria-pressed={mode === 'monthly'} onClick={() => setMode('monthly')}>Monthly</button></div><button className="text-button" onClick={() => download('loan-repayment-schedule.csv', new Blob([scheduleCsv(result)], { type: 'text/csv;charset=utf-8' }))}><ArrowDownToLine size={16} /> Download CSV</button></div>
      <div className="balance-chart"><h3>Outstanding balance</h3><p>Balance after each payment year</p><div role="img" aria-label={`Balance declines from ${money(result.principal)} to zero by ${monthLabel(result.completion)}`}><Suspense fallback={<p>Loading balance chart…</p>}><BalanceArea data={chart}/></Suspense></div></div>
      <div className="table-scroll"><table><caption className="sr-only">{mode === 'yearly' ? 'Yearly' : 'Monthly'} loan repayment schedule</caption><thead><tr><th scope="col">{mode === 'yearly' ? 'Year' : '# / Date'}</th><th scope="col">Opening</th><th scope="col">Payment</th><th scope="col">Principal</th><th scope="col">Interest</th><th scope="col">Balance</th></tr></thead><tbody>{mode === 'yearly' ? yearly.map(row => <Fragment key={row.year}><tr><th scope="row"><button className="year-toggle" aria-expanded={expandedYear === row.year} onClick={() => setExpandedYear(expandedYear === row.year ? null : row.year)}>Year {row.year} <ChevronDown size={13}/></button><small>{row.count} payments</small></th><td>{moneyExact(row.opening)}</td><td>{moneyExact(row.payment)}</td><td>{moneyExact(row.principal)}</td><td>{moneyExact(row.interest)}</td><td>{moneyExact(row.balance)}</td></tr>{expandedYear === row.year && result.schedule.slice((row.year - 1) * 12, row.year * 12).map(payment => <tr className="subrow" key={payment.number}><th scope="row">#{payment.number}<small>{payment.date.toLocaleDateString('en-IN')}</small></th><td>{moneyExact(payment.opening)}</td><td>{moneyExact(payment.payment)}</td><td>{moneyExact(payment.principal)}</td><td>{moneyExact(payment.interest)}</td><td>{moneyExact(payment.balance)}</td></tr>)}</Fragment>) : monthlyRows.map(row => <tr key={row.number}><th scope="row">{row.number}<small>{row.date.toLocaleDateString('en-IN')}</small></th><td>{moneyExact(row.opening)}</td><td>{moneyExact(row.payment)}</td><td>{moneyExact(row.principal)}</td><td>{moneyExact(row.interest)}</td><td>{moneyExact(row.balance)}</td></tr>)}</tbody></table></div>
      {mode === 'monthly' && <div className="pagination"><span>Showing {page * 12 + 1}–{Math.min((page + 1) * 12, result.months)} of {result.months}</span><div><button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><button disabled={(page + 1) * 12 >= result.months} onClick={() => setPage(page + 1)}>Next</button></div></div>}
    </div>}
  </section>
}
export function LoanCalculator() {
  const [initial] = useState(storedConfig)
  const [raw, setRaw] = useState<Record<Field, string>>({ amount: String(initial.amount), annualRate: String(initial.annualRate), months: String(initial.months / 12) })
  const [unit, setUnit] = useState<Unit>('years')
  const [loanType, setLoanType] = useState('Custom loan')
  const [copied, setCopied] = useState(false)
  const [activeTab, setActiveTab] = useState<'schedule' | 'prepayment' | 'compare' | 'insights' | 'saved'>('schedule')
  const [feeValue, setFeeValue] = useState(String(initial.feeValue ?? 0))
  const [feeType, setFeeType] = useState<'fixed' | 'percent'>(initial.feeType ?? 'fixed')
  const [firstEmiDate, setFirstEmiDate] = useState(initial.firstEmiDate ?? '')
  const [saved, setSaved] = useState<SavedCalculation[]>(storedHistory)
  const [actionMessage, setActionMessage] = useState('')
  const parsed = useMemo(() => ({ amount: Number(raw.amount.replaceAll(',', '')), annualRate: Number(raw.annualRate), months: unit === 'years' ? Number(raw.months) * 12 : Number(raw.months), feeValue: Number(feeValue), feeType, firstEmiDate: firstEmiDate || undefined }), [raw, unit, feeValue, feeType, firstEmiDate])
  const errors = useMemo(() => {
    const result = validate(parsed)
    for (const key of Object.keys(raw) as Field[]) if (!(key === 'amount' ? indianAmount : plainDecimal).test(raw[key].trim()) || !Number.isFinite(Number(raw[key].replaceAll(',', '')))) result[key] = 'Enter a valid number.'
    return result
  }, [parsed, raw])
  const result = useMemo(() => Object.values(errors).some(Boolean) ? null : calculate(parsed), [parsed, errors])
  const extraErrors = validateExtras(parsed)
  const validResult = !feeValue.trim() || Object.values(extraErrors).some(Boolean) ? null : result
  useEffect(() => { if (validResult) localStorage.setItem(storageKey, JSON.stringify(parsed)) }, [parsed, validResult])
  const setField = (field: Field, value: string) => { setRaw(previous => ({ ...previous, [field]: value })); if (field === 'annualRate') setLoanType('Custom loan') }
  const setSlider = (field: Field, value: number) => setField(field, String(value))
  const reset = () => { setRaw({ amount: String(DEFAULT_CONFIG.amount), annualRate: String(DEFAULT_CONFIG.annualRate), months: String(DEFAULT_CONFIG.months / 12) }); setUnit('years'); setLoanType('Custom loan'); setFeeValue('0'); setFeeType('fixed'); setFirstEmiDate('') }
  const selectPreset = (label: string, rate: number | null) => { setLoanType(label); if (rate !== null) setRaw(previous => ({ ...previous, annualRate: String(rate) })) }
  const switchUnit = (next: Unit) => {
    if (next === unit) return
    const current = Number(raw.months)
    setRaw(previous => ({ ...previous, months: raw.months.trim() !== '' && Number.isFinite(current) ? String(next === 'years' ? current / 12 : current * 12) : raw.months }))
    setUnit(next)
  }
  const copy = async () => { if (!result) return; try { await navigator.clipboard.writeText(summaryText(result, parsed)); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setCopied(false) } }
  const save = () => { if (!validResult) return; const next = [{ name: `Loan ${money(parsed.amount)} · ${parsed.annualRate}%`, savedAt: new Date().toISOString(), config: parsed }, ...saved].slice(0, 10); setSaved(next); localStorage.setItem(historyKey, JSON.stringify(next)); setActionMessage('Calculation saved') }
  const restore = (config: LoanConfig) => { setRaw({ amount: String(config.amount), annualRate: String(config.annualRate), months: String(config.months / 12) }); setUnit('years'); setFeeValue(String(config.feeValue ?? 0)); setFeeType(config.feeType ?? 'fixed'); setFirstEmiDate(config.firstEmiDate ?? ''); setActiveTab('schedule'); setActionMessage('Calculation restored') }
  const removeSaved = (index: number) => { const next = saved.filter((_, i) => i !== index); setSaved(next); localStorage.setItem(historyKey, JSON.stringify(next)) }
  const share = async () => { if (!validResult) return; try { await navigator.clipboard.writeText(shareConfig(parsed)); setActionMessage('Share link copied') } catch { setActionMessage('Could not copy link. Check clipboard access.') } }
  const tabOrder = ['schedule', 'prepayment', 'compare', 'insights', 'saved'] as const
  const tabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, key: typeof tabOrder[number]) => {
    const current = tabOrder.indexOf(key)
    const next = event.key === 'ArrowRight' ? (current + 1) % tabOrder.length : event.key === 'ArrowLeft' ? (current + tabOrder.length - 1) % tabOrder.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabOrder.length - 1 : -1
    if (next < 0) return
    event.preventDefault()
    setActiveTab(tabOrder[next])
    document.getElementById(`tab-${tabOrder[next]}`)?.focus()
  }
  return <div className="app"><header className="site-header"><div className="brand"><span className="brand-mark">₹</span><span>EMI<span className="brand-light">wise</span></span></div><span className="header-caption">Loan planning, made clear</span></header>
    <main className="container"><div className="page-intro"><div><h1>Loan EMI calculator</h1><p>Plan your monthly payments with a clear view of the full loan cost.</p></div><button className="reset-button" onClick={reset}><RotateCcw size={16}/> Reset</button></div>
      <div className="main-grid"><section className="panel inputs-panel" aria-labelledby="config-title"><div className="panel-heading"><div><h2 id="config-title">Your loan details</h2></div><p>Adjust the values to see your estimate update instantly.</p></div>
        <div className="form-content"><div className="preset-block"><label htmlFor="loan-type">Loan type</label><div className="select-wrap"><select id="loan-type" value={loanType} onChange={event => { const preset = presets.find(item => item.label === event.target.value)!; selectPreset(preset.label, preset.rate) }}>{presets.map(item => <option key={item.label}>{item.label}</option>)}</select><ChevronDown size={17} aria-hidden="true"/></div><p>Illustrative rate presets. Edit the rate to match your lender’s offer.</p></div>
          <LoanInput field="amount" label="Loan amount" value={raw.amount} numeric={parsed.amount} error={errors.amount} min={limits.amount[0]} max={limits.amount[1]} step={10000} prefix="₹" onChange={setField} onSlider={setSlider}/>
          <LoanInput field="annualRate" label="Annual interest rate" value={raw.annualRate} numeric={parsed.annualRate} error={errors.annualRate} min={0} max={30} step={0.1} suffix="% p.a." onChange={setField} onSlider={setSlider}/>
          <div className="tenure-header"><label htmlFor="input-months">Loan tenure</label><div className="segmented" aria-label="Tenure unit"><button aria-pressed={unit === 'years'} className={unit === 'years' ? 'active' : ''} onClick={() => switchUnit('years')}>Years</button><button aria-pressed={unit === 'months'} className={unit === 'months' ? 'active' : ''} onClick={() => switchUnit('months')}>Months</button></div></div>
          <LoanInput field="months" label="Loan tenure" value={raw.months} numeric={unit === 'years' ? parsed.months / 12 : parsed.months} error={errors.months} min={unit === 'years' ? 1 / 12 : 1} max={unit === 'years' ? 30 : 360} step={unit === 'years' ? 1 / 12 : 1} suffix={unit} onChange={setField} onSlider={setSlider}/>
          <p className="tenure-note">{!errors.months && `${parsed.months} monthly installments`}</p>
          <div className="additional-config"><h3>Additional costs & dates</h3><div className="advanced-form"><label className="advanced-field"><span>Processing fee</span><input type="number" inputMode="decimal" min="0" max={feeType === 'percent' ? 100 : parsed.amount} value={feeValue} aria-invalid={!!extraErrors.fee || !feeValue.trim()} onChange={event => setFeeValue(event.target.value)}/></label><label className="advanced-field"><span>Fee type</span><select value={feeType} onChange={event => setFeeType(event.target.value as 'fixed' | 'percent')}><option value="fixed">₹ fixed</option><option value="percent">% of loan</option></select></label></div>{(!feeValue.trim() || extraErrors.fee) && <p className="error" role="alert">{extraErrors.fee || 'Enter a processing fee or 0.'}</p>}<label className="advanced-field date-field"><span>First EMI date <small>(optional)</small></span><input type="date" value={firstEmiDate} aria-invalid={!!extraErrors.date} onChange={event => setFirstEmiDate(event.target.value)}/></label>{extraErrors.date && <p className="error" role="alert">{extraErrors.date}</p>}<p className="tenure-note">Fees are added to borrowing cost, not to your EMI or loan balance.</p></div>
        </div>
      </section>
      <section className="panel results-panel" aria-labelledby="results-title"><div className="panel-heading"><div><h2 id="results-title">Repayment overview</h2></div></div>
        {validResult ? <><div className="result-content"><div className="emi-highlight"><span>Estimated monthly EMI</span><strong>{moneyExact(validResult.emi)}</strong><p>per month for {validResult.months} installments</p></div><div className="stats-grid"><Stat label="Principal amount" value={money(validResult.principal)}/><Stat label="Total interest" value={money(validResult.interest)}/><Stat label="Loan repayment" value={money(validResult.total)}/><Stat label="Processing fee" value={money(validResult.fee)}/><Stat label="Total borrowing cost" value={money(validResult.borrowingCost)} strong/><Stat label="Completion date" value={validResult.completion.toLocaleDateString('en-IN')}/></div><Breakdown result={validResult}/></div><div className="result-actions"><button onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied' : 'Copy summary'}</button><button onClick={() => exportPdf(validResult, parsed)}><ArrowDownToLine size={16}/> Download PDF</button></div></> : <div className="empty-state" role="status">Enter valid loan details to see your repayment estimate.</div>}
      </section></div>
      {validResult && <section className="advanced-panel"><div className="feature-tabs" role="tablist" aria-label="Loan tools">{([['schedule','Schedule'],['prepayment','Prepayment'],['compare','Compare offers'],['insights','Insights'],['saved','Saved']] as const).map(([key,label]) => <button key={key} role="tab" tabIndex={activeTab === key ? 0 : -1} onKeyDown={event => tabKeyDown(event, key)} aria-selected={activeTab === key} id={`tab-${key}`} aria-controls={`panel-${key}`} className={activeTab === key ? 'active' : ''} onClick={() => setActiveTab(key)}>{label}</button>)}</div><div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}><Suspense fallback={<div className="feature-content" role="status">Loading tool…</div>}>{activeTab === 'schedule' && <Schedule result={validResult}/>} {activeTab === 'prepayment' && <Prepayment config={parsed} original={validResult}/>} {activeTab === 'compare' && <OfferComparison config={parsed}/>} {activeTab === 'insights' && <Insights config={parsed} result={validResult}/>} {activeTab === 'saved' && <div className="feature-content"><div className="feature-intro"><h2>Saved calculations</h2><p>Keep up to ten calculations on this device. Saved data stays in this browser.</p></div><button className="primary-button" onClick={save}><Save size={16}/> Save current calculation</button>{saved.length === 0 ? <p className="empty-state">No saved calculations yet.</p> : <ul className="saved-list">{saved.map((item,index) => <li key={`${item.savedAt}-${index}`}><div><b>{item.name}</b><small>{new Date(item.savedAt).toLocaleString('en-IN')} · {item.config.months} months</small></div><div><button onClick={() => restore(item.config)}>Load</button><button onClick={() => removeSaved(index)}>Delete</button></div></li>)}</ul>}</div>}</Suspense></div></section>}
      {validResult && <div className="utility-bar"><button onClick={share}><Share2 size={16}/> Copy share link</button><button onClick={() => window.print()}><Printer size={16}/> Print</button></div>}<span className="sr-only" role="status" aria-live="polite">{actionMessage}</span>
      <section className="method"><h2>How is EMI calculated?</h2><p>EMI is a fixed monthly payment calculated on the reducing loan balance. We use <strong>EMI = P × r × (1 + r)ⁿ / ((1 + r)ⁿ − 1)</strong>, where P is the loan amount, r is the monthly interest rate, and n is the number of months. For a 0% loan, EMI is simply the amount divided by the number of months. Payments are rounded to paise, and the final payment is adjusted to clear the balance.</p></section>
      <footer>These calculations are estimates for planning. Actual lender rates, fees, payment dates, and terms may differ.</footer>
    </main><span className="sr-only" aria-live="polite">{result ? `Monthly EMI ${moneyExact(result.emi)}` : 'Please correct the loan inputs'}</span></div>
}



