import { useState } from 'react'
import { ApiError } from '../../api/client'
import { useSetReservationStatus } from '../../api/mutations'
import type { HousekeepingStatus, Reservation, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { CheckIcon } from '../../components/icons'
import { formatTimeAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { HOUSEKEEPING_LABEL } from '../../lib/labels'

export type RowAction = 'check-in' | 'check-out'

const CONFIG = {
  'check-in': { status: 'CHECKED_IN', label: 'เช็คอิน', done: 'เช็คอินห้อง' },
  'check-out': { status: 'CHECKED_OUT', label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
} as const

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

  const stamp = action === 'check-in' ? reservation.checkinAt : reservation.checkoutAt

  return (
    <li className="border-b border-line/70 px-3 py-2.5 last:border-b-0 hover:bg-[#f6f9ff]">
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_auto] items-center gap-2">
        <span className="text-[12px] tabular-nums text-ink-soft">{stamp ? `${formatTimeAtHotel(stamp)}` : '—'}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{reservation.guestName}</span>
          {room && (
            <span className="mt-0.5 block">
              <HousekeepingBadge status={room.housekeepingStatus} />
            </span>
          )}
        </span>
        <span className="inline-flex items-center justify-center rounded-md bg-[#eff4ff] px-2 py-1 text-[11.5px] font-semibold text-[#1d4ed8]">
          <span className="sr-only">ห้อง </span>
          {reservation.room.roomNumber}
        </span>
        <span className="flex items-center gap-2">
          <span className="hidden items-center gap-1 text-[11.5px] font-medium text-ok sm:flex">
            <CheckIcon size={12} />
            {action === 'check-in' ? 'ยืนยันแล้ว' : 'เข้าพักอยู่'}
          </span>
          <button
            type="button"
            onClick={run}
            disabled={mutation.isPending}
            aria-label={`${cfg.label}ห้อง ${reservation.room.roomNumber} ${reservation.guestName}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#2563eb] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60"
          >
            {mutation.isPending ? 'กำลังดำเนินการ…' : cfg.label}
          </button>
        </span>
      </div>
      {error != null && (
        <p role="alert" className="mt-2 rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-[12.5px] font-medium text-danger">
          {errorText(error, reservation)}
        </p>
      )}
    </li>
  )
}
