import { useEffect, useRef, useState } from 'react'
import type { Reservation, Room } from '../../api/types'
import { ApiError } from '../../api/client'
import { useUpdateReservation } from '../../api/mutations'
import { formatDate, nightsBetween } from '../../lib/date'
import { formatTHB } from '../../lib/money'
import { XIcon } from '../../components/icons'

interface Props {
  reservation: Reservation
  room: Room
  day: string
  rooms: Room[]
  onClose: () => void
  onSaved: (message: string) => void
}

/**
 * ยืนยันการย้ายการจองไปห้องใหม่จากการลากวางบนตารางห้องว่าง
 * ส่งเฉพาะ { roomId } ตามสัญญา API_CONTRACT 4.8 — เซิร์ฟเวอร์คิดราคาใหม่เองเมื่อประเภทห้องเปลี่ยน
 */
export default function MoveReservationDialog({ reservation, room, day, rooms, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const update = useUpdateReservation()
  const busy = update.isPending

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    if (serverError) alertRef.current?.focus()
  }, [serverError])

  useEffect(() => {
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previous
    }
  }, [])

  const nights = nightsBetween(reservation.checkIn, reservation.checkOut)
  const oldRoom = rooms.find((r) => r.id === reservation.room.id)
  const sameType = oldRoom?.roomType.code === room.roomType.code
  const estimate = sameType ? reservation.totalAmount : formatTHB(room.basePrice)

  const confirmMove = () => {
    setServerError(null)
    update.mutate(
      { id: reservation.id, payload: { roomId: room.id } },
      {
        onSuccess: (updated) => {
          onSaved(
            `ย้าย ${updated.reservationCode} จากห้อง ${reservation.room.roomNumber} ไปห้อง ${updated.room.roomNumber} แล้ว`,
          )
          dialogRef.current?.close()
        },
        onError: (error) => {
          if (error instanceof ApiError) {
            if (error.code === 'RESERVATION_CONFLICT') {
              setServerError(`ห้อง ${room.roomNumber} มีการจองในช่วงวันนี้อยู่แล้ว ลองเลือกห้องอื่น`)
              return
            }
            if (error.code === 'ROOM_NOT_BOOKABLE') {
              setServerError(`ห้อง ${room.roomNumber} ปิดปรับปรุงหรือไม่พร้อมให้จอง จึงย้ายเข้าไม่ได้`)
              return
            }
            if (error.code === 'RESERVATION_NOT_EDITABLE') {
              setServerError('การจองนี้อยู่ในสถานะที่แก้ไขไม่ได้แล้ว (เช็คอินหรือเช็คเอาท์ไปแล้ว)')
              return
            }
            setServerError(error.message)
            return
          }
          setServerError('ย้ายห้องไม่สำเร็จ ลองอีกครั้ง')
        },
      },
    )
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mv-title"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-[26rem] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <div className="relative p-4 sm:p-5">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="ปิดหน้าต่าง"
          title="ปิด"
          className="absolute right-4 top-2 grid size-11 place-items-center rounded-full bg-surface/95 text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger sm:right-5 sm:top-3"
        >
          <XIcon size={26} strokeWidth={2.6} />
        </button>

        <p className="section-label">ย้ายห้องพัก</p>
        <h2 id="mv-title" className="mt-1 pr-12 text-xl font-semibold tracking-tight">
          ยืนยันการย้ายห้อง
        </h2>

        <dl className="mt-4 space-y-2 rounded-lg border border-line bg-sheet px-3 py-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-mute">แขก</dt>
            <dd className="font-semibold">{reservation.guestName}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-mute">ช่วงพัก</dt>
            <dd className="font-medium">
              {formatDate(reservation.checkIn)} – {formatDate(reservation.checkOut)} ({nights} คืน)
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-mute">ย้ายจาก → ไป</dt>
            <dd className="flex items-center gap-1.5 font-semibold">
              <span>{reservation.room.roomNumber}</span>
              <span aria-hidden="true" className="text-ink-mute">
                →
              </span>
              <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-brand-dark">ห้อง {room.roomNumber}</span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-mute">{sameType ? 'ราคารวม (เดิม)' : 'ราคารวม (คิดใหม่ตามประเภทห้อง)'}</dt>
            <dd className="font-bold text-brand-dark tabular-nums">{estimate}</dd>
          </div>
        </dl>

        <p aria-live="polite" className="mt-1 min-h-4 text-[12px] font-medium text-ink-soft">
          ลากวางจากวันที่ {formatDate(day)} — ราคาและจำนวนคืนเซิร์ฟเวอร์คำนวณให้เอง
        </p>

        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className={`mt-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium ${
            serverError ? 'border-danger/40 bg-danger-soft text-danger' : 'hidden'
          }`}
        >
          {serverError}
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => dialogRef.current?.close()} className="btn btn-quiet h-10 px-4 text-[13px]">
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={confirmMove}
            disabled={busy}
            className="btn btn-primary h-10 px-4 text-[13px] disabled:opacity-60"
          >
            {busy ? 'กำลังย้าย…' : 'ยืนยันย้ายห้อง'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
