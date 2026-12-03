import { useState } from 'react'
import { useSetReservationStatus } from '../../api/mutations'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { formatDate, nightsBetween } from '../../lib/date'
import { describeStatusError, isStaleReservationError } from '../../lib/errors'
import { formatTHB } from '../../lib/money'
import EarlyCheckoutConfirm, { isEarlyCheckout } from '../reservations/EarlyCheckoutConfirm'

/** 'in-house' is a guest staying past the viewed day; their only action is an (early) check-out. */
export type RowAction = 'check-in' | 'check-out' | 'in-house'

const CONFIG = {
  'check-in': { label: 'เช็คอิน', done: 'เช็คอินห้อง' },
  'check-out': { label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
  'in-house': { label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
} as const

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase()
}

interface Props {
  reservation: Reservation
  room?: Room
  action: RowAction
  /** The day being viewed; used for the "nights left" display of in-house guests. */
  day: string
  onDone: (message: string) => void
  /** The booking changed under the user: the row is about to disappear, so the message must live on the page. */
  onStale: (message: string) => void
}

export default function FrontDeskRow({ reservation, room, action, day, onDone, onStale }: Props) {
  const cfg = CONFIG[action]
  const early = action !== 'check-in' && isEarlyCheckout(reservation)
  const label = early ? 'เช็คเอาท์ก่อนกำหนด' : cfg.label
  const who = `ห้อง ${reservation.room.roomNumber} ${reservation.guestName}`
  const [error, setError] = useState<unknown>(null)
  const [confirming, setConfirming] = useState<'cancel' | 'early' | null>(null)
  const mutation = useSetReservationStatus()

  const send = (status: ReservationStatus, done: string) => {
    setError(null)
    mutation.mutate(
      { id: reservation.id, status },
      {
        onSuccess: () => onDone(`${done} ${reservation.room.roomNumber} (${reservation.guestName}) สำเร็จ`),
        onError: (err) => {
          if (isStaleReservationError(err)) onStale(describeStatusError(err, reservation.room.roomNumber))
          else setError(err)
          setConfirming(null)
        },
      },
    )
  }
  const run = () => {
    if (action === 'check-in') send('CHECKED_IN', cfg.done)
    else if (early) setConfirming('early')
    else send('CHECKED_OUT', cfg.done)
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
            {action === 'in-house' && <> · เหลืออีก {Math.max(0, nightsBetween(day, reservation.checkOut))} คืน</>}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-soft">
          <span className="inline-flex items-center rounded-md bg-canvas px-2 py-1 text-[11.5px] font-semibold text-ink">
            <span className="sr-only">ห้อง </span>
            {reservation.room.roomNumber}
          </span>
          {room ? <HousekeepingBadge status={room.housekeepingStatus} /> : <span className="text-ink-mute">ไม่ทราบสถานะ</span>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {action === 'check-in' && (
            <button
              type="button"
              onClick={() => setConfirming('cancel')}
              disabled={mutation.isPending || confirming === 'cancel'}
              aria-label={`ยกเลิกการจอง${who}`}
              className="btn btn-quiet h-8 px-3 text-xs"
            >
              ยกเลิก
            </button>
          )}
          <button
            type="button"
            onClick={run}
            disabled={mutation.isPending || confirming !== null}
            aria-label={`${label}${who}`}
            className="btn btn-primary h-8 px-3 text-xs"
          >
            {mutation.isPending && confirming === null ? 'กำลังดำเนินการ…' : label}
          </button>
        </div>
      </div>
      {confirming === 'cancel' && (
        <div role="group" aria-label={`ยืนยันการยกเลิก ${who}`} className="mt-3 rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
          <p className="font-semibold text-warn">
            ยกเลิกการจองของ {reservation.guestName} (ห้อง {reservation.room.roomNumber}) ใช่หรือไม่? ห้องจะว่างสำหรับช่วงวันนี้ทันที
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => send('CANCELLED', 'ยกเลิกการจองห้อง')}
              aria-label={`ยืนยันยกเลิกการจอง${who}`}
              className="btn border-danger bg-danger text-white hover:brightness-95"
            >
              {mutation.isPending ? 'กำลังดำเนินการ…' : 'ยืนยันยกเลิกการจอง'}
            </button>
            <button type="button" disabled={mutation.isPending} onClick={() => setConfirming(null)} className="btn btn-quiet">
              ไม่ยกเลิก
            </button>
          </div>
        </div>
      )}
      {confirming === 'early' && (
        <EarlyCheckoutConfirm
          reservation={reservation}
          busy={mutation.isPending}
          onConfirm={() => send('CHECKED_OUT', cfg.done)}
          onBack={() => setConfirming(null)}
        />
      )}
      {error != null && (
        <p role="alert" className="mt-2.5 rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-[13px] font-medium text-danger">
          {describeStatusError(error, reservation.room.roomNumber)}
        </p>
      )}
    </li>
  )
}
