import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { DueRow, Payment } from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatDate, formatTimeAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { formatTHB } from '../../lib/money'
import ReceiptDialog from './ReceiptDialog'

interface Props {
  rows: Payment[] | undefined
  error: unknown
  onRetry: () => void
  expanded: boolean
  onToggleExpanded: () => void
  /** แถวที่ครบกำหนดของวันนี้ ใช้เติมรายละเอียดการเข้าพักในใบเสร็จ */
  dueRows: DueRow[] | undefined
  /** เรียกหลังออกใบเสร็จสำเร็จ ให้หน้าหลักรีเฟรชและขึ้นข้อความ */
  onIssued: (payment: Payment) => void
}

/** การ์ดซ้ายของหน้าบัญชี: ใบเสร็จ/การชำระเงินของช่วงเวลาที่เลือก (ใหม่สุดก่อน) */
export default function ReceiptsTable({ rows, error, onRetry, expanded, onToggleExpanded, dueRows, onIssued }: Props) {
  const [problem, setProblem] = useState<string | null>(null)
  const [openReceipt, setOpenReceipt] = useState<Payment | null>(null)

  const issue = useMutation({
    mutationFn: async (row: Payment) => {
      const res = await api.patch<{ data: Payment }>(`/payments/${row.id}/receipt`, {})
      return res.data
    },
    onSuccess: (payment) => {
      setProblem(null)
      setOpenReceipt(payment)
      onIssued(payment)
    },
    onError: (err) => setProblem(describeError(err)),
  })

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

      {problem && (
        <p role="alert" className="border-b border-danger/20 bg-danger-soft px-4 py-2 text-[13px] text-danger">
          {problem}
        </p>
      )}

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
                const busy = issue.isPending && issue.variables?.id === row.id
                return (
                  <tr key={row.id}>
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
                        onClick={() => (issued ? setOpenReceipt(row) : issue.mutate(row))}
                        disabled={busy}
                        aria-label={`${issued ? 'ดูใบเสร็จ' : 'ออกใบเสร็จ'} ${row.receiptNo ?? row.paymentNo}`}
                        className="btn btn-quiet h-8 px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? 'กำลังออก…' : issued ? 'ดูใบเสร็จ' : 'ออกใบเสร็จ'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {openReceipt && (
        <ReceiptDialog
          payment={openReceipt}
          due={(dueRows ?? []).find((r) => r.reservationId === openReceipt.reservationId) ?? null}
          onClose={() => setOpenReceipt(null)}
        />
      )}
    </section>
  )
}
