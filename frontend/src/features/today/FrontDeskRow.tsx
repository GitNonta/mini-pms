import { useState } from 'react'
import { useSetReservationStatus } from '../../api/mutations'
import type { Reservation, ReservationStatus, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { CheckIcon } from '../../components/icons'
import { formatTimeAtHotel, nightsBetween } from '../../lib/date'
import { describeStatusError, isStaleReservationError } from '../../lib/errors'
import EarlyCheckoutConfirm, { isEarlyCheckout } from '../reservations/EarlyCheckoutConfirm'

/** 'in-house' is a guest staying past the viewed day; their only action is an (early) check-out. */
export type RowAction = 'check-in' | 'check-out' | 'in-house'

const CONFIG = {
  'check-in': { label: 'เช็คอิน', done: 'เช็คอินห้อง' },
  'check-out': { label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
  'in-house': { label: 'เช็คเอาท์', done: 'เช็คเอาท์ห้อง' },
} as const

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

  const stamp = action === 'check-in' ? reservation.checkinAt : reservation.checkoutAt

  return (
    <li className="border-b border-line/70 px-3 py-2.5 last:border-b-0 hover:bg-[#f6f9ff]">
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_auto] items-center gap-2">
        <span className="text-[12px] tabular-nums text-ink-soft">{stamp ? `${formatTimeAtHotel(stamp)}` : '—'}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{reservation.guestName}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {room && <HousekeepingBadge status={room.housekeepingStatus} />}
            {action === 'in-house' && (
              <span className="text-[11px] text-ink-mute">เหลืออีก {Math.max(0, nightsBetween(day, reservation.checkOut))} คืน</span>
            )}
          </span>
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
          {action === 'check-in' && (
            <button
              type="button"
              onClick={() => setConfirming('cancel')}
              disabled={mutation.isPending || confirming === 'cancel'}
              aria-label={`ยกเลิกการจอง${who}`}
              className="inline-flex h-8 items-center rounded-md px-2 text-[12px] font-medium text-ink-soft transition-colors hover:bg-canvas disabled:opacity-60"
            >
              ยกเลิก
            </button>
          )}
          <button
            type="button"
            onClick={run}
            disabled={mutation.isPending || confirming !== null}
            aria-label={`${label}${who}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#2563eb] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60"
          >
            {mutation.isPending && confirming === null ? 'กำลังดำเนินการ…' : label}
          </button>
        </span>
      </div>
      {confirming === 'cancel' && (
        <div role="group" aria-label={`ยืนยันการยกเลิก ${who}`} className="mt-2.5 rounded-lg border border-warn/30 bg-warn-soft p-3 text-[12.5px]">
          <p className="font-semibold text-warn">
            ยกเลิกการจองของ {reservation.guestName} (ห้อง {reservation.room.roomNumber}) ใช่หรือไม่? ห้องจะว่างสำหรับช่วงวันนี้ทันที
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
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
        <p role="alert" className="mt-2 rounded-lg border border-danger/25 bg-danger-soft p-2.5 text-[12.5px] font-medium text-danger">
          {describeStatusError(error, reservation.room.roomNumber)}
        </p>
      )}
    </li>
  )
}
