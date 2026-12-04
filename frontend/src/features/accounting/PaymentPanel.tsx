import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { DueRow, Payment, PaymentMethod } from '../../api/types'
import { describeError } from '../../lib/errors'
import { formatTHB } from '../../lib/money'
import ReceiptDialog from './ReceiptDialog'

interface Props {
  rows: DueRow[] | undefined
  selected: DueRow | null
  onSelect: (id: string) => void
  onPaid: (payment: Payment) => void
  onReceipt: (payment: Payment) => void
  /** The newest payment of the selected row, when it still has an unissued receipt. */
  receiptCandidate: Payment | null
}

/** Right card: record a payment for the selected stay and issue its receipt. */
export default function PaymentPanel({ rows, selected, onSelect, onPaid, onReceipt, receiptCandidate }: Props) {
  const [method, setMethod] = useState<PaymentMethod>('CASH')
  const [problem, setProblem] = useState<string | null>(null)
  const [issued, setIssued] = useState<{ payment: Payment; due: DueRow | null } | null>(null)

  const pay = useMutation({
    mutationFn: (row: DueRow) =>
      api.post<{ data: Payment }>('/payments', { reservationId: row.reservationId, amount: row.balance, method }),
    onSuccess: (res) => {
      setProblem(null)
      onPaid(res.data)
    },
    onError: (err) => setProblem(describeError(err)),
  })

  const receipt = useMutation({
    mutationFn: (paymentId: number) => api.patch<{ data: Payment }>(`/payments/${paymentId}/receipt`, {}),
    onSuccess: (res) => {
      setProblem(null)
      onReceipt(res.data)
      setIssued({ payment: res.data, due: selected })
    },
    onError: (err) => setProblem(describeError(err)),
  })

  const pending = pay.isPending || receipt.isPending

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

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-ink-soft">ช่องทางการชำระ</legend>
          <div className="flex gap-2">
            <label
              className={`flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-medium transition-colors ${
                method === 'CASH' ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-ink-soft hover:border-line-strong'
              }`}
            >
              <input
                type="radio"
                name="acc-pay-method"
                value="CASH"
                checked={method === 'CASH'}
                onChange={() => setMethod('CASH')}
                className="accent-[#2563eb]"
              />
              โอนเงินสด
            </label>
            <label
              className={`flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-medium transition-colors ${
                method === 'TRANSFER' ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-ink-soft hover:border-line-strong'
              }`}
            >
              <input
                type="radio"
                name="acc-pay-method"
                value="TRANSFER"
                checked={method === 'TRANSFER'}
                onChange={() => setMethod('TRANSFER')}
                className="accent-[#2563eb]"
              />
              โอนเงิน
            </label>
          </div>
        </fieldset>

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
          disabled={!selected || pending || pay.isPending}
          onClick={() => selected && pay.mutate(selected)}
          className="btn h-10 w-full text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          style={{ backgroundColor: '#2563eb', borderColor: '#2563eb' }}
        >
          {pay.isPending ? 'กำลังบันทึก…' : 'บันทึกการชำระ'}
        </button>

        {receiptCandidate && (
          <button
            type="button"
            disabled={pending}
            onClick={() => receipt.mutate(receiptCandidate.id)}
            className="btn btn-quiet h-10 w-full text-sm font-semibold"
          >
            {receipt.isPending ? 'กำลังออกใบเสร็จ…' : 'ออกใบเสร็จ'}
          </button>
        )}
      </div>

      {issued && <ReceiptDialog payment={issued.payment} due={issued.due} onClose={() => setIssued(null)} />}
    </section>
  )
}
