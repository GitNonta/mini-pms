import { Link } from 'react-router-dom'
import type { DueRow } from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatDate, formatTimeAtHotel } from '../../lib/date'
import { formatTHB } from '../../lib/money'

interface Props {
  rows: DueRow[] | undefined
  error: unknown
  onRetry: () => void
  selectedId: number | null
  onSelect: (row: DueRow) => void
}

/**
 * Left card of the accounting page: the check-ins due for collection today.
 * Columns and pills mirror the accountant reference one-to-one.
 */
export default function DueTable({ rows, error, onRetry, selectedId, onSelect }: Props) {
  return (
    <section aria-labelledby="acc-due-title" className="card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 id="acc-due-title" className="text-sm font-semibold">
          รายการใบเสร็จล่าสุด
        </h2>
        <Link to="/reports" className="ml-auto text-xs font-medium text-brand-dark hover:underline">
          ดูรายการทั้งหมด →
        </Link>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : !rows ? (
        <LoadingState label="กำลังโหลดรายการ" />
      ) : rows.length === 0 ? (
        <EmptyState title="ยังไม่มีรายการ">แขกที่เช็คอินวันนี้จะปรากฏในตารางนี้เมื่อมีการเข้าพัก</EmptyState>
      ) : (
        <div className="overflow-x-auto">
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
              {rows.map((row) => (
                <tr key={row.reservationId} aria-selected={row.reservationId === selectedId}>
                  <th scope="row" className="whitespace-nowrap font-medium tabular-nums">
                    {row.reservationCode}
                  </th>
                  <td className="whitespace-nowrap">
                    <span className="block text-[13px]">{formatDate(row.checkIn)}</span>
                    <span className="block text-[11px] text-ink-mute">
                      {row.checkinAt ? `${formatTimeAtHotel(row.checkinAt)} น.` : '—'}
                    </span>
                  </td>
                  <td className="max-w-40 truncate text-[13px]">{row.guestName}</td>
                  <td className="tabular-nums">{row.roomNumber}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{formatTHB(row.totalAmount)}</td>
                  <td>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        row.status === 'PAID' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${row.status === 'PAID' ? 'bg-ok' : 'bg-warn'}`}
                      />
                      {row.status === 'PAID' ? 'ชำระแล้ว' : 'รอเก็บเงิน'}
                    </span>
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => onSelect(row)}
                      aria-label={`ดูรายละเอียดการจอง ${row.reservationCode}`}
                      className="btn btn-quiet h-8 px-2.5 text-xs"
                    >
                      ดูรายละเอียด
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
