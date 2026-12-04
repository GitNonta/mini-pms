import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { DueRow, Payment, PaymentMethod } from '../../api/types'
import { XIcon } from '../../components/icons'
import { formatTimeAtHotel } from '../../lib/date'
import { formatTHB } from '../../lib/money'
import { formatThaiBuddhistShort } from './accounting'

const METHOD_LABEL: Record<PaymentMethod, string> = { CASH: 'เงินสด', TRANSFER: 'โอนเงิน', CARD: 'บัตรเครดิต' }

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-ink-mute">{label}</dt>
      <dd className={`text-right ${mono ? 'font-mono text-[11.5px] tabular-nums' : 'font-medium'}`}>{value}</dd>
    </div>
  )
}

/** The paper itself: used on screen and again in the print-only copy. */
function ReceiptSheet({ payment, due, headingId }: { payment: Payment; due: DueRow | null; headingId?: string }) {
  const row = due && due.reservationId === payment.reservationId ? due : null
  const paidOn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(payment.paidAt))
  const total = row?.totalAmount ?? payment.amount

  return (
    <article className="receipt-sheet mx-auto w-full rounded-xl border border-line bg-white px-5 py-6 text-[13px] leading-relaxed">
      <header className="text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-ink-mute">Mini PMS</p>
        <h2 id={headingId} className="mt-1 text-[19px] font-semibold tracking-tight">
          ใบเสร็จรับเงิน
        </h2>
        <p className="text-[10.5px] uppercase tracking-[0.18em] text-ink-mute">Receipt</p>
      </header>

      <div className="mt-4 flex items-baseline justify-between gap-3 border-y border-dashed border-line-strong py-2 text-[12px]">
        <span className="text-ink-mute">เลขที่</span>
        <span className="font-mono text-[12px] tabular-nums">{payment.receiptNo ?? payment.paymentNo}</span>
      </div>
      <p className="mt-1.5 text-right text-[12px] text-ink-soft">
        ออกเมื่อ {formatThaiBuddhistShort(paidOn)} · {formatTimeAtHotel(payment.paidAt)} น.
      </p>

      <dl className="mt-3 space-y-1.5 text-[12.5px]">
        <Row label="แขก" value={payment.guestName} />
        <Row label="ห้อง" value={row ? `${row.roomNumber} · ${row.roomTypeCode}` : payment.roomNumber} />
        {row && (
          <Row
            label="เข้าพัก"
            value={`${formatThaiBuddhistShort(row.checkIn)} – ${formatThaiBuddhistShort(row.checkOut)} (${row.nights} คืน)`}
          />
        )}
        <Row label="รหัสการจอง" value={payment.reservationCode} mono />
      </dl>

      <dl className="mt-3 space-y-1.5 border-t border-dashed border-line-strong pt-3 text-[12.5px]">
        <Row label={row ? `ค่าที่พัก ${row.nights} คืน` : 'ค่าที่พัก'} value={formatTHB(total)} />
      </dl>

      <div className="mt-3 flex items-baseline justify-between border-t border-line-strong pt-3">
        <span className="text-[13px] font-semibold">รวมทั้งสิ้น</span>
        <span className="text-[19px] font-semibold tabular-nums">{formatTHB(total)}</span>
      </div>

      <dl className="mt-3 space-y-1.5 border-t border-dashed border-line-strong pt-3 text-[12.5px]">
        <Row label="ชำระโดย" value={METHOD_LABEL[payment.method]} />
        <Row label="เลขที่ชำระ" value={payment.paymentNo} mono />
        <Row label="ยอดคงเหลือ" value={formatTHB(row?.balance ?? '0.00')} />
      </dl>

      <p className="mt-4 border-t border-dashed border-line-strong pt-3 text-center text-[11.5px] text-ink-mute">
        ขอบคุณที่ใช้บริการ
      </p>
    </article>
  )
}

interface Props {
  payment: Payment
  due: DueRow | null
  onClose: () => void
}

/** Print preview of an issued receipt: the paper, then one centred print button under it. */
export default function ReceiptDialog({ payment, due, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby="receipt-title"
        onClose={onClose}
        className="m-auto w-[calc(100%-2rem)] max-w-[30rem] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
      >
        <div className="relative flex max-h-[calc(100dvh_-_2rem_-_2px)] flex-col">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="ปิดหน้าต่าง"
            title="ปิด"
            className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full bg-surface/95 text-danger transition-colors hover:bg-danger-soft"
          >
            <XIcon size={22} strokeWidth={2.4} />
          </button>

          <div className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 pb-5 pt-6 sm:px-5">
            <ReceiptSheet payment={payment} due={due} headingId="receipt-title" />
          </div>

          <div className="flex justify-center border-t border-line bg-surface px-5 py-4">
            <button type="button" onClick={() => window.print()} className="btn btn-primary h-10 px-5 text-sm font-semibold">
              พิมพ์ใบเสร็จ
            </button>
          </div>
        </div>
      </dialog>

      {/* Print jobs take this copy alone (see index.css), so no app chrome reaches the paper. */}
      {createPortal(
        <div className="receipt-print-only" aria-hidden="true">
          <ReceiptSheet payment={payment} due={due} />
        </div>,
        document.body,
      )}
    </>
  )
}
