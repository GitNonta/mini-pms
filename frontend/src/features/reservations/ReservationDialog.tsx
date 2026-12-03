import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { useCreateReservation, useSetReservationStatus, useUpdateReservation } from '../../api/mutations'
import type { HousekeepingStatus, Reservation, ReservationStatus, Room } from '../../api/types'
import { formatDate, formatTimeAtHotel, todayAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { XIcon } from '../../components/icons'
import { HOUSEKEEPING_LABEL, RESERVATION_LABEL } from '../../lib/labels'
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

/** ROOM_NOT_READY carries room number and cleanliness in error.details (API_CONTRACT 4.9). */
function statusErrorText(err: unknown, roomNumber: string): string {
  if (err instanceof ApiError && err.code === 'ROOM_NOT_READY') {
    const room = typeof err.details.roomNumber === 'string' ? err.details.roomNumber : roomNumber
    const hk = err.details.housekeepingStatus
    const state = typeof hk === 'string' && hk in HOUSEKEEPING_LABEL ? HOUSEKEEPING_LABEL[hk as HousekeepingStatus] : 'ไม่ทราบสถานะ'
    return `เช็คอินไม่ได้: ห้อง ${room} ยังไม่พร้อม (ความสะอาด: ${state}) การจองยังเป็น “จองแล้ว”`
  }
  return describeError(err)
}

/** The one action the front desk needs at this moment: check the guest in, then out, then nothing. */
function DeskAction({
  status,
  checkIn,
  roomNumber,
  checkinAt,
  checkoutAt,
  busy,
  onStatus,
}: {
  status: ReservationStatus
  checkIn: string
  roomNumber: string
  checkinAt: string | null
  checkoutAt: string | null
  busy: boolean
  onStatus: (next: 'CHECKED_IN' | 'CHECKED_OUT') => void
}) {
  const today = todayAtHotel()
  const tooEarly = status === 'CONFIRMED' && checkIn > today
  const button = (next: 'CHECKED_IN' | 'CHECKED_OUT') => (
    <button type="button" disabled={busy} onClick={() => onStatus(next)} className="btn btn-primary">
      {busy ? 'กำลังดำเนินการ…' : next === 'CHECKED_IN' ? 'เช็คอิน' : 'เช็คเอาต์'}
    </button>
  )

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-sheet p-3">
      {status === 'CONFIRMED' &&
        (tooEarly ? (
          <>
            <button type="button" disabled className="btn btn-primary" aria-describedby="rd-desk-hint">
              เช็คอิน
            </button>
            <p id="rd-desk-hint" className="text-[12.5px] text-ink-soft">
              เปิดให้เช็คอินเมื่อถึงวันที่ {formatDate(checkIn)} (วันนี้ {formatDate(today)})
            </p>
          </>
        ) : (
          <>
            {button('CHECKED_IN')}
            <p className="text-[12.5px] text-ink-soft">ห้อง {roomNumber} ต้องสะอาดและเปิดให้บริการจึงจะเช็คอินได้</p>
          </>
        ))}

      {status === 'CHECKED_IN' && (
        <>
          {button('CHECKED_OUT')}
          <p className="text-[12.5px] text-ink-soft">
            แขกเข้าพัก{checkinAt ? `เมื่อ ${formatTimeAtHotel(checkinAt)} น.` : 'อยู่'} · เช็คเอาต์แล้วห้องจะถูกส่งให้แม่บ้านทำความสะอาด
          </p>
        </>
      )}

      {status === 'CHECKED_OUT' && (
        <div className="text-[12.5px] leading-relaxed text-ink-soft">
          <p className="font-medium text-ok">
            เช็คเอาท์แล้ว{checkoutAt ? ` เมื่อ ${formatTimeAtHotel(checkoutAt)} น.` : ''} · แจ้งแม่บ้านเข้าคิวทำความสะอาดห้อง {roomNumber} แล้ว
          </p>
          <p className="mt-0.5">ห้องจะกลับมา “สะอาดพร้อมเข้าพัก” และรับแขกได้อีกครั้งหลังแม่บ้านกดทำความสะอาดเสร็จ</p>
        </div>
      )}

      {status === 'CANCELLED' && <p className="text-[12.5px] text-ink-soft">การจองนี้ถูกยกเลิกแล้ว ไม่มีขั้นตอนหน้าเคาน์เตอร์</p>}
    </div>
  )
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
  // The dialog stays open through check-in so the same button can flip to check-out.
  const [current, setCurrent] = useState(reservation)
  const [statusNote, setStatusNote] = useState('')

  const create = useCreateReservation()
  const update = useUpdateReservation()
  const setStatus = useSetReservationStatus()
  const busy = create.isPending || update.isPending || setStatus.isPending
  const editable = !current || current.status === 'CONFIRMED'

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

  const changeStatus = (next: 'CHECKED_IN' | 'CHECKED_OUT') => {
    if (!current) return
    setServerError(null)
    setStatusNote('')
    setStatus.mutate(
      { id: current.id, status: next },
      {
        onSuccess: (r) => {
          setCurrent(r)
          const room = r.room.roomNumber
          setStatusNote(
            next === 'CHECKED_IN'
              ? `เช็คอินห้อง ${room} แล้ว · เมื่อแขกออก กด “เช็คเอาต์” ที่ปุ่มเดิม`
              : `เช็คเอาต์ห้อง ${room} แล้ว · ส่งงานให้แม่บ้านเรียบร้อย ปฏิทินจะแสดง “ยังไม่ทำความสะอาด” จนกว่าจะทำเสร็จ`,
          )
          onSaved(next === 'CHECKED_IN' ? `เช็คอิน ${r.reservationCode} แล้ว` : `เช็คเอาท์ ${r.reservationCode} แล้ว · ส่งงานให้แม่บ้านแล้ว`)
        },
        onError: setServerError,
      },
    )
  }

  const title = !current ? 'สร้างการจอง' : editable ? 'แก้ไขการจอง' : 'รายละเอียดการจอง'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rd-title"
      onClose={onClose}
      className="m-auto w-[min(42rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-y-auto rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit} noValidate className="relative space-y-4 p-5 sm:p-6">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="ปิดหน้าต่าง"
          title="ปิด"
          className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger sm:right-3 sm:top-3"
        >
          <XIcon size={30} strokeWidth={2.6} />
        </button>

        <div className="pr-12">
          <p className="section-label">การจอง</p>
          <h2 id="rd-title" className="mt-1 text-xl font-semibold tracking-tight">
            {title}
          </h2>
        </div>

        {current && <Details r={current} />}

        {current && (
          <DeskAction
            status={current.status}
            checkIn={current.checkIn}
            roomNumber={current.room.roomNumber}
            checkinAt={current.checkinAt}
            checkoutAt={current.checkoutAt}
            busy={setStatus.isPending}
            onStatus={changeStatus}
          />
        )}

        {statusNote && (
          <p role="status" className="rounded-lg border border-ok/25 bg-ok-soft p-3 text-[13px] font-medium text-ok">
            {statusNote}
          </p>
        )}

        {serverError != null && (
          <div
            ref={alertRef}
            role="alert"
            tabIndex={-1}
            className="rounded-lg border border-danger/25 bg-danger-soft p-3.5 text-sm text-danger"
          >
            <p className="font-semibold">{(current ? statusErrorText(serverError, current.room.roomNumber) : describeError(serverError))}</p>
            {!confirmingCancel && editable && <p className="mt-1">ข้อมูลที่กรอกยังอยู่ครบ แก้ไขแล้วกดบันทึกอีกครั้ง</p>}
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
          <p className="text-sm text-ink-soft">แก้ไขได้เฉพาะการจองที่ยังเป็น “จองแล้ว”</p>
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

        {(editable || (current?.status === 'CONFIRMED' && !confirmingCancel)) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {editable && (
            <button type="submit" disabled={busy} className="btn btn-primary">
              {busy ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
          )}
          {current?.status === 'CONFIRMED' && !confirmingCancel && (
            <button type="button" onClick={() => setConfirmingCancel(true)} className="btn btn-danger ml-auto">
              ยกเลิกการจอง
            </button>
          )}
        </div>
        )}
      </form>
    </dialog>
  )
}
