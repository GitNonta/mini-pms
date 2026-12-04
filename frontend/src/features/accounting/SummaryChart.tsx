import type { MonthPoint } from '../../api/types'
import { abbreviateNumber, decimalToNumber, monthLabel } from './accounting'

export type ChartTab = 'revenue' | 'occupancy' | 'bookings'

export const CHART_TABS: { key: ChartTab; label: string }[] = [
  { key: 'revenue', label: 'รายได้รับเงิน' },
  { key: 'occupancy', label: 'อัตราการเข้าพัก' },
  { key: 'bookings', label: 'จำนวนการจอง' },
]

const BAR_BLUE = '#2563eb'
const LINE_GREEN = '#2f7f5c'
const GRID = '#eae8e2'
const TICK = '#636866'

const W = 560
const H = 240
const PAD = { top: 14, right: 42, bottom: 26, left: 52 }
const IW = W - PAD.left - PAD.right
const IH = H - PAD.top - PAD.bottom

/** Money axis ticks (left, K-abbreviated) and occupancy ticks (right, %). */
const MONEY_TICKS = [0, 50_000, 100_000, 150_000, 200_000]
const OCC_TICKS = [0, 25, 50, 75, 100]

interface Props {
  months: MonthPoint[]
  tab: ChartTab
}

/**
 * Dual-axis summary chart drawn with inline SVG (no chart library), following the
 * accountant reference: blue bars for the active series, a green occupancy line,
 * money on the left axis and occupancy % on the right axis.
 */
export default function SummaryChart({ months, tab }: Props) {
  const revenueOf = (m: MonthPoint) => decimalToNumber(m.revenue) ?? 0
  const maxRevenue = Math.max(1, ...months.map(revenueOf))

  const barValue = (m: MonthPoint) => (tab === 'revenue' ? revenueOf(m) : tab === 'occupancy' ? m.occupancyPct : m.bookings)
  const barMax = tab === 'revenue' ? maxRevenue : tab === 'occupancy' ? 100 : Math.max(1, ...months.map((m) => m.bookings))

  const x = (i: number) => PAD.left + (IW / months.length) * (i + 0.5)
  const yBar = (v: number) => PAD.top + IH - (v / barMax) * IH
  const yOcc = (v: number) => PAD.top + IH - (v / 100) * IH

  const linePoints = months.map((m, i) => `${x(i)},${yOcc(m.occupancyPct)}`).join(' ')
  const barWidth = Math.min(36, (IW / Math.max(1, months.length)) * 0.5)

  return (
    <div className="px-4 pb-4">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`กราฟสรุปรายเดือน: ${CHART_TABS.find((t) => t.key === tab)?.label ?? ''}`}
      >
        {/* horizontal grid + the two axes' tick labels */}
        {MONEY_TICKS.map((t) => {
          const y = PAD.top + IH - (t / maxRevenue) * IH
          return (
            <g key={`m${t}`}>
              <line x1={PAD.left} x2={PAD.left + IW} y1={y} y2={y} stroke={GRID} strokeWidth={1} />
              <text x={PAD.left - 8} y={y + 3} textAnchor="end" fontSize={10} fill={TICK}>
                {t === 0 ? '0' : `${abbreviateNumber(t)}K`}
              </text>
            </g>
          )
        })}
        {OCC_TICKS.map((t) => {
          const y = yOcc(t)
          return (
            <text key={`o${t}`} x={PAD.left + IW + 8} y={y + 3} fontSize={10} fill={TICK}>
              {t}%
            </text>
          )
        })}
        {/* axis titles, as in the reference */}
        <text x={12} y={PAD.top + 4} fontSize={10} fill={TICK}>
          ยอดเงิน (บาท)
        </text>
        <text x={PAD.left + IW + 4} y={PAD.top + 4} fontSize={10} fill={TICK}>
          อัตราการเข้าพัก (%)
        </text>

        {/* bars for the active tab's series */}
        {months.map((m, i) => {
          const v = barValue(m)
          const y = yBar(v)
          const label =
            tab === 'revenue'
              ? abbreviateNumber(Math.round(v / 1000) * 1000)
              : tab === 'occupancy'
                ? `${Math.round(v * 10) / 10}%`
                : `${Math.round(v)}`
          return (
            <g key={m.month}>
              <rect x={x(i) - barWidth / 2} y={y} width={barWidth} height={Math.max(0, PAD.top + IH - y)} fill={BAR_BLUE} rx={3} />
              <text x={x(i)} y={y - 5} textAnchor="middle" fontSize={10} fontWeight={600} fill={BAR_BLUE}>
                {v > 0 ? label : ''}
              </text>
              <text x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill={TICK}>
                {monthLabel(m.month)}
              </text>
            </g>
          )
        })}

        {/* green occupancy line on the right axis */}
        <polyline points={linePoints} fill="none" stroke={LINE_GREEN} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {months.map((m, i) => (
          <circle key={`p${m.month}`} cx={x(i)} cy={yOcc(m.occupancyPct)} r={3} fill={LINE_GREEN} />
        ))}
      </svg>
    </div>
  )
}
