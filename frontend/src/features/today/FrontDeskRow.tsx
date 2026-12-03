import { useState } from 'react'
import { ApiError } from '../../api/client'
import { useSetReservationStatus } from '../../api/mutations'
import type { HousekeepingStatus, Reservation, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { formatDate } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { HOUSEKEEPING_LABEL } from '../../lib/labels'
import { formatTHB } from '../../lib/money'

export type RowAction = 'check-in' | 'check-out'

const CONFIG = {
  'check-in': { status: 'CHECKED_IN', label: 'เช็คอิน', done: 'เช็คอินห้อง' },
  'check-out': { status: 'CHECKED_OUT', label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
} as const

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase()
}

/** ROOM_NOT_READY carries the room number and cleanliness in error.details (API_CONTRACT 4.9); show them, not a generic text. */
function errorText(err: unknown, reservation: Reservation): string {
  if (err instanceof ApiError && err.code === 'ROOM_NOT_READY') {
    const roomNumber = typeof err.details.roomNumber === 'string' ? err.details.roomNumber : reservation.room.roomNumber
    const hk = err.details.housekeepingStatus
    const state = typeof hk === 'string' && hk in HOUSEKEEPING_LABEL ? HOUSEKEEPING_LABEL[hk as HousekeepingStatus] : 'ไม่ทราบสถานะ'
    return `เช็คอินไม่ได้: ห้อง ${roomNumber} ยังไม่พร้อม (ความสะอาด: ${state}) การจองยังเป็น “จองแล้ว”`
  }
  return describeError(err)
}

interface Props {
  reservation: Reservation
  room?: Room
  action: RowAction
  onDone: (message: string) => void
}

export default function FrontDeskRow({ reservation, room, action, onDone }: Props) {
  const cfg = CONFIG[action]
  const [error, setError] = useState<unknown>(null)
  const mutation = useSetReservationStatus()

  const run = () => {
    setError(null)
    mutation.mutate(
      { id: reservation.id, status: cfg.status },
      {
        onSuccess: () => onDone(`${cfg.done} ${reservation.room.roomNumber} (${reservation.guestName}) สำเร็จ`),
        onError: setError,
      },
    )
  }

  return (
    <li className="border-b border-line px-4 py-3.5 transition-colors last:border-b-0 hover:bg-sheet/70">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-[11px] font-semibold text-ink-soft"
        >
          {initials(reservation.guestName)}
        </span>
        <div className="min-w-44 flex-1">
          <p className="text-[13.5px] font-semibold">{reservation.guestName}</p>
          <p className="mt-0.5 text-[11.5px] text-ink-mute">
            {formatDate(reservation.checkIn)} – {formatDate(reservation.checkOut)} · {reservation.nights} คืน ·{' '}
            {reservation.guestCount} คน · {formatTHB(reservation.totalAmount)}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="inline-flex items-center rounded-md bg-canvas px-2 py-1 text-[11.5px] font-semibold text-ink">
            <span className="sr-only">ห้อง </span>
            {reservation.room.roomNumber}
          </span>
          {room ? <HousekeepingBadge status={room.housekeepingStatus} /> : <span className="text-ink-mute">ไม่ทราบสถานะ</span>}
        </div>
        <button
          type="button"
          onClick={run}
          disabled={mutation.isPending}
          aria-label={`${cfg.label}ห้อง ${reservation.room.roomNumber} ${reservation.guestName}`}
          className="btn btn-primary ml-auto h-8 px-3 text-xs"
        >
          {mutation.isPending ? 'กำลังดำเนินการ…' : cfg.label}
        </button>
      </div>
      {error != null && (
        <p role="alert" className="mt-2.5 rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-[13px] font-medium text-danger">
          {errorText(error, reservation)}
        </p>
      )}
    </li>
  )
}
