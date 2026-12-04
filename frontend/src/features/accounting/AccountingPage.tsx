import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  accountingKeys,
  fetchAllReservations,
  fetchPayments,
  queryKeys,
  useAccountingDue,
  useAccountingSummary,
  useHousekeepingRooms,
} from '../../api/queries'
import type { Payment } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import { CheckIcon, ClockIcon, DownloadIcon, WalletIcon } from '../../components/icons'
import { ErrorState } from '../../components/states'
import { addDays, todayAtHotel } from '../../lib/date'
import { formatTHB } from '../../lib/money'
import { deltaPct, downloadPaymentsCsv, formatThaiBuddhistShort, periodRange, previousRange, type PeriodDays } from './accounting'
import ReceiptsTable from './ReceiptsTable'
import NotificationsCard from './NotificationsCard'
import PaymentPanel from './PaymentPanel'
import SummaryChart, { CHART_TABS, type ChartTab } from './SummaryChart'

const PERIODS: PeriodDays[] = [7, 30, 90]
const ROOMS = 30

/** Room-nights inside the window from non-cancelled reservations, clamped to [from, to]. */
export function roomNights(reservations: { checkIn: string; checkOut: string; status: string }[], from: string, to: string): number {
  const fromMs = Date.parse(`${from}T00:00:00Z`)
  const toMs = Date.parse(`${to}T00:00:00Z`)
  let nights = 0
  for (const r of reservations) {
    if (r.status === 'CANCELLED') continue
    const inMs = Date.parse(`${r.checkIn}T00:00:00Z`)
    const outMs = Date.parse(`${r.checkOut}T00:00:00Z`)
    const start = Math.max(inMs, fromMs)
    const end = Math.min(outMs, toMs)
    if (end > start) nights += Math.round((end - start) / 86_400_000)
  }
  return nights
}

function DeltaChip({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <span className="text-[11px] text-ink-mute">{label}</span>
  const up = value >= 0
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${up ? 'text-ok' : 'text-danger'}`}>
      <span aria-hidden="true">{up ? '↑' : '↓'}</span>
      <span className="sr-only">{up ? 'เพิ่มขึ้น' : 'ลดลง'}</span>
      <span className="tabular-nums">
        {up ? '+' : ''}
        {value}%
      </span>
      <span className="font-normal text-ink-mute">{label}</span>
    </span>
  )
}

function Kpi({ icon, tint, label, value, chip }: { icon: ReactNode; tint: string; label: string; value: string; chip: ReactNode }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={`grid size-12 shrink-0 place-items-center rounded-xl border ${tint}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] text-ink-soft">{label}</span>
        <span className="block text-[24px] font-semibold leading-tight tracking-tight tabular-nums">{value}</span>
        <span className="mt-0.5 block min-h-4">{chip}</span>
      </span>
    </div>
  )
}

/** Reservations overlapping a window, fetched once per range (no polling on this page). */
function useReservationsBetween(from: string, to: string) {
  return useQuery({ queryKey: queryKeys.reservations({ from, to }), queryFn: () => fetchAllReservations({ from, to }) })
}

