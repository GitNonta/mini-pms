/**
 * ขั้นที่ 3 (ชำระเงิน) ของหน้าต่างสร้างการจอง
 * แสดงสรุปรายการห้องพัก ช่องกรอกยอดชำระ ตัวเลือกวิธีชำระเงิน และแจ้งเตือนเมื่อชำระไม่สำเร็จ
 * เงื่อนไขช่องทาง: เคาน์เตอร์แบบวอล์กอิน = ทุกช่องทาง (เงินสด/บัตรเครดิต/โอน) ·
 * เคาน์เตอร์แบบจองผ่าน รร. = โอนอย่างเดียว (แขกส่วนใหญ่โทรมาจองแล้วโอน) · หน้าจองตรงฝั่งแขก = โอน หรือ บัตรเครดิต (popup ฟอร์มบัตร)
 */
import type { PaymentMethod } from '../../api/types'
import type { RoomPhoto } from '../direct-booking/RoomPhotoStrip'
import SelectedRoomSummary from './SelectedRoomSummary'
import type { BookingSource } from './WizardGuestStep'

const METHOD_LABEL: Record<PaymentMethod, string> = { CASH: 'เงินสด', CARD: 'บัตรเครดิต', TRANSFER: 'โอนเงิน' }

/**
 * ช่องทางชำระของแต่ละโหมด:
 * - จองผ่าน รร. (โทรมาจอง): โอนอย่างเดียว
 * - วอล์กอิน (มาเช็คอินหน้าเคาน์เตอร์): รับได้ทุกช่องทาง
 * - หน้าจองตรงฝั่งแขก: โอน หรือ บัตรเครดิต
 */
const METHODS: Record<'manual' | 'walkIn' | 'guest', PaymentMethod[]> = {
  manual: ['TRANSFER'],
  walkIn: ['CASH', 'CARD', 'TRANSFER'],
  guest: ['TRANSFER', 'CARD'],
}

const DEPOSIT_HINT = 'ชำระเงินทันทีเพื่อยืนยันการจอง — หากข้ามขั้นตอนนี้ไป การจองจะยังไม่ถูกยืนยัน (รอยืนยัน 15 นาที)' as const

const GUEST_DEPOSIT_HINT = 'ชำระเงินเพื่อยืนยันการจองของคุณทันที (ยอดตามที่กรอก) — การจองจะสมบูรณ์เมื่อชำระเงินในขั้นตอนนี้เท่านั้น' as const

interface Props {
  photo: RoomPhoto | null
  roomNumber?: string
  guestCount: number
  checkIn: string
  checkOut: string
  nights: number
  perNight: string | null
  total: string | null
  amount: string
  onAmountChange: (value: string) => void
  method: PaymentMethod
  onMethodChange: (method: PaymentMethod) => void
  isGuestMode: boolean
  /** เฉพาะโหมดเคาน์เตอร์: ช่องทางการจองที่เลือกไว้ (วอล์กอิน = แสดงช่องทางชำระครบทุกแบบ) */
  bookingSource: BookingSource
  payProblem: string | null
  onCloseAfterProblem: () => void
}

export default function WizardPaymentStep({
  photo,
  roomNumber,
  guestCount,
  checkIn,
  checkOut,
  nights,
  perNight,
  total,
  amount,
  onAmountChange,
  method,
  onMethodChange,
  isGuestMode,
  bookingSource,
  payProblem,
  onCloseAfterProblem,
}: Props) {
  const methods = isGuestMode ? METHODS.guest : bookingSource === 'WALK_IN' ? METHODS.walkIn : METHODS.manual
  return (
    <div className="space-y-3">
      <SelectedRoomSummary
        variant="detailed"
        photo={photo}
        roomNumber={roomNumber}
        guestCount={guestCount}
        checkIn={checkIn}
        checkOut={checkOut}
        nights={nights}
        perNight={perNight}
        total={total}
      />

      <div>
        <label htmlFor="cw-amount" className="block text-[12.5px] font-medium text-ink-soft">
          ยอดชำระ
        </label>
        <input
          id="cw-amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => onAmountChange(e.target.value)}
          className="field mt-1"
        />
        <p className="mt-1 text-[11px] text-ink-mute">เติมยอดรวมให้อัตโนมัติ แก้ไขได้เพื่อรับมัดจำ</p>
      </div>

      <fieldset>
        <legend className="text-[12.5px] font-medium text-ink-soft">ช่องทางการชำระ</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {methods.map((m) => (
            <label
              key={m}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-medium transition-colors ${
                method === m ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-surface text-ink-soft hover:border-line-strong'
              }`}
            >
              <input type="radio" name="cw-method" value={m} checked={method === m} onChange={() => onMethodChange(m)} className="accent-[#2f7f5c]" />
              {METHOD_LABEL[m]}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="text-[11px] text-ink-mute">{isGuestMode ? GUEST_DEPOSIT_HINT : DEPOSIT_HINT}</p>

      {payProblem && (
        <div role="alert" className="rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
          <p className="font-semibold text-warn">{payProblem}</p>
          <button type="button" onClick={onCloseAfterProblem} className="btn btn-quiet mt-2">
            ปิดโดยการจองยังอยู่
          </button>
        </div>
      )}
    </div>
  )
}
