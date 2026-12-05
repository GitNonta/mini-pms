/**
 * การ์ดสรุปห้องที่เลือกสำหรับหน้าต่างสร้างการจอง
 * รองรับโหมดกระชับในขั้นผู้เข้าพัก (compact) และโหมดรายละเอียดพร้อมราคาในขั้นชำระเงิน (detailed)
 */
import { formatDate } from '../../lib/date'
import { formatTHB } from '../../lib/money'
import type { RoomPhoto } from '../direct-booking/RoomPhotoStrip'

interface Props {
  variant: 'compact' | 'detailed'
  photo: RoomPhoto | null
  roomTypeName?: string
  roomNumber?: string
  checkIn: string
  checkOut: string
  nights: number
  guestCount?: number
  perNight?: string | null
  total: string | null
}

export default function SelectedRoomSummary({
  variant,
  photo,
  roomTypeName,
  roomNumber,
  checkIn,
  checkOut,
  nights,
  guestCount = 0,
  perNight,
  total,
}: Props) {
  const dateRangeText = checkIn && checkOut ? `${formatDate(checkIn)} – ${formatDate(checkOut)} (${nights} คืน)` : '-'

  if (variant === 'compact') {
    if (!photo || !roomTypeName || !roomNumber) return null
    return (
      <div className="flex items-center gap-3 rounded-lg border border-line bg-sheet p-3">
        <img
          src={photo.src}
          alt={photo.alt}
          className="h-16 w-24 shrink-0 rounded-md border border-line object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-ink">
            {roomTypeName} · ห้อง {roomNumber}
          </p>
          <p className="text-[12px] text-ink-mute">{dateRangeText}</p>
          {total && <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-brand-dark">{formatTHB(total)}</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-start gap-3.5 rounded-lg border border-line bg-sheet p-3.5">
      {photo && (
        <img
          src={photo.src}
          alt={photo.alt}
          className="h-16 w-24 shrink-0 rounded-md border border-line object-cover"
        />
      )}
      <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-[13px]">
        <dt className="text-ink-mute">ห้อง</dt>
        <dd>
          {roomNumber ? `ห้อง ${roomNumber}` : '-'} · {guestCount} ผู้เข้าพัก
        </dd>
        <dt className="text-ink-mute">เข้าพัก</dt>
        <dd>{dateRangeText}</dd>
        <dt className="text-ink-mute">ราคาต่อคืน</dt>
        <dd>{perNight ? formatTHB(perNight) : '-'}</dd>
        <dt className="text-ink-mute">ยอดรวม</dt>
        <dd className="text-[15px] font-bold text-brand-dark tabular-nums">{total ? formatTHB(total) : '-'}</dd>
      </dl>
    </div>
  )
}
