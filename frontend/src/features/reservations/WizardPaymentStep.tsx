/**
 * ขั้นที่ 3 (ชำระเงิน) ของหน้าต่างสร้างการจอง
 * แสดงสรุปรายการห้องพัก ช่องกรอกยอดชำระ ตัวเลือกวิธีชำระเงิน และแจ้งเตือนเมื่อชำระไม่สำเร็จ
 */
import type { PaymentMethod } from '../../api/types'
import type { RoomPhoto } from '../direct-booking/RoomPhotoStrip'
import SelectedRoomSummary from './SelectedRoomSummary'

const METHOD_LABEL: Record<PaymentMethod, string> = { CASH: 'เงินสด', CARD: 'บัตรเครดิต', TRANSFER: 'โอนเงิน' }

const DEPOSIT_HINT = 'ชำระเงินทันทีหลังสร้างการจอง (ยอดตามที่กรอก)' as const

const GUEST_DEPOSIT_HINT = 'ชำระเงินเพื่อยืนยันการจองของคุณทันที (ยอดตามที่กรอก)' as const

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
  payProblem,
  onCloseAfterProblem,
}: Props) {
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
          {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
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
