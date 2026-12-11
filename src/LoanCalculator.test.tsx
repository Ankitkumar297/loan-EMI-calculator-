import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LoanCalculator } from './LoanCalculator'

const pdfSave = vi.hoisted(() => vi.fn())
vi.mock('jspdf', () => ({ jsPDF: class {
  setFillColor() {} rect() {} setTextColor() {} setFont() {} setFontSize() {}
  text() {} setDrawColor() {} line() {} save(name: string) { pdfSave(name) }
} }))

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null, Tooltip: () => null,
  AreaChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Area: () => null, CartesianGrid: () => null, XAxis: () => null, YAxis: () => null,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, Bar: () => null,
  LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, Line: () => null, Legend: () => null,
}))

beforeEach(() => { localStorage.clear(); window.history.replaceState({}, '', '/'); pdfSave.mockClear() })
describe('calculator interface', () => {
  it('synchronizes the amount slider and field and resets values', () => {
    render(<LoanCalculator />)
    const amount = screen.getByLabelText('Loan amount', { selector: 'input[type="text"]' }) as HTMLInputElement
    const slider = screen.getByLabelText('Loan amount slider') as HTMLInputElement
    fireEvent.change(slider, { target: { value: '2000000' } })
    expect(amount.value).toBe('2000000')
    fireEvent.change(amount, { target: { value: '3000000' } })
    expect(slider.value).toBe('3000000')
    fireEvent.click(screen.getByRole('button', { name: /reset/i }))
    expect(amount.value).toBe('1000000')
  })
  it('preserves tenure when switching units and hides invalid results', () => {
    render(<LoanCalculator />)
    const tenure = screen.getByLabelText('Loan tenure', { selector: 'input[type="text"]' }) as HTMLInputElement
    expect(tenure.value).toBe('5')
    fireEvent.click(screen.getByRole('button', { name: 'Months' }))
    expect(tenure.value).toBe('60')
    fireEvent.change(tenure, { target: { value: '' } })
    expect(screen.getByText('Enter a valid number.')).toBeInTheDocument()
    expect(screen.getByText(/Enter valid loan details/)).toBeInTheDocument()
  })
  it('restores a saved valid configuration', () => {
    localStorage.setItem('loan-emi-config-v1', JSON.stringify({ amount: 250000, annualRate: 7.5, months: 24 }))
    render(<LoanCalculator />)
    expect((screen.getByLabelText('Loan amount', { selector: 'input[type="text"]' }) as HTMLInputElement).value).toBe('250000')
    expect((screen.getByLabelText('Loan tenure', { selector: 'input[type="text"]' }) as HTMLInputElement).value).toBe('2')
  })
  it('shows fee-inclusive borrowing cost and prepayment savings', async () => {
    render(<LoanCalculator />)
    fireEvent.change(screen.getByLabelText('Processing fee'), { target: { value: '1000' } })
    expect(screen.getByText('Total borrowing cost')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Prepayment' }))
    expect(await screen.findByText('Interest saved')).toBeInTheDocument()
    expect(screen.getByText('Revised completion')).toBeInTheDocument()
  })
  it('saves and restores a calculation', () => {
    render(<LoanCalculator />)
    fireEvent.click(screen.getByRole('tab', { name: 'Saved' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save current calculation' }))
    expect(screen.getByText(/Loan ₹10,00,000/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load' }))
    expect(screen.getByRole('tab', { name: 'Schedule' })).toHaveAttribute('aria-selected', 'true')
  })
  it('copies a summary and a shareable parameter URL', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    render(<LoanCalculator />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy summary' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Monthly EMI:')))
    fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('amount=1000000')))
    expect(writeText.mock.calls.at(-1)![0]).not.toContain('name=')
  })
  it('downloads PDF and CSV and switches schedule views', async () => {
    const createObjectURL = vi.fn(() => 'blob:test')
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<LoanCalculator />)
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
    await waitFor(() => expect(pdfSave).toHaveBeenCalledWith('loan-repayment-summary.pdf'))
    fireEvent.click(screen.getByRole('button', { name: /Repayment schedule/i }))
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))
    expect(createObjectURL).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Monthly' }))
    expect(screen.getByText(/Showing 1/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText(/Showing 13/)).toBeInTheDocument()
    click.mockRestore()
  })
  it('supports tab keys and saved deletion', () => {
    render(<LoanCalculator />)
    const schedule = screen.getByRole('tab', { name: 'Schedule' })
    schedule.focus()
    fireEvent.keyDown(schedule, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Prepayment' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Saved' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save current calculation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('No saved calculations yet.')).toBeInTheDocument()
  })
  it('rejects malformed URL input and restores valid shared parameters', () => {
    window.history.replaceState({}, '', '/?amount=0x10&annualRate=8&months=12')
    const first = render(<LoanCalculator />)
    expect((screen.getByLabelText('Loan amount', { selector: 'input[type="text"]' }) as HTMLInputElement).value).toBe('1000000')
    first.unmount()
    window.history.replaceState({}, '', '/?amount=250000&annualRate=7.5&months=24')
    render(<LoanCalculator />)
    expect((screen.getByLabelText('Loan amount', { selector: 'input[type="text"]' }) as HTMLInputElement).value).toBe('250000')
  })
})
