import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { useCreateReservation, useSetReservationStatus, useUpdateReservation } from '../../api/mutations'
import type { Reservation, Room } from '../../api/types'
import { formatDate, formatTimeAtHotel } from '../../lib/date'
import { describeStatusError } from '../../lib/errors'
import { RESERVATION_LABEL } from '../../lib/labels'
import { formatTHB } from '../../lib/money'
import { emptyValues, FIELD_ORDER, fromReservation, toPayload, validate, type FormErrors, type FormValues } from '../../lib/reservationForm'
import EarlyCheckoutConfirm, { isEarlyCheckout } from './EarlyCheckoutConfirm'
import ReservationForm from './ReservationForm'

interface Props {
  reservation?: Reservation
  rooms: Room[]
  defaults?: Partial<FormValues>
  onClose: () => void
  onSaved: (message: string) => void
}

function Details({ r }: { r: Reservation }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 rounded-lg border border-line bg-sheet p-3.5 text-[13px]">
      <dt className="text-ink-mute">รหัสการจอง</dt>
      <dd className="font-mono text-[12px]">{r.reservationCode}</dd>
      <dt className="text-ink-mute">สถานะ</dt>
      <dd>{RESERVATION_LABEL[r.status]}</dd>
      <dt className="text-ink-mute">ห้อง</dt>
      <dd>
        {r.room.roomNumber} ({r.room.roomType})
      </dd>
      <dt className="text-ink-mute">เข้าพัก</dt>
      <dd>
        {formatDate(r.checkIn)} – {formatDate(r.checkOut)} ({r.nights} คืน)
      </dd>
      <dt className="text-ink-mute">ราคาต่อคืน</dt>
      <dd>{formatTHB(r.nightlyRate)}</dd>
      <dt className="text-ink-mute">ยอดรวม</dt>
      <dd className="font-semibold">{formatTHB(r.totalAmount)}</dd>
    </dl>
  )
}

