import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { DueRow, Payment } from '../../api/types'
import { describeError } from '../../lib/errors'
import { formatTHB } from '../../lib/money'
import ReceiptDialog from './ReceiptDialog'

interface Props {
  rows: DueRow[] | undefined
  selected: DueRow | null
  onSelect: (id: string) => void
  onReceipt: (payment: Payment) => void
  /** การชำระเงินล่าสุดของแถวที่เลือก เมื่อยังมีใบเสร็จที่ยังไม่ออก */
  receiptCandidate: Payment | null
}

/** การ์ดขวา: ออกใบเสร็จของการเข้าพักที่เลือกในคลิกเดียว */
export default function PaymentPanel({ rows, selected, onSelect, onReceipt, receiptCandidate }: Props) {
  const [problem, setProblem] = useState<string | null>(null)
  const [issued, setIssued] = useState<{ payment: Payment; due: DueRow | null } | null>(null)

  const issue = useMutation({
    mutationFn: async (row: DueRow) => {
      // ใช้การชำระล่าสุดที่ยังไม่ตัดเลขใบเสร็จก่อน; ถ้ายังไม่มีและมียอดคงเหลือ
      // จึงบันทึกการชำระยอดคงเหลือให้แล้วออกใบเสร็จในขั้นตอนเดียวกัน
      let payment = receiptCandidate
      if (!payment) {
        if (Number(row.balance) <= 0) {
          throw new Error('ไม่พบรายการชำระเงินที่ออกใบเสร็จได้')
        }
        const paid = await api.post<{ data: Payment }>('/payments', {
          reservationId: row.reservationId,
          amount: row.balance,
          method: 'CASH',
        })
        payment = paid.data
      }
      const res = await api.patch<{ data: Payment }>(`/payments/${payment.id}/receipt`, {})
      return res.data
    },
    onSuccess: (payment) => {
      setProblem(null)
      onReceipt(payment)
      setIssued({ payment, due: selected })
    },
    onError: (err) => setProblem(describeError(err)),
  })

  const canIssue = Boolean(selected && (receiptCandidate || Number(selected.balance) > 0))

  return (
    <section aria-labelledby="acc-pay-title" className="card self-start lg:sticky lg:top-3">
      <div className="border-b border-line px-4 py-3">
        <h2 id="acc-pay-title" className="text-sm font-semibold">
          ออกใบเสร็จใหม่
        </h2>
      </div>

      <div className="space-y-4 px-4 py-4">
        <div>
          <label htmlFor="acc-pay-reservation" className="mb-1.5 block text-xs font-medium text-ink-soft">
            เลือกการจอง <span aria-hidden="true" className="text-danger">*</span>
          </label>
          <select
            id="acc-pay-reservation"
            value={selected ? String(selected.reservationId) : ''}
            onChange={(e) => onSelect(e.target.value)}
            className="field h-9 cursor-pointer py-0 text-[13px]"
          >
            <option value="">เลือกการจอง...</option>
            {(rows ?? []).map((row) => (
              <option key={row.reservationId} value={String(row.reservationId)}>
                {`${row.reservationCode} · ${row.guestName} · ${row.roomNumber}`}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-lg border border-line bg-sheet px-3.5 py-3">
          <p className="text-xs text-ink-mute">ยอดรวม</p>
          <p className="mt-0.5 text-[26px] font-semibold leading-none tracking-tight tabular-nums">
            {selected ? formatTHB(selected.balance) : '฿ 0.00'}
          </p>
        </div>

        <div aria-live="polite" className="min-h-5 text-[13px]">
          {problem && (
            <p role="alert" className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-danger">
              {problem}
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={!canIssue || issue.isPending}
          onClick={() => selected && issue.mutate(selected)}
          className="btn h-10 w-full text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          style={{ backgroundColor: '#2563eb', borderColor: '#2563eb' }}
        >
          {issue.isPending ? 'กำลังออกใบเสร็จ…' : 'ออกใบเสร็จ'}
        </button>
      </div>

      {issued && <ReceiptDialog payment={issued.payment} due={issued.due} onClose={() => setIssued(null)} />}
    </section>
  )
}
