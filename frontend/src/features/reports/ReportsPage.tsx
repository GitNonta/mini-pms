import { useState } from 'react'
import { useMonthlyReport } from '../../api/queries'
import type {
  MonthlyReport,
  MonthlyReportDay,
  MonthlyReportRoomType,
  MonthlyReportSummary,
  ReportMode,
} from '../../api/types'
import ChannelMixCard from '../../components/ChannelMixCard'
import PageHeader from '../../components/PageHeader'
import {
  BedIcon,
  BuildingIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  RefreshIcon,
  ReportIcon,
} from '../../components/icons'
import { ErrorState, LoadingState } from '../../components/states'
import { formatDate } from '../../lib/date'
import { formatTHB } from '../../lib/money'
import {
  currentMonthAtHotel,
  downloadMonthlyReportCsv,
  formatMonthTitle,
  isValidMonth,
  shiftMonth,
} from './reportCsv'

const THAI_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] as const

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value))
}

function getUtcDayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

function SummaryKpiGrid({
  summary,
  daysInMonth,
}: {
  summary: MonthlyReportSummary
  daysInMonth: number
}) {
  const barWidth = `${clampPct(summary.occupancyPct)}%`

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">อัตราการเข้าพัก (Occupancy)</p>
            <p className="mt-2 text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {summary.occupancyPct.toFixed(2)}%
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/15 bg-brand-soft text-brand-dark">
            <BedIcon size={20} />
          </span>
        </div>
        <div className="mt-3">
          <p className="text-xs leading-relaxed text-ink-soft">
            ขายได้ {summary.roomNightsSold.toLocaleString()} จาก{' '}
            {summary.capacityRoomNights.toLocaleString()} คืนห้อง ({summary.sellableRooms} ห้อง ×{' '}
            {daysInMonth} วัน)
          </p>
          <div
            role="progressbar"
            aria-label="อัตราการเข้าพักประจำเดือน"
            aria-valuenow={summary.occupancyPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-canvas"
          >
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: barWidth }}
            />
          </div>
        </div>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">รายได้ค่าห้องรวม</p>
            <p className="mt-2 truncate text-[26px] font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[28px]">
              {formatTHB(summary.revenue)}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-ok/15 bg-ok-soft text-ok">
            <BuildingIcon size={20} />
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          จาก {summary.reservationCount} รายการ · ยกเลิกในเดือนนี้ {summary.cancelledCount} รายการ
        </p>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">ราคาเฉลี่ยต่อคืน (ADR)</p>
            <p className="mt-2 truncate text-[26px] font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[28px]">
              {formatTHB(summary.adr)}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-info/15 bg-info-soft text-info">
            <CalendarIcon size={20} />
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          รายได้ค่าห้อง ÷ คืนห้องที่ขายได้
        </p>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">รายได้ต่อห้องพร้อมขาย (RevPAR)</p>
            <p className="mt-2 truncate text-[26px] font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[28px]">
              {formatTHB(summary.revpar)}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-warn/15 bg-warn-soft text-warn">
            <ReportIcon size={20} />
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          รายได้ค่าห้อง ÷ คืนห้องพร้อมขายทั้งหมด
        </p>
      </article>
    </div>
  )
}