export default function ReservationDialog({ reservation, rooms, defaults, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const [values, setValues] = useState<FormValues>(() => (reservation ? fromReservation(reservation) : emptyValues(defaults)))
  const [errors, setErrors] = useState<FormErrors>({})
  const [serverError, setServerError] = useState<unknown>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [confirmingCheckout, setConfirmingCheckout] = useState(false)

  const create = useCreateReservation()
  const update = useUpdateReservation()
  const setStatus = useSetReservationStatus()
  const busy = create.isPending || update.isPending || setStatus.isPending
  const editable = !reservation || reservation.status === 'CONFIRMED' || reservation.status === 'PENDING'

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    if (serverError) alertRef.current?.focus()
  }, [serverError])

  const change = (field: keyof FormValues, value: string) => {
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  const finish = (message: string) => {
    onSaved(message)
    dialogRef.current?.close()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setServerError(null)
    const found = validate(values)
    setErrors(found)
    const first = FIELD_ORDER.find((f) => found[f])
    if (first) {
      document.getElementById(`rf-${first}`)?.focus()
      return
    }
    const payload = toPayload(values)
    const onError = (err: unknown) => setServerError(err) // values stay as typed so the user can fix and retry
    if (reservation) {
      update.mutate({ id: reservation.id, payload }, { onSuccess: (r) => finish(`บันทึกการแก้ไขการจอง ${r.reservationCode} แล้ว`), onError })
    } else {
      // สร้างเป็นการถือห้อง 15 นาทีก่อน แล้วพนักงานกด “ยืนยันการจอง” จึงกลายเป็นจองจริง (ADR-020)
      create.mutate(
        { ...payload, status: 'PENDING' },
        {
          onSuccess: (r) =>
            finish(
              `สร้างการจอง ${r.reservationCode} แล้ว · ถือห้องถึง ${r.holdExpiresAt ? `${formatTimeAtHotel(r.holdExpiresAt)} น.` : '15 นาที'}`,
            ),
          onError,
        },
      )
    }
  }

  const cancelReservation = () => {
    if (!reservation) return
    setServerError(null)
    setStatus.mutate(
      { id: reservation.id, status: 'CANCELLED' },
      { onSuccess: (r) => finish(`ยกเลิกการจอง ${r.reservationCode} แล้ว`), onError: (err) => setServerError(err) },
    )
  }

  const changeStatus = (status: 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT', done: string) => {
    if (!reservation) return
    setServerError(null)
    setStatus.mutate(
      { id: reservation.id, status },
      { onSuccess: () => finish(`${done} ${reservation.room.roomNumber} (${reservation.guestName}) สำเร็จ`), onError: (err) => setServerError(err) },
    )
  }
  const who = reservation ? `ห้อง ${reservation.room.roomNumber} ${reservation.guestName}` : ''
  const early = reservation ? isEarlyCheckout(reservation) : false

  const title = !reservation ? 'สร้างการจอง' : editable ? 'แก้ไขการจอง' : 'รายละเอียดการจอง'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rd-title"
      onClose={onClose}
      className="m-auto w-[min(42rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-y-auto rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit} noValidate className="space-y-4 p-5 sm:p-6">
        <div>
          <p className="section-label">การจอง</p>
          <h2 id="rd-title" className="mt-1 text-xl font-semibold tracking-tight">
            {title}
          </h2>
        </div>

        {reservation && <Details r={reservation} />}

        {reservation?.status === 'PENDING' && (
          <div className="rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
            <p className="font-semibold text-warn">
              ยังไม่ยืนยัน · ถือห้องถึง {reservation.holdExpiresAt ? `${formatTimeAtHotel(reservation.holdExpiresAt)} น.` : '15 นาที'}
            </p>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              ถ้าไม่กด “ยืนยันการจอง” ภายในเวลานี้ ระบบจะคืนห้องให้อัตโนมัติและรายการนี้จะหายจากปฏิทิน
            </p>
          </div>
        )}

        {serverError != null && (
          <div
            ref={alertRef}
            role="alert"
            tabIndex={-1}
            className="rounded-lg border border-danger/25 bg-danger-soft p-3.5 text-sm text-danger"
          >
            <p className="font-semibold">{describeStatusError(serverError, reservation?.room.roomNumber ?? '')}</p>
            {!confirmingCancel && editable && !(serverError instanceof ApiError && serverError.code === 'ROOM_NOT_READY') && <p className="mt-1">ข้อมูลที่กรอกยังอยู่ครบ แก้ไขแล้วกดบันทึกอีกครั้ง</p>}
          </div>
        )}

        {editable ? (
          <>
            {Object.values(errors).some(Boolean) && (
              <p role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm font-medium text-danger">
                ข้อมูลไม่ครบถ้วน กรุณาแก้ไขช่องที่มีข้อความสีแดง
              </p>
            )}
            <ReservationForm values={values} errors={errors} rooms={rooms} onChange={change} />
          </>
        ) : (
          <p className="text-sm text-ink-soft">แก้ไขได้เฉพาะการจองที่ยังเป็น “รอยืนยัน” หรือ “จองแล้ว”</p>
        )}

        {confirmingCancel && reservation && (
          <div role="group" aria-label="ยืนยันการยกเลิก" className="rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
            <p className="font-semibold text-warn">ยกเลิกการจองของ {reservation.guestName} ใช่หรือไม่? ห้องจะว่างสำหรับช่วงวันนี้ทันที</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={cancelReservation} className="btn border-danger bg-danger text-white hover:brightness-95">
                ยืนยันยกเลิกการจอง
              </button>
              <button type="button" onClick={() => setConfirmingCancel(false)} className="btn btn-quiet">
                ไม่ยกเลิก
              </button>
            </div>
          </div>
        )}

        {confirmingCheckout && reservation && (
          <EarlyCheckoutConfirm
            reservation={reservation}
            busy={busy}
            onConfirm={() => changeStatus('CHECKED_OUT', 'เช็คเอาท์ห้อง')}
            onBack={() => setConfirmingCheckout(false)}
          />
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {editable && (
            <button type="submit" disabled={busy} className="btn btn-primary">
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          )}
          <button type="button" onClick={() => dialogRef.current?.close()} className="btn btn-quiet">
            {editable ? 'ปิดโดยไม่บันทึก' : 'ปิด'}
          </button>
          {reservation?.status === 'PENDING' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => changeStatus('CONFIRMED', 'ยืนยันการจองห้อง')}
              aria-label={`ยืนยันการจอง${who}`}
              className="btn btn-primary"
            >
              ยืนยันการจอง
            </button>
          )}
          {reservation?.status === 'CONFIRMED' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => changeStatus('CHECKED_IN', 'เช็คอินห้อง')}
              aria-label={`เช็คอิน${who}`}
              className="btn btn-primary"
            >
              เช็คอิน
            </button>
          )}
          {reservation?.status === 'CHECKED_IN' && !confirmingCheckout && (
            <button
              type="button"
              disabled={busy}
              onClick={() => (early ? setConfirmingCheckout(true) : changeStatus('CHECKED_OUT', 'เช็คเอาท์ห้อง'))}
              aria-label={`${early ? 'เช็คเอาท์ก่อนกำหนด' : 'เช็คเอาท์'}${who}`}
              className="btn btn-primary"
            >
              {early ? 'เช็คเอาท์ก่อนกำหนด' : 'เช็คเอาท์'}
            </button>
          )}
          {(reservation?.status === 'CONFIRMED' || reservation?.status === 'PENDING') && !confirmingCancel && (
            <button type="button" onClick={() => setConfirmingCancel(true)} className="btn btn-danger ml-auto">
              ยกเลิกการจอง
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
