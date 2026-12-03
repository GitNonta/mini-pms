import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useCreateReservation, useSetReservationStatus, useUpdateReservation } from '../../api/mutations'
import type { Reservation, Room } from '../../api/types'
import { formatDate } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { RESERVATION_LABEL } from '../../lib/labels'
import { formatTHB } from '../../lib/money'
import { emptyValues, FIELD_ORDER, fromReservation, toPayload, validate, type FormErrors, type FormValues } from '../../lib/reservationForm'
import ReservationForm from './ReservationForm'

interface Props {
  reservation?: Reservation
  rooms: Room[]
  defaults?: Partial<FormValues>
  onClose: () => void
  onSaved: (message: string) => void
}

const BTN = 'rounded border px-4 py-2 text-sm font-medium'

function Details({ r }: { r: Reservation }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
      <dt className="text-slate-600">รหัสการจอง</dt>
      <dd>{r.reservationCode}</dd>
      <dt className="text-slate-600">สถานะ</dt>
      <dd>{RESERVATION_LABEL[r.status]}</dd>
      <dt className="text-slate-600">ห้อง</dt>
      <dd>
        {r.room.roomNumber} ({r.room.roomType})
      </dd>
      <dt className="text-slate-600">เข้าพัก</dt>
      <dd>
        {formatDate(r.checkIn)} – {formatDate(r.checkOut)} ({r.nights} คืน)
      </dd>
      <dt className="text-slate-600">ราคาต่อคืน</dt>
      <dd>{formatTHB(r.nightlyRate)}</dd>
      <dt className="text-slate-600">ยอดรวม</dt>
      <dd className="font-medium">{formatTHB(r.totalAmount)}</dd>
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

  const create = useCreateReservation()
  const update = useUpdateReservation()
  const setStatus = useSetReservationStatus()
  const busy = create.isPending || update.isPending || setStatus.isPending
  const editable = !reservation || reservation.status === 'CONFIRMED'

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
      create.mutate(payload, { onSuccess: (r) => finish(`สร้างการจอง ${r.reservationCode} แล้ว`), onError })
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

  const title = !reservation ? 'สร้างการจอง' : editable ? 'แก้ไขการจอง' : 'รายละเอียดการจอง'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rd-title"
      onClose={onClose}
      className="m-auto w-[min(42rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-y-auto rounded border border-slate-300 bg-white p-0 text-slate-900 backdrop:bg-slate-900/50"
    >
      <form onSubmit={submit} noValidate className="space-y-4 p-5">
        <h2 id="rd-title" className="text-lg font-semibold">
          {title}
        </h2>

        {reservation && <Details r={reservation} />}

        {serverError != null && (
          <div ref={alertRef} role="alert" tabIndex={-1} className="rounded border border-red-400 bg-red-50 p-3 text-sm text-red-900">
            <p className="font-medium">{describeError(serverError)}</p>
            {!confirmingCancel && editable && <p className="mt-1">ข้อมูลที่กรอกยังอยู่ครบ แก้ไขแล้วกดบันทึกอีกครั้ง</p>}
          </div>
        )}

        {editable ? (
          <>
            {Object.values(errors).some(Boolean) && (
              <p role="alert" className="rounded border border-red-400 bg-red-50 p-3 text-sm font-medium text-red-900">
                ข้อมูลไม่ครบถ้วน กรุณาแก้ไขช่องที่มีข้อความสีแดง
              </p>
            )}
            <ReservationForm values={values} errors={errors} rooms={rooms} onChange={change} />
          </>
        ) : (
          <p className="text-sm text-slate-700">แก้ไขได้เฉพาะการจองที่ยังเป็น “จองแล้ว”</p>
        )}

        {confirmingCancel && reservation && (
          <div role="group" aria-label="ยืนยันการยกเลิก" className="rounded border border-amber-500 bg-amber-50 p-3 text-sm">
            <p className="font-medium">ยกเลิกการจองของ {reservation.guestName} ใช่หรือไม่? ห้องจะว่างสำหรับช่วงวันนี้ทันที</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy} onClick={cancelReservation} className={`${BTN} border-red-800 bg-red-800 text-white`}>
                ยืนยันยกเลิกการจอง
              </button>
              <button type="button" onClick={() => setConfirmingCancel(false)} className={`${BTN} border-slate-400 bg-white`}>
                ไม่ยกเลิก
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
          {editable && (
            <button type="submit" disabled={busy} className={`${BTN} border-slate-900 bg-slate-900 text-white`}>
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          )}
          <button type="button" onClick={() => dialogRef.current?.close()} className={`${BTN} border-slate-400 bg-white`}>
            {editable ? 'ปิดโดยไม่บันทึก' : 'ปิด'}
          </button>
          {reservation?.status === 'CONFIRMED' && !confirmingCancel && (
            <button type="button" onClick={() => setConfirmingCancel(true)} className={`${BTN} ml-auto border-red-800 bg-white text-red-800`}>
              ยกเลิกการจอง
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