function RoomTypeBreakdownCard({
  rows,
  summary,
}: {
  rows: MonthlyReportRoomType[]
  summary: MonthlyReportSummary
}) {
  return (
    <section aria-labelledby="report-roomtype-heading" className="card mt-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <h2 id="report-roomtype-heading" className="text-base font-semibold text-ink">
            สรุปแยกตามประเภทห้องพัก
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            เปรียบเทียบจำนวนคืนที่ขายได้ อัตราการเข้าพัก ราคาเฉลี่ยต่อคืน และรายได้ของแต่ละประเภทห้อง
          </p>
        </div>
        <span className="rounded-full border border-line bg-sheet px-2.5 py-1 text-xs font-medium text-ink-soft tabular-nums">
          {rows.length} ประเภทห้อง
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="table-quiet">
          <thead>
            <tr>
              <th scope="col">ประเภทห้อง</th>
              <th scope="col" className="!text-right">
                ราคาตั้งต้น
              </th>
              <th scope="col" className="!text-right">
                ห้องพร้อมขาย
              </th>
              <th scope="col" className="!text-right">
                คืนที่ขาย / คืนทั้งหมด
              </th>
              <th scope="col">Occupancy %</th>
              <th scope="col" className="!text-right">
                ADR
              </th>
              <th scope="col" className="!text-right">
                รายได้รวม
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((rt) => (
              <tr key={rt.code} className="hover:bg-sheet/60">
                <th scope="row" className="font-medium text-ink">
                  <div className="flex items-center gap-2">
                    <span>{rt.name}</span>
                    <span className="rounded-md border border-line bg-sheet px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-mute">
                      {rt.code}
                    </span>
                  </div>
                </th>
                <td className="text-right tabular-nums text-ink-soft">{formatTHB(rt.basePrice)}</td>
                <td className="text-right tabular-nums text-ink">{rt.sellableRooms}</td>
                <td className="text-right tabular-nums text-ink">
                  {rt.roomNightsSold.toLocaleString()} / {rt.capacityRoomNights.toLocaleString()}
                </td>
                <td>
                  <div className="flex min-w-[130px] items-center gap-2.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${clampPct(rt.occupancyPct)}%` }}
                      />
                    </div>
                    <span className="w-14 text-right text-xs font-medium tabular-nums text-ink">
                      {rt.occupancyPct.toFixed(2)}%
                    </span>
                  </div>
                </td>
                <td className="text-right tabular-nums text-ink">{formatTHB(rt.adr)}</td>
                <td className="text-right font-semibold tabular-nums text-ink">
                  {formatTHB(rt.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong bg-sheet font-semibold text-ink">
              <th scope="row" className="px-3 py-2.5 text-left">
                รวมทั้งโรงแรม
              </th>
              <td className="px-3 py-2.5 text-right text-ink-mute">—</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{summary.sellableRooms}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {summary.roomNightsSold.toLocaleString()} /{' '}
                {summary.capacityRoomNights.toLocaleString()}
              </td>
              <td className="px-3 py-2.5 tabular-nums">{summary.occupancyPct.toFixed(2)}%</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{formatTHB(summary.adr)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{formatTHB(summary.revenue)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

function DailyBreakdownCard({
  days,
  summary,
}: {
  days: MonthlyReportDay[]
  summary: MonthlyReportSummary
}) {
  const totalArrivals = days.reduce((acc, d) => acc + d.arrivals, 0)
  const totalDepartures = days.reduce((acc, d) => acc + d.departures, 0)

  return (
    <section aria-labelledby="report-daily-heading" className="card mt-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <h2 id="report-daily-heading" className="text-base font-semibold text-ink">
            แนวโน้มและรายละเอียดรายวัน
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            กราฟอัตราการเข้าพักรายวันตลอดทั้งเดือน พร้อมยอดเช็คอิน เช็คเอาท์ และรายได้แต่ละวัน
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-ink-soft">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-brand" />
            วันธรรมดา
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-brand-dark" />
            เสาร์–อาทิตย์
          </span>
        </div>
      </div>

      {/* Horizontal 28–31 bar chart visual strip */}
      <div className="border-b border-line bg-sheet/60 px-5 py-4">
        <div
          role="img"
          aria-label={`กราฟอัตราการเข้าพักรายวัน จำนวน ${days.length} วัน`}
          className="flex h-32 items-end gap-1 overflow-x-auto pb-1 pt-2"
        >
          {days.map((day) => {
            const dayNum = Number(day.date.slice(8, 10))
            const dow = getUtcDayOfWeek(day.date)
            const isWeekend = dow === 0 || dow === 6
            const heightPct = clampPct(day.occupancyPct)

            return (
              <div
                key={day.date}
                title={`${formatDate(day.date)} (${THAI_WEEKDAYS[dow]}): เข้าพัก ${day.occupiedRooms}/${day.sellableRooms} ห้อง (${day.occupancyPct.toFixed(2)}%) · รายได้ ${formatTHB(day.revenue)}`}
                className="group flex min-w-[18px] flex-1 flex-col items-center gap-1.5"
              >
                <div className="flex h-22 w-full items-end rounded-t-sm bg-canvas/80 px-0.5">
                  <div
                    className={`w-full rounded-t-sm transition-all duration-200 group-hover:opacity-85 ${
                      isWeekend ? 'bg-brand-dark' : 'bg-brand'
                    }`}
                    style={{
                      height: `${heightPct}%`,
                      minHeight: day.occupiedRooms > 0 ? '3px' : '0px',
                    }}
                  />
                </div>
                <span
                  className={`text-[10px] leading-none tabular-nums ${
                    isWeekend ? 'font-semibold text-brand-dark' : 'text-ink-mute'
                  }`}
                >
                  {dayNum}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Scrollable daily table */}
      <div className="max-h-[460px] overflow-auto">
        <table className="table-quiet">
          <thead className="sticky top-0 z-10">
            <tr>
              <th scope="col">วันที่</th>
              <th scope="col" className="!text-right">
                ห้องที่มีผู้เข้าพัก
              </th>
              <th scope="col">อัตราการเข้าพัก</th>
              <th scope="col" className="!text-right">
                เช็คอิน
              </th>
              <th scope="col" className="!text-right">
                เช็คเอาท์
              </th>
              <th scope="col" className="!text-right">
                รายได้รายวัน
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const dow = getUtcDayOfWeek(day.date)
              const isWeekend = dow === 0 || dow === 6

              return (
                <tr key={day.date} className="hover:bg-sheet/60">
                  <th scope="row" className="whitespace-nowrap font-medium text-ink">
                    <span>{formatDate(day.date)}</span>
                    <span
                      className={`ml-2 text-xs ${
                        isWeekend ? 'font-semibold text-brand-dark' : 'font-normal text-ink-mute'
                      }`}
                    >
                      {THAI_WEEKDAYS[dow]}
                    </span>
                  </th>
                  <td className="text-right tabular-nums text-ink">
                    {day.occupiedRooms} / {day.sellableRooms}
                  </td>
                  <td>
                    <div className="flex min-w-[130px] items-center gap-2.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas">
                        <div
                          className="h-full rounded-full bg-brand"
                          style={{ width: `${clampPct(day.occupancyPct)}%` }}
                        />
                      </div>
                      <span className="w-14 text-right text-xs font-medium tabular-nums text-ink">
                        {day.occupancyPct.toFixed(2)}%
                      </span>
                    </div>
                  </td>
                  <td className="text-right tabular-nums text-ink-soft">{day.arrivals}</td>
                  <td className="text-right tabular-nums text-ink-soft">{day.departures}</td>
                  <td className="text-right font-medium tabular-nums text-ink">
                    {formatTHB(day.revenue)}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-line-strong bg-sheet font-semibold text-ink">
              <th scope="row" className="px-3 py-2.5 text-left">
                รวมทั้งเดือน ({days.length} วัน)
              </th>
              <td className="px-3 py-2.5 text-right tabular-nums">
                {summary.roomNightsSold.toLocaleString()} /{' '}
                {summary.capacityRoomNights.toLocaleString()}
              </td>
              <td className="px-3 py-2.5 tabular-nums">{summary.occupancyPct.toFixed(2)}%</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{totalArrivals}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{totalDepartures}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{formatTHB(summary.revenue)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

export default function ReportsPage() {
  const thisMonth = currentMonthAtHotel()
  const [month, setMonth] = useState<string>(thisMonth)
  const [mode, setMode] = useState<ReportMode>('BOOKED')

  const activeMonth = isValidMonth(month) ? month : thisMonth
  const query = useMonthlyReport(activeMonth, mode)
  const report: MonthlyReport | undefined = query.data?.summary ? query.data : undefined

  const renderBody = () => {
    if (query.error) {
      return (
        <div className="card">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      )
    }

    if (!report) {
      return (
        <div className="card">
          <LoadingState label="กำลังคำนวณรายงานประจำเดือน" />
        </div>
      )
    }

    return (
      <>
        <SummaryKpiGrid summary={report.summary} daysInMonth={report.daysInMonth} />
        <RoomTypeBreakdownCard rows={report.byRoomType} summary={report.summary} />
        {report.bySource && (
          <ChannelMixCard
            id="report-source-heading"
            title="สรุปยอดแยกตามช่องทางการจอง"
            subtitle="เปรียบเทียบจำนวนการจอง คืนที่ขายได้ ราคาเฉลี่ยต่อคืน (ADR) และสัดส่วนรายได้ของแต่ละช่องทาง"
            primaryColumnLabel="รายได้รวม"
            totalAmount={report.summary.revenue}
            emptyMessage="ยังไม่มีรายได้จากช่องทางการจองในเดือนนี้"
            items={report.bySource.map((row) => ({
              source: row.source,
              count: row.reservationCount,
              countLabel: 'รายการ',
              primaryAmount: row.revenue,
              sharePct: row.revenueSharePct,
              secondaryText: `${row.roomNightsSold.toLocaleString()} คืน · ADR ${formatTHB(row.adr)}`,
            }))}
          />
        )}
        <DailyBreakdownCard days={report.daily} summary={report.summary} />
      </>
    )
  }

  return (
    <section aria-labelledby="reports-title">
      <PageHeader
        id="reports-title"
        title="รายงานอัตราการเข้าพักและรายได้"
        icon={<ReportIcon size={20} />}
        subtitle={`${formatMonthTitle(activeMonth)} · ${
          mode === 'BOOKED'
            ? 'นับตามการจองทั้งหมดที่ไม่ยกเลิก (Booked)'
            : 'นับเฉพาะรายการที่เช็คอิน/เช็คเอาท์จริง (Stayed)'
        } · ตัดแบ่งคืนข้ามเดือนอัตโนมัติ`}
        actions={
          <>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="เดือนก่อนหน้า"
                onClick={() => setMonth(shiftMonth(activeMonth, -1))}
                className="btn-icon size-9"
              >
                <ChevronLeftIcon size={15} />
              </button>
              <input
                type="month"
                aria-label="เลือกเดือน"
                value={activeMonth}
                onChange={(e) => {
                  if (isValidMonth(e.target.value)) {
                    setMonth(e.target.value)
                  }
                }}
                className="field h-9 w-auto text-sm tabular-nums"
              />
              <button
                type="button"
                aria-label="เดือนถัดไป"
                onClick={() => setMonth(shiftMonth(activeMonth, 1))}
                className="btn-icon size-9"
              >
                <ChevronRightIcon size={15} />
              </button>
              <button
                type="button"
                onClick={() => setMonth(thisMonth)}
                disabled={activeMonth === thisMonth}
                className="btn btn-quiet"
              >
                เดือนนี้
              </button>
            </div>

            <button
              type="button"
              aria-label="รีเฟรชรายงาน"
              title="รีเฟรชรายงาน"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className="btn-icon size-9"
            >
              <RefreshIcon size={15} className={query.isFetching ? 'animate-spin' : undefined} />
            </button>

            <button
              type="button"
              disabled={!report}
              onClick={() => report && downloadMonthlyReportCsv(report)}
              className="btn btn-primary"
            >
              <DownloadIcon size={15} />
              ดาวน์โหลด CSV
            </button>
          </>
        }
      />

      <div className="card mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink">นับยอดตาม:</span>
          <div role="group" aria-label="นิยามการคำนวณ" className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={mode === 'BOOKED'}
              onClick={() => setMode('BOOKED')}
              className={`chip ${mode === 'BOOKED' ? 'chip-on' : ''}`}
            >
              ตามการจอง (Booked)
            </button>
            <button
              type="button"
              aria-pressed={mode === 'STAYED'}
              onClick={() => setMode('STAYED')}
              className={`chip ${mode === 'STAYED' ? 'chip-on' : ''}`}
            >
              เข้าพักจริง (Stayed)
            </button>
          </div>
        </div>
      </div>

      {renderBody()}
    </section>
  )
}
