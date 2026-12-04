import type { Reservation } from '../../api/types'
import { formatDate, todayAtHotel } from '../../lib/date'
import { formatTHB } from '../../lib/money'

/** True while the hotel's today is still before the booked check-out date (PRODUCT.md 5.2). */
export function isEarlyCheckout(r: Pick<Reservation, 'checkOut'>): boolean {
  return todayAtHotel() < r.checkOut
}

interface Props {
  reservation: Reservation
  busy: boolean
  onConfirm: () => void
  onBack: () => void
}

/**
 * Confirmation step for an early check-out. ADR-010 is still "Proposed"; the MVP assumption is option B:
 * only the status changes, the booked dates and total stay, and the remaining nights are not freed or refunded.
 */
export default function EarlyCheckoutConfirm({ reservation: r, busy, onConfirm, onBack }: Props) {
  const who = `ห้อง ${r.room.roomNumber} ${r.guestName}`
  return (
    <div role="group" aria-label={`ยืนยันเช็คเอาท์ก่อนกำหนด ${who}`} className="mt-3 rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
      <p className="font-semibold text-warn">
        เช็คเอาท์ก่อนกำหนดของ {r.guestName} (ห้อง {r.room.roomNumber}) ใช่หรือไม่?
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-ink">
        <li>
          วันที่จองไว้ {formatDate(r.checkIn)} – {formatDate(r.checkOut)} ({r.nights} คืน) และยอดรวม {formatTHB(r.totalAmount)} จะคงเดิมตามที่จองไว้
          ระบบไม่แก้วันที่หรือยอด
        </li>
        <li>คืนที่เหลือจะไม่ถูกปล่อยให้ขายและไม่มีการคืนเงินอัตโนมัติ (นโยบายตาม ADR-010 ข้อ B ยังรอการตัดสินใจ)</li>
        <li>ห้องจะเป็น “ยังไม่ทำความสะอาด” ทันทีหลังเช็คเอาท์</li>
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          aria-label={`ยืนยันเช็คเอาท์ก่อนกำหนด ${who}`}
          className="btn border-danger bg-danger text-white hover:brightness-95"
        >
          {busy ? 'กำลังดำเนินการ…' : 'ยืนยันเช็คเอาท์ก่อนกำหนด'}
        </button>
        <button type="button" disabled={busy} onClick={onBack} className="btn btn-quiet">
          ไม่เช็คเอาท์
        </button>
      </div>
    </div>
  )
}
