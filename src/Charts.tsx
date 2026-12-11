import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { moneyExact } from './finance'

const tickMoney = (value: number) => value === 0 ? '0' : `₹${(value / 100000).toFixed(0)}L`
const tooltipMoney = (value: number) => moneyExact(value)

export function RepaymentDonut({ principal, interest }: { principal: number; interest: number }) {
  const data = [{ name: 'Principal', value: principal, color: '#183e4d' }, { name: 'Interest', value: interest, color: '#c28750' }]
  return <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data} dataKey="value" innerRadius={63} outerRadius={82} stroke="none" startAngle={90} endAngle={-270}>{data.map(item => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip formatter={tooltipMoney} /></PieChart></ResponsiveContainer>
}

export function BalanceArea({ data }: { data: { label: string; balance: number }[] }) {
  return <ResponsiveContainer width="100%" height={210}><AreaChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}><CartesianGrid stroke="#e7eae7" vertical={false}/><XAxis dataKey="label" tick={{ fill: '#63717a', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={35}/><YAxis tickFormatter={tickMoney} width={48} tick={{ fill: '#63717a', fontSize: 11 }} tickLine={false} axisLine={false}/><Tooltip formatter={tooltipMoney}/><Area type="monotone" dataKey="balance" stroke="#315c64" strokeWidth={2.5} fill="none" name="Balance"/></AreaChart></ResponsiveContainer>
}

export interface YearlyPoint { year: string; principal: number; interest: number; balance: number }
export function YearlyBars({ data }: { data: YearlyPoint[] }) {
  return <ResponsiveContainer width="100%" height={240}><BarChart data={data}><CartesianGrid stroke="#e7eae7" vertical={false}/><XAxis dataKey="year" tick={{ fontSize: 11 }}/><YAxis tickFormatter={tickMoney} tick={{ fontSize: 11 }} width={48}/><Tooltip formatter={tooltipMoney}/><Legend/><Bar dataKey="principal" stackId="payments" fill="#183e4d" name="Principal"/><Bar dataKey="interest" stackId="payments" fill="#c28750" name="Interest"/></BarChart></ResponsiveContainer>
}
export function BalanceLine({ data, amount }: { data: YearlyPoint[]; amount: number }) {
  return <ResponsiveContainer width="100%" height={240}><LineChart data={[{ year: 'Start', balance: amount }, ...data]}><CartesianGrid stroke="#e7eae7" vertical={false}/><XAxis dataKey="year" tick={{ fontSize: 11 }}/><YAxis tickFormatter={tickMoney} tick={{ fontSize: 11 }} width={48}/><Tooltip formatter={tooltipMoney}/><Line dataKey="balance" stroke="#315b64" strokeWidth={2} dot={false} name="Balance"/></LineChart></ResponsiveContainer>
}