export default function AccountingPage() {
  const client = useQueryClient()
  const [period, setPeriod] = useState<PeriodDays>(7)
  const [chartTab, setChartTab] = useState<ChartTab>('revenue')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [toast, setToast] = useState('')

  const today = todayAtHotel()
  const { from, to } = periodRange(period, today)
  const { prevFrom, prevTo } = previousRange(from, to)
  const weekFrom = addDays(today, -6)

  const summary = useAccountingSummary(from, to)
  const due = useAccountingDue(today)
  const housekeeping = useHousekeepingRooms()
  const weekReservations = useReservationsBetween(weekFrom, today)

  const [showAllReceipts, setShowAllReceipts] = useState(false)
  const allPayments = useQuery({
    queryKey: accountingKeys.payments({ from, to, page: 1, pageSize: 100 }),
    queryFn: () => fetchPayments({ from, to, page: 1, pageSize: 100 }),
    enabled: showAllReceipts,
  })
  const receiptRows = useMemo(() => {
    const source = showAllReceipts ? allPayments.data?.data : summary.data?.recent
    return source ? [...source].sort((a, b) => b.id - a.id) : undefined
  }, [showAllReceipts, allPayments.data, summary.data])
  const receiptsError = showAllReceipts ? allPayments.error : null

  const rows = due.data
  const dueIds = useMemo(() => new Set((due.data ?? []).map((r) => r.reservationId)), [due.data])
  const selected = (rows ?? []).find((r) => r.reservationId === selectedId) ?? null

  // The "ออกใบเสร็จ" candidate: the newest payment of the selected stay whose receipt is still unissued.
  const receiptCandidate = useMemo<Payment | null>(() => {
    if (!selected) return null
    const forReservation = (summary.data?.recent ?? []).filter((p) => p.reservationId === selected.reservationId)
    const newest = forReservation.sort((a, b) => b.id - a.id)[0]
    return newest && !newest.receiptIssued ? newest : null
  }, [summary.data, selected])

  const refresh = () => {
    void client.invalidateQueries({ queryKey: accountingKeys.due(today) })
    void client.invalidateQueries({ queryKey: accountingKeys.summary(from, to) })
    void client.invalidateQueries({ queryKey: ['payments'] })
  }

  const report = useMutation({
    mutationFn: async () => {
      const payments: Payment[] = []
      for (let page = 1; ; page += 1) {
        const res = await fetchPayments({ from, to, page, pageSize: 500 })
        payments.push(...res.data)
        if (page >= res.meta.totalPages) break
      }
      return payments
    },
    onSuccess: (payments) => downloadPaymentsCsv(payments, from, to),
  })

  const months = summary.data?.byMonth ?? []
  const totals = summary.data?.totals
  const deltas = summary.data?.deltas

  const nights = useMemo(
    () => (weekReservations.data ? roomNights(weekReservations.data, from, to) : null),
    [weekReservations.data, from, to],
  )
  const prevNights = useMemo(
    () => (weekReservations.data ? roomNights(weekReservations.data, prevFrom, prevTo) : null),
    [weekReservations.data, prevFrom, prevTo],
  )
  const nightsDelta = nights !== null && prevNights !== null ? deltaPct(nights, prevNights) : null
  const occupancy = nights !== null ? Math.round((nights / (ROOMS * period)) * 1000) / 10 : null
  const prevOccupancy = prevNights !== null ? Math.round((prevNights / (ROOMS * period)) * 1000) / 10 : null
  const occupancyDelta = occupancy !== null && prevOccupancy !== null ? deltaPct(occupancy, prevOccupancy) : null

  const periodLabel = `${period} วัน`
  const rangeLabel = `${formatThaiBuddhistShort(from)} – ${formatThaiBuddhistShort(to)}`

  const afterPaid = () => {
    setToast('บันทึกการชำระแล้ว')
    refresh()
  }
  const afterReceipt = (payment: Payment) => {
    setToast(payment.receiptNo ? `ออกใบเสร็จแล้ว ${payment.receiptNo}` : 'ออกใบเสร็จแล้ว')
    refresh()
  }
  return (
    <section aria-labelledby="acc-title">
      <PageHeader
        id="acc-title"
        title="รายงานรับชำระในเช็คอินวันนี้"
        subtitle="จัดการโอนเงิน รับชำระเงิน และออกใบเสร็จ"
        icon={<WalletIcon size={20} />}
        actions={
          <>
            <span className="chip cursor-default text-ink-soft" aria-label={`ช่วงวันที่ ${rangeLabel}`}>
              <ClockIcon size={13} className="text-ink-mute" />
              {rangeLabel}
            </span>
            <div role="tablist" aria-label="เลือกช่วงเวลา" className="flex items-center gap-1">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={period === p}
                  onClick={() => setPeriod(p)}
                  className={`h-8 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                    period === p
                      ? 'border-ink bg-ink text-white'
                      : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {p} วัน
                </button>
              ))}
            </div>
            <button type="button" onClick={() => report.mutate()} disabled={report.isPending} className="btn btn-quiet h-8 text-xs">
              <DownloadIcon size={14} />
              ดาวน์โหลดรายงาน
            </button>
          </>
        }
      />

      <div aria-live="polite" className="sr-only">
        {toast ? 'การทำรายการสำเร็จ' : ''}
      </div>

      {summary.error ? (
        <div className="card mb-3">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        </div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Kpi
              icon={<WalletIcon size={20} />}
              tint="border-info/20 bg-info-soft text-info"
              label={`รายได้รวม (${periodLabel})`}
              value={totals ? formatTHB(totals.collected) : '—'}
              chip={deltas ? <DeltaChip value={deltas.collectedPct} label={periodLabel} /> : null}
            />
            <Kpi
              icon={<BedGlyph />}
              tint="border-ok/20 bg-ok-soft text-ok"
              label="จำนวนการเข้าพัก"
              value={nights !== null ? `${nights} คืน` : '—'}
              chip={nightsDelta !== null ? <DeltaChip value={nightsDelta} label={periodLabel} /> : null}
            />
            <Kpi
              icon={<DocGlyph />}
              tint="border-warn/20 bg-warn-soft text-warn"
              label="ใบเสร็จออกแล้ว"
              value={totals ? `${totals.receiptsIssued} ใบ` : '—'}
              chip={deltas ? <DeltaChip value={deltas.receiptsPct} label={periodLabel} /> : null}
            />
            <Kpi
              icon={<BedGlyph />}
              tint="border-past-ink/20 bg-past text-past-ink"
              label="อัตราการเข้าพัก"
              value={occupancy !== null ? `${occupancy}%` : '—'}
              chip={occupancyDelta !== null ? <DeltaChip value={occupancyDelta} label={periodLabel} /> : null}
            />
          </div>

          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3">
              <ReceiptsTable
                rows={receiptRows}
                error={receiptsError}
                onRetry={() => void allPayments.refetch()}
                expanded={showAllReceipts}
                onToggleExpanded={() => setShowAllReceipts((v) => !v)}
                selectableIds={dueIds}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />

              <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <section aria-labelledby="acc-chart-title" className="card min-w-0">
                  <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                    <h2 id="acc-chart-title" className="text-sm font-semibold">
                      จางชางสรุป
                    </h2>
                    <a href="#acc-title" className="ml-auto text-xs font-medium text-brand-dark hover:underline">
                      ดูรายงานทั้งหมด →
                    </a>
                  </div>
                  <div role="tablist" aria-label="เลือกชุดข้อมูลกราฟ" className="flex gap-1 px-4 pt-3">
                    {CHART_TABS.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={chartTab === t.key}
                        onClick={() => setChartTab(t.key)}
                        className={`h-8 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                          chartTab === t.key
                            ? 'border-ink bg-ink text-white'
                            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {summary.error ? (
                    <p className="px-4 py-6 text-center text-[13px] text-ink-mute">โหลดข้อมูลกราฟไม่สำเร็จ</p>
                  ) : (
                    <SummaryChart months={months} tab={chartTab} />
                  )}
                </section>

                <NotificationsCard
                  housekeeping={housekeeping.data}
                  weekReservations={weekReservations.data}
                  due={rows}
                  latestPayment={summary.data?.recent[0] ?? null}
                />
              </div>
            </div>

            <PaymentPanel
              rows={rows}
              selected={selected}
              onSelect={(id) => setSelectedId(id ? Number(id) : null)}
              onPaid={afterPaid}
              onReceipt={afterReceipt}
              receiptCandidate={receiptCandidate}
            />
          </div>
        </>
      )}

      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-end sm:inset-x-auto sm:bottom-5 sm:right-5"
      >
        {toast && (
          <p
            role="status"
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-lg border border-ok/25 bg-ok-soft px-3.5 py-2.5 text-[13px] font-medium text-ok shadow-lift"
          >
            <CheckIcon size={15} className="shrink-0" />
            <span className="flex-1">{toast}</span>
          </p>
        )}
      </div>
    </section>
  )
}

function BedGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 19v-9m0 4h17m0 5v-6.5a2.5 2.5 0 0 0-2.5-2.5H9v5" />
      <circle cx="6.75" cy="10.5" r="1.75" />
    </svg>
  )
}

function DocGlyph() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 3.5h8L18.5 8v12.5h-12V3.5Z" />
      <path d="M9 12h6M9 15.5h6" />
    </svg>
  )
}
