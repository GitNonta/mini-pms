import type { Payment } from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatDate, formatTimeAtHotel } from '../../lib/date'
import { formatTHB } from '../../lib/money'

interface Props {
  rows: Payment[] | undefined
  error: unknown
  onRetry: () => void
  expanded: boolean
  onToggleExpanded: () => void
  /** Reservations that can be opened in the payment panel (today's check-ins). */
  selectableIds: Set<number>
  selectedId: number | null
  onSelect: (reservationId: number) => void
}

/** Left card of the accounting page: receipts/payments of the chosen period (latest first). */
export default function ReceiptsTable({ rows, error, onRetry, expanded, onToggleExpanded, selectableIds, selectedId, onSelect }: Props) {
  return (
    <section aria-labelledby="acc-due-title" className="card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 id="acc-due-title" className="text-sm font-semibold">
          รายการใบเสร็จล่าสุด
        </h2>
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="ml-auto text-xs font-medium text-brand-dark hover:underline"
        >
          {expanded ? 'แสดงเฉพาะล่าสุด ↑' : 'ดูรายการทั้งหมด →'}
        </button>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : !rows ? (
        <LoadingState label="กำลังโหลดรายการ" />
      ) : rows.length === 0 ? (
        <EmptyState title="ยังไม่มีรายการ">เมื่อมีการรับชำระในช่วงเวลานี้ จะปรากฏในตารางนี้</EmptyState>
      ) : (
        <div className="max-h-[28rem] overflow-auto">
          <table className="table-quiet w-full">
            <caption className="sr-only">รายการใบเสร็จล่าสุด</caption>
            <thead>
              <tr>
                <th scope="col">เลขที่ใบเสร็จ</th>
                <th scope="col">วันที่ออก</th>
                <th scope="col">เอกสาร(แขก)</th>
                <th scope="col">เลขห้อง</th>
                <th scope="col" className="text-right">
                  ยอดเงิน
                </th>
                <th scope="col">สถานะ</th>
                <th scope="col" className="text-right">
                  การดำเนินการ
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const issued = row.receiptIssued
                const when = row.receiptIssuedAt ?? row.paidAt
                return (
                  <tr key={row.id} aria-selected={row.reservationId === selectedId}>
                    <th scope="row" className="whitespace-nowrap font-medium tabular-nums">
                      {row.receiptNo ?? row.paymentNo}
                    </th>
                    <td className="whitespace-nowrap">
                      <span className="block text-[13px]">{formatDate(when.slice(0, 10))}</span>
                      <span className="block text-[11px] text-ink-mute">{formatTimeAtHotel(when)} น.</span>
                    </td>
                    <td className="max-w-40 truncate text-[13px]">{row.guestName}</td>
                    <td className="tabular-nums">{row.roomNumber}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">{formatTHB(row.amount)}</td>
                    <td>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          issued ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'
                        }`}
                      >
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${issued ? 'bg-ok' : 'bg-warn'}`} />
                        {issued ? 'ออกใบเสร็จแล้ว' : 'รอออกใบเสร็จ'}
                      </span>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => onSelect(row.reservationId)}
                        disabled={!selectableIds.has(row.reservationId)}
                        aria-label={`ดูรายละเอียดการจอง ${row.reservationCode}`}
                        className="btn btn-quiet h-8 px-2.5 text-xs"
                      >
                        ดูรายละเอียด
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
