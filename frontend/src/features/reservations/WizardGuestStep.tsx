/**
 * ขั้นที่ 2 (ผู้เข้าพัก) ของหน้าต่างสร้างการจอง
 * แสดงสรุปห้องที่เลือก ตัวเลือกช่องทางการจอง (เฉพาะเคาน์เตอร์) และฟอร์มข้อมูลแขก
 */
import type { Room } from '../../api/types'
import type { FormErrors, FormValues } from '../../lib/reservationForm'
import type { RoomPhoto } from '../direct-booking/RoomPhotoStrip'
import ReservationForm from './ReservationForm'
import SelectedRoomSummary from './SelectedRoomSummary'

const BOOKING_SOURCES = [
  { value: 'MANUAL', label: 'จองผ่าน รร. (เคาน์เตอร์)' },
  { value: 'WALK_IN', label: 'วอล์กอิน (Walk-in)' },
] as const

export type BookingSource = (typeof BOOKING_SOURCES)[number]['value']

interface Props {
  selectedRoomDetail?: Room
  selectedPhoto: RoomPhoto | null
  checkIn: string
  checkOut: string
  nights: number
  total: string | null
  isGuestMode: boolean
  bookingSource: 'MANUAL' | 'WALK_IN'
  onBookingSourceChange: (source: 'MANUAL' | 'WALK_IN') => void
  formValues: FormValues
  errors: FormErrors
  rooms: Room[]
  onFieldChange: (field: keyof FormValues, value: string) => void
  confirmPending: boolean
  onConfirmPendingChange: (next: boolean) => void
}

export default function WizardGuestStep({
  selectedRoomDetail,
  selectedPhoto,
  checkIn,
  checkOut,
  nights,
  total,
  isGuestMode,
  bookingSource,
  onBookingSourceChange,
  formValues,
  errors,
  rooms,
  onFieldChange,
  confirmPending,
  onConfirmPendingChange,
}: Props) {
  return (
    <div className="space-y-3">
      <SelectedRoomSummary
        variant="compact"
        photo={selectedPhoto}
        roomTypeName={selectedRoomDetail?.roomType.name}
        roomNumber={selectedRoomDetail?.roomNumber}
        checkIn={checkIn}
        checkOut={checkOut}
        nights={nights}
        total={total}
      />

      {!isGuestMode && (
        <div className="space-y-1">
          <p className="text-[12.5px] font-medium text-ink-soft">ช่องทางการจอง</p>
          <div role="group" aria-label="ช่องทางการจอง" className="grid grid-cols-2 gap-2">
            {BOOKING_SOURCES.map((opt) => {
              const active = bookingSource === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onBookingSourceChange(opt.value)}
                  className={`rounded-md border px-3 py-2 text-[13px] font-medium transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft text-brand-dark'
                      : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <ReservationForm
        values={formValues}
        errors={errors}
        rooms={rooms}
        onChange={onFieldChange}
        isCreate
        pendingHold={confirmPending}
        onPendingHoldChange={onConfirmPendingChange}
        guestOnly
      />

      {Object.values(errors).some(Boolean) && (
        <p role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm font-medium text-danger">
          ข้อมูลไม่ครบถ้วน กรุณาแก้ไขช่องที่มีข้อความสีแดง
        </p>
      )}

      {/* โหมดแขก: ปุ่ม "จอง" ไม่สร้างการจองทันที แต่ไปขั้นชำระเงินก่อน (ชำระภายใน 15 นาทีตาม ADR-025) */}
      {isGuestMode && (
        <p className="text-[12px] text-ink-mute">
          กด “จอง” เพื่อไปขั้นชำระเงิน การจองจะถูกยืนยันเมื่อชำระเงินเรียบร้อย
        </p>
      )}
    </div>
  )
}
