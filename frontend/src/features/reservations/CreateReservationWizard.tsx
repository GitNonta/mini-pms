/**
 * หน้าต่างสร้างการจองแบบ 3 ขั้นตอน (ที่พัก → ผู้เข้าพัก → ชำระเงิน)
 * ควบคุมสถานะของฟอร์ม การเปลี่ยนขั้น และคำสั่งสร้างการจอง/รับชำระ ทั้งโหมดเคาน์เตอร์และโหมดจองตรงฝั่งแขก
 */
import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../../api/client'
import { useAvailableRooms, useRooms } from '../../api/queries'
import { useCreatePayment, useCreateReservation } from '../../api/mutations'
import { useSaveReceipt } from '../../components/CreateBooking'
import type { DataResponse, Payment, PaymentMethod, Reservation } from '../../api/types'
import { XIcon, CheckIcon } from '../../components/icons'
import { formatDate, formatTimeAtHotel, isValidDate, nightsBetween, todayAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { formatTHB, multiplyDecimal } from '../../lib/money'
import { emptyValues, toPayload, validate, type FormErrors, type FormValues } from '../../lib/reservationForm'
import { roomPhotos } from '../direct-booking/RoomPhotoStrip'
import WizardGuestStep from './WizardGuestStep'
import WizardPaymentStep from './WizardPaymentStep'
import WizardStayStep, { type StayState } from './WizardStayStep'

const STEPS = [
  { key: 'stay', label: 'ที่พัก', caption: 'Stay' },
  { key: 'guest', label: 'ผู้เข้าพัก', caption: 'Guest' },
  { key: 'payment', label: 'ชำระเงิน', caption: 'Payment' },
] as const

type Step = (typeof STEPS)[number]['key']

interface Props {
  onClose: () => void
  onSaved: (message: string) => void
  /** เติมห้อง+วันที่ไว้ก่อน (เช่น คลิกช่องว่างในตาราง) — roomId ต้องเป็นห้องจริงจาก GET /api/rooms */
  seed?: { roomId: number; checkIn: string; checkOut: string }
  /**
   * โหมดหน้าจองตรงฝั่งแขก (ADR-024/ADR-025): “จอง” ไปขั้นชำระเงิน แล้วสร้างการจอง PENDING + DIRECT
   * และยืนยัน-รับชำระพร้อมกันผ่าน confirm-and-pay (ข้อผูกพันชำระภายใน 15 นาที) รายงานผลผ่าน onHold แทนข้อความพนักงาน
   */
  guest?: { onHold: (reservation: Reservation) => void; cancel: () => void }
}

/** ตรวจและจัดรูปยอดชำระเป็นทศนิยม 2 ตำแหน่ง (หลีกเลี่ยง float) — คืน null ถ้ายอดไม่ถูกต้อง */
function normalizePaymentAmount(raw: string): string | null {
  const parsed = /^\d+(\.\d{1,2})?$/.exec(raw.trim())
  if (!parsed || Number(raw) <= 0) return null
  return parsed[0].includes('.')
    ? `${parsed[0].split('.')[0]}.${parsed[0].split('.')[1].padEnd(2, '0')}`
    : `${parsed[0]}.00`
}

/** ออกใบเสร็จแบบ best-effort (PATCH เป็น idempotent): ออกไม่สำเร็จยังปิดปกติและออกภายหลังได้จากหน้าบัญชี */
async function issueReceiptBestEffort(payment: Payment): Promise<Payment> {
  try {
    return (await api.patch<DataResponse<Payment>>(`/payments/${payment.id}/receipt`, {})).data
  } catch {
    return payment
  }
}

export default function CreateReservationWizard({ onClose, onSaved, seed, guest }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const today = todayAtHotel()
  const [step, setStep] = useState<Step>('stay')
  // เปิดจากช่องว่างในตาราง (seed): ห้องและวันที่เติมไว้แล้ว เช็คเอาท์เลื่อน 1 คืนพอดี
  const [stay, setStay] = useState<StayState>(
    seed
      ? { checkIn: seed.checkIn, checkOut: seed.checkOut, adults: 1, children: 0, roomId: seed.roomId }
      : { checkIn: today, checkOut: '', adults: 1, children: 0, roomId: null },
  )
  const [values, setValues] = useState<FormValues>(emptyValues({ checkIn: seed?.checkIn ?? today }))
  const [errors, setErrors] = useState<FormErrors>({})
  const [guestTouched, setGuestTouched] = useState(false)
  const [confirmPending, setConfirmPending] = useState(false)
  const [bookingSource, setBookingSource] = useState<'MANUAL' | 'WALK_IN'>('MANUAL')
  const [serverError, setServerError] = useState<unknown>(null)
  const [created, setCreated] = useState<Reservation | null>(null)
  const [amount, setAmount] = useState('')
  const [amountTouched, setAmountTouched] = useState(false)
  const [method, setMethod] = useState<PaymentMethod>('TRANSFER')
  const [payProblem, setPayProblem] = useState<string | null>(null)
  const [confirmDismiss, setConfirmDismiss] = useState(false)

  const rooms = useRooms()
  const datesReady = isValidDate(stay.checkIn) && isValidDate(stay.checkOut) && nightsBetween(stay.checkIn, stay.checkOut) >= 1
  const available = useAvailableRooms(stay.checkIn, stay.checkOut, datesReady)

  const create = useCreateReservation()
  const pay = useCreatePayment()
  const saveReceipt = useSaveReceipt()
  const busy = create.isPending || pay.isPending

  const nights = isValidDate(stay.checkIn) && isValidDate(stay.checkOut) ? nightsBetween(stay.checkIn, stay.checkOut) : 0
  const selectedRoom = stay.roomId != null ? available.data?.find((r) => r.id === stay.roomId) : undefined
  const selectedRoomDetail = stay.roomId != null ? (rooms.data ?? []).find((r) => r.id === stay.roomId) : undefined
  const selectedPhoto = selectedRoomDetail ? roomPhotos(selectedRoomDetail.roomType.code)[0] : null
  const perNight = selectedRoom ? multiplyDecimal(selectedRoom.basePrice, 1) : null
  const total = selectedRoom && nights > 0 ? multiplyDecimal(selectedRoom.basePrice, nights) : null

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    if (serverError) alertRef.current?.focus()
  }, [serverError])

  // Below lg the page itself scrolls; lock it so only the dialog body moves (same as ReservationDialog).
  useEffect(() => {
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previous
    }
  }, [])

  const patchStay = (patch: Partial<StayState>) => setStay((s) => ({ ...s, ...patch }))

  const change = (field: keyof FormValues, value: string) => {
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
    setGuestTouched(true)
  }

  // ข้อกำหนดหน้าจองตรง (DIRECT_BOOKING_SPEC.md §6): เจ้าหน้าที่ต้องโทรยืนยัน จึงบังคับเบอร์โทรเฉพาะโหมดแขก
  const validateForSubmit = (v: FormValues): FormErrors => {
    const found = validate(v)
    if (guest && !v.phone.trim()) found.phone = 'กรุณากรอกเบอร์โทรศัพท์'
    return found
  }

  // ยอดชำระ: ค่าที่แสดง = ค่าที่ผู้ใช้พิมพ์เอง หรือยอดรวมเต็มถ้ายังไม่ได้แก้ (derived state ไม่ต้องใช้ effect)
  const effectiveAmount = amountTouched || !total ? amount : total.split('.')[0]

  const canNext = Boolean(
    stay.checkIn &&
      stay.checkOut &&
      nightsBetween(stay.checkIn, stay.checkOut) >= 1 &&
      stay.roomId != null &&
      stay.adults + stay.children >= 1,
  )

  const guestCount = stay.adults + stay.children

  const buildFormValues = (): FormValues => ({
    ...values,
    checkIn: stay.checkIn,
    checkOut: stay.checkOut,
    roomId: stay.roomId != null ? String(stay.roomId) : '',
    guestCount: String(guestCount),
  })

  const finish = (message: string) => {
    onSaved(message)
    dialogRef.current?.close()
  }

  const savedWithoutPaymentMessage = (reservation: Reservation) =>
    confirmPending
      ? `สร้างการจอง ${reservation.reservationCode} แล้ว · ถือห้องถึง ${reservation.holdExpiresAt ? `${formatTimeAtHotel(reservation.holdExpiresAt)} น.` : '15 นาที'}`
      : `สร้างการจอง ${reservation.reservationCode} แล้ว · ยืนยันการจองทันที`

  const createReservation = (): Promise<Reservation> =>
    new Promise((resolve, reject) => {
      // โหมดแขก: P3.2 บังคับถือห้อง PENDING + เครื่องหมายที่มา DIRECT เสมอ (ไม่มีตัวเลือกยืนยัน/รับชำระ)
      const payload = guest
        ? { ...toPayload(buildFormValues()), status: 'PENDING' as const, source: 'DIRECT' as const }
        : {
            ...toPayload(buildFormValues()),
            status: confirmPending ? ('PENDING' as const) : ('CONFIRMED' as const),
            ...(bookingSource === 'WALK_IN' ? { source: 'WALK_IN' as const } : {}),
          }
      create.mutate(payload, { onSuccess: resolve, onError: reject })
    })

  // โหมดแขก: ขั้นตอนเดียวต่อคลิก — ปุ่ม “จอง” ไปหน้าชำระเงินก่อน สร้างการจองยังไม่เกิดขึ้นตรงนี้
  const goToGuestPayment = () => {
    setServerError(null)
    const found = validateForSubmit(buildFormValues())
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setStep('guest')
      return
    }
    setStep('payment')
  }

  // โหมดแขก: สร้างการจอง PENDING + DIRECT (ADR-024) แล้วยืนยัน-รับชำระพร้อมกันผ่าน confirm-and-pay (§4.14)
  const payForGuest = async () => {
    setServerError(null)
    setPayProblem(null)
    const found = validateForSubmit(buildFormValues())
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setStep('guest')
      return
    }
    const normalized = normalizePaymentAmount(effectiveAmount)
    if (!normalized) {
      setPayProblem('กรอกยอดชำระเป็นจำนวนเงินมากกว่า 0')
      return
    }
    let r: Reservation | null = null
    try {
      r = await createReservation()
      const confirmed = (
        await api.post<DataResponse<{ reservation: Reservation; payment: Payment }>>(`/reservations/${r.id}/confirm-and-pay`, {
          amount: normalized,
          method,
        })
      ).data
      const receiptPayment = await issueReceiptBestEffort(confirmed.payment)
      // เก็บใบเสร็จนอกต้นไม้ wizard (ผ่าน context) ก่อนปิด — wizard ถูกถอดทันทีที่ปิด ใบเสร็จที่ mount ข้างในจึงยังแสดงได้
      saveReceipt({ payment: receiptPayment, due: null })
      guest?.onHold(confirmed.reservation)
      dialogRef.current?.close()
    } catch (err) {
      setServerError(err)
      setStep('guest')
      if (r) setCreated(r) // การจองถูกสร้างแล้ว ห้ามลบ: ชำระล้มเหลวให้ปิดโดยการจองยังอยู่ (closeAfterProblem)
    }
  }

  const saveWithoutPayment = async () => {
    setServerError(null)
    const found = validate(buildFormValues())
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setStep('guest')
      return
    }
    try {
      const r = await createReservation()
      finish(savedWithoutPaymentMessage(r))
    } catch (err) {
      setServerError(err)
      setStep('guest')
    }
  }

  const payNow = async () => {
    setServerError(null)
    setPayProblem(null)
    const found = validate(buildFormValues())
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setStep('guest')
      return
    }
    const normalized = normalizePaymentAmount(effectiveAmount)
    if (!normalized) {
      setPayProblem('กรอกยอดชำระเป็นจำนวนเงินมากกว่า 0')
      return
    }
    try {
      const r = await createReservation()
      let paid: Payment | null = null
      try {
        paid = await pay.mutateAsync({ reservationId: r.id, amount: normalized, method })
      } catch (payErr) {
        // การจองถูกสร้างแล้ว ห้ามลบ: การชำระที่ถูกปฏิเสธ (เช่น PENDING ตาม ADR-022) ให้ปิดโดยการจองยังอยู่
        setCreated(r)
        setPayProblem(
          payErr instanceof ApiError && payErr.code === 'INVALID_STATUS_TRANSITION'
            ? 'การจองนี้ยังไม่ยืนยัน (รอยืนยันการจอง) จึงรับชำระเงินไม่ได้ ยอดชำระจะถูกยกเลิก แต่การจองถูกสร้างไว้แล้ว'
            : describeError(payErr),
        )
        return
      }
      const receiptPayment = paid ? await issueReceiptBestEffort(paid) : null
      if (receiptPayment) {
        // เก็บใบเสร็จนอกต้นไม้ wizard (ผ่าน context) — onSaved ปิด wizard ทันที ใบเสร็จที่ mount ข้างในจะหายตาม
        saveReceipt({ payment: receiptPayment, due: null })
        onSaved(`สร้างการจอง ${r.reservationCode} แล้ว · รับชำระ ${formatTHB(normalized)} เรียบร้อย`)
        return
      }
      finish(`สร้างการจอง ${r.reservationCode} แล้ว · รับชำระ ${formatTHB(normalized)} เรียบร้อย`)
    } catch (err) {
      setServerError(err)
      setStep('guest')
    }
  }

  const closeAfterProblem = () => {
    dialogRef.current?.close()
    if (created) {
      onSaved(savedWithoutPaymentMessage(created))
    } else {
      onClose()
    }
  }

  const tryClose = () => {
    // โหมดแขก: หน้าลูกค้าจัดการการปิดเอง (มีข้อความอธิบายของตัวเอง)
    if (guest) {
      guest.cancel()
      return
    }
    // เปิดจากการคลิกช่องว่างในตาราง (seed) แล้วยังไม่กรอกอะไรเอง: ปิดเงียบ ๆ ไม่ต้องถาม เพราะไม่มีข้อมูลจะหาย
    if (seed && !guestTouched && !values.guestName && !values.phone && !values.email && !values.notes && !confirmPending) {
      dialogRef.current?.close()
      return
    }
    if (guestTouched || stay.roomId != null || values.guestName || values.phone || values.email || values.notes || confirmPending) {
      setConfirmDismiss(true)
      return
    }
    dialogRef.current?.close()
  }

  const stepIndex = STEPS.findIndex((s) => s.key === step)

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cw-title"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-[46rem] max-h-[calc(100dvh-2rem)] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (step === 'stay' && canNext) setStep('guest')
          else if (step === 'guest') {
            if (guest) goToGuestPayment()
            else setStep('payment')
          } else if (step === 'payment') {
            if (guest) void payForGuest()
            else void payNow()
          }
        }}
        noValidate
        className="relative flex max-h-[calc(100dvh_-_2rem_-_2px)] flex-col"
      >
        <button
          type="button"
          onClick={tryClose}
          aria-label="ปิดหน้าต่าง"
          title="ปิด"
          className="absolute right-4 top-2 z-10 grid size-11 place-items-center rounded-full bg-surface/95 text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger sm:right-5 sm:top-3"
        >
          <XIcon size={26} strokeWidth={2.6} />
        </button>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
          <div className="space-y-3 p-4 sm:p-5">
            <div className="pr-14 sm:pr-16">
              <p className="section-label">การจอง</p>
              <h2 id="cw-title" className="mt-1 text-xl font-semibold tracking-tight">
                สร้างการจอง
              </h2>
            </div>

            <ol className="flex items-center gap-1" aria-label="ขั้นตอนการสร้างการจอง">
              {STEPS.map((s, i) => {
                const state = i < stepIndex ? 'done' : s.key === step ? 'current' : 'todo'
                return (
                  <li key={s.key} className="flex flex-1 items-center gap-1.5" aria-current={s.key === step ? 'step' : undefined}>
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-full border text-[12px] font-semibold ${
                        state === 'done'
                          ? 'border-ink bg-ink text-white'
                          : state === 'current'
                            ? 'border-brand bg-brand text-white'
                            : 'border-line-strong bg-surface text-ink-mute'
                      }`}
                    >
                      {state === 'done' ? <CheckIcon size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className={`hidden text-[12.5px] leading-tight sm:block ${state === 'todo' ? 'text-ink-mute' : 'font-medium text-ink'}`}>
                      {s.label}
                      <span className="block text-[10px] font-normal uppercase tracking-wider text-ink-mute">{s.caption}</span>
                    </span>
                    {i < STEPS.length - 1 && <span aria-hidden="true" className="h-px flex-1 bg-line-strong" />}
                  </li>
                )
              })}
            </ol>

            {serverError != null && (
              <div ref={alertRef} role="alert" tabIndex={-1} className="rounded-lg border border-danger/25 bg-danger-soft p-3.5 text-sm text-danger">
                <p className="font-semibold">{describeError(serverError)}</p>
                <p className="mt-1">ข้อมูลที่กรอกยังอยู่ครบ แก้ไขแล้วลองอีกครั้ง</p>
              </div>
            )}

            {step === 'stay' && (
              <WizardStayStep
                stay={stay}
                nights={nights}
                rooms={rooms.data ?? []}
                available={available}
                onPatchStay={patchStay}
              />
            )}

            {step === 'guest' && (
              <WizardGuestStep
                selectedRoomDetail={selectedRoomDetail}
                selectedPhoto={selectedPhoto}
                checkIn={stay.checkIn}
                checkOut={stay.checkOut}
                nights={nights}
                total={total}
                isGuestMode={Boolean(guest)}
                bookingSource={bookingSource}
                onBookingSourceChange={setBookingSource}
                formValues={buildFormValues()}
                errors={errors}
                rooms={rooms.data ?? []}
                onFieldChange={change}
                confirmPending={confirmPending}
                onConfirmPendingChange={setConfirmPending}
              />
            )}

            {step === 'payment' && (
              <WizardPaymentStep
                photo={selectedPhoto}
                roomNumber={selectedRoom?.roomNumber}
                guestCount={guestCount}
                checkIn={stay.checkIn}
                checkOut={stay.checkOut}
                nights={nights}
                perNight={perNight}
                total={total}
                amount={effectiveAmount}
                onAmountChange={(next) => {
                  setAmount(next)
                  setAmountTouched(true)
                  setPayProblem(null)
                }}
                method={method}
                onMethodChange={setMethod}
                isGuestMode={Boolean(guest)}
                bookingSource={bookingSource}
                payProblem={payProblem}
                onCloseAfterProblem={closeAfterProblem}
              />
            )}

            {confirmDismiss && (
              <div role="group" aria-label="ยืนยันการปิด" className="rounded-lg border border-warn/30 bg-warn-soft p-3.5 text-sm">
                <p className="font-semibold text-warn">ยังกรอกข้อมูลไม่เสร็จ ปิดหน้าต่างนี้เลยหรือไม่?</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => dialogRef.current?.close()} className="btn border-danger bg-danger text-white hover:brightness-95">
                    ปิดหน้าต่าง
                  </button>
                  <button type="button" onClick={() => setConfirmDismiss(false)} className="btn btn-quiet">
                    กลับไปกรอกต่อ
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
          <p className="min-w-0 flex-1 truncate text-[12.5px] text-ink-soft" aria-live="polite">
            {step === 'stay' &&
              (selectedRoom && nights > 0
                ? `ห้อง ${selectedRoom.roomNumber} · ${formatDate(stay.checkIn)} – ${formatDate(stay.checkOut)} · ${nights} คืน · ${guestCount} ผู้เข้าพัก`
                : 'ยังไม่ได้เลือกห้อง')}
            {step === 'guest' && (values.guestName.trim() ? `แขก: ${values.guestName.trim()}` : 'กรอกชื่อแขกและข้อมูลติดต่อ')}
            {step === 'payment' && (total ? `ยอดรวม ${formatTHB(total)}${confirmPending ? ' · รอยืนยันการจอง' : ''}` : '')}
          </p>
          <div className="flex items-center gap-2">
            {step === 'stay' && (
              <button type="button" disabled={!canNext} onClick={() => setStep('guest')} className="btn btn-primary">
                ถัดไป
              </button>
            )}
            {step === 'guest' && (
              <>
                <button type="button" onClick={() => setStep('stay')} className="btn btn-quiet">
                  ย้อนกลับ
                </button>
                {guest ? (
                  <button type="button" disabled={busy} onClick={goToGuestPayment} className="btn btn-primary">
                    {busy ? 'กำลังจอง…' : 'จอง'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const found = validateForSubmit(buildFormValues())
                      setErrors(found)
                      if (Object.keys(found).length > 0) return
                      setStep('payment')
                    }}
                    className="btn btn-primary"
                  >
                    ถัดไป
                  </button>
                )}
              </>
            )}
            {step === 'payment' && !payProblem && (
              <>
                <button type="button" disabled={busy} onClick={() => setStep('guest')} className="btn btn-quiet">
                  ย้อนกลับ
                </button>
                {/* โหมดแขก: การจองยังไม่ถูกสร้างจนกว่าจะชำระเงิน จึงไม่มีทางเลือก "เก็บเงินภายหลัง" (เฉพาะหน้าเคาน์เตอร์) */}
                {!guest && (
                  <button type="button" disabled={busy} onClick={saveWithoutPayment} className="btn btn-quiet">
                    เก็บเงินภายหลัง
                  </button>
                )}
                {guest ? (
                  <button type="button" disabled={busy} onClick={() => void payForGuest()} className="btn btn-primary">
                    {busy ? 'กำลังชำระเงิน…' : 'ชำระเงิน & ยืนยันการจอง'}
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={payNow} className="btn btn-primary">
                    {busy ? 'กำลังบันทึก…' : 'ชำระเงิน & สร้างการจอง'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </form>
    </dialog>
  )
}
