import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { useUpdateRoom } from '../../api/mutations'
import type { Room, RoomType } from '../../api/types'
import { describeError } from '../../lib/errors'
import { XIcon } from '../../components/icons'

interface Props {
  room: Room
  roomTypes: RoomType[]
  onClose: () => void
  onSaved: (message: string) => void
}

interface FormValues {
  roomNumber: string
  roomTypeId: string
  maxGuests: string
  operationalStatus: 'ACTIVE' | 'OUT_OF_SERVICE'
  isActive: boolean
}

/**
 * แก้ไขห้องเดียว: เลขห้อง (ชื่อห้อง), ประเภทห้อง, จำนวนแขกสูงสุดที่รองรับ และสถานะการใช้งาน
 * PATCH บางส่วนตามสัญญา API 4.4 — ส่งเฉพาะฟิลด์ที่เปลี่ยนจากค่าเดิม
 */
export default function EditRoomDialog({ room, roomTypes, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const [values, setValues] = useState<FormValues>({
    roomNumber: room.roomNumber,
    roomTypeId: String(room.roomTypeId),
    maxGuests: String(room.maxGuests),
    operationalStatus: room.operationalStatus,
    isActive: room.isActive,
  })
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  const update = useUpdateRoom()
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

  const change = (field: keyof FormValues, value: string | boolean) => {
    setValues((v) => ({ ...v, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  const validate = (): boolean => {
    const found: Partial<Record<keyof FormValues, string>> = {}
    const number = values.roomNumber.trim()
    if (!number) found.roomNumber = 'กรอกเลข/ชื่อห้อง'
    else if (number.length > 10) found.roomNumber = 'เลขห้องยาวได้ถึง 10 ตัวอักษร'
    const guests = Number(values.maxGuests)
    if (!Number.isInteger(guests) || guests < 1 || guests > 20) found.maxGuests = 'จำนวนแขกต้องเป็น 1–20'
    setErrors(found)
    return Object.keys(found).length === 0
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setServerError(null)
    if (!validate()) return
    // ส่งเฉพาะฟิลด์ที่แก้จริง (PATCH บางส่วน)
    const payload: Record<string, unknown> = {}
    if (values.roomNumber.trim() !== room.roomNumber) payload.roomNumber = values.roomNumber.trim()
    if (Number(values.roomTypeId) !== room.roomTypeId) payload.roomTypeId = Number(values.roomTypeId)
    if (Number(values.maxGuests) !== room.maxGuests) payload.maxGuests = Number(values.maxGuests)
    if (values.operationalStatus !== room.operationalStatus) payload.operationalStatus = values.operationalStatus
    if (values.isActive !== room.isActive) payload.isActive = values.isActive

    if (Object.keys(payload).length === 0) {
      dialogRef.current?.close()
      return
    }
    update.mutate(
      { id: room.id, payload },
      {
        onSuccess: (updated) => {
          onSaved(`บันทึกการแก้ไขห้อง ${updated.roomNumber} แล้ว`)
          dialogRef.current?.close()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'ROOM_NUMBER_TAKEN') {
            setServerError(`เลขห้อง ${values.roomNumber.trim()} ถูกใช้แล้ว กรุณาใช้เลขอื่น`)
            return
          }
          setServerError(describeError(error))
        },
      },
    )
  }

  const selectedType = roomTypes.find((t) => String(t.id) === values.roomTypeId)

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="er-title"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-[30rem] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={submit} noValidate className="relative p-4 sm:p-5">
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="ปิดหน้าต่าง"
          title="ปิด"
          className="absolute right-4 top-2 grid size-11 place-items-center rounded-full bg-surface/95 text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger sm:right-5 sm:top-3"
        >
          <XIcon size={26} strokeWidth={2.6} />
        </button>

        <p className="section-label">จัดการห้องพัก</p>
        <h2 id="er-title" className="mt-1 pr-12 text-xl font-semibold tracking-tight">
          แก้ไขห้อง {room.roomNumber}
        </h2>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="er-number" className="block text-[13px] font-medium">
              เลข/ชื่อห้อง
            </label>
            <input
              id="er-number"
              type="text"
              value={values.roomNumber}
              onChange={(e) => change('roomNumber', e.target.value)}
              aria-invalid={Boolean(errors.roomNumber)}
              aria-describedby={errors.roomNumber ? 'er-number-error' : undefined}
              maxLength={10}
              className="field mt-1 h-10 w-full text-[13px]"
            />
            {errors.roomNumber && (
              <p id="er-number-error" className="mt-1 text-[12px] font-medium text-danger">
                {errors.roomNumber}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="er-type" className="block text-[13px] font-medium">
              ประเภทห้อง
            </label>
            <select
              id="er-type"
              value={values.roomTypeId}
              onChange={(e) => change('roomTypeId', e.target.value)}
              className="field mt-1 h-10 w-full text-[13px]"
            >
              {roomTypes.map((type) => (
                <option key={type.id} value={String(type.id)}>
                  {type.name} · {type.basePrice} บาท/คืน · รองรับ {type.maxGuests} คน
                </option>
              ))}
            </select>
            {selectedType && Number(values.roomTypeId) !== room.roomTypeId && (
              <p className="mt-1 text-[12px] text-warn">
                การจองที่มีอยู่จะถูกคิดราคาใหม่ตามประเภท {selectedType.name} เมื่อมีการแก้ไขการจองครั้งถัดไป
              </p>
            )}
          </div>

          <div>
            <label htmlFor="er-guests" className="block text-[13px] font-medium">
              จำนวนแขกสูงสุดที่รองรับ
            </label>
            <input
              id="er-guests"
              type="number"
              min={1}
              max={20}
              value={values.maxGuests}
              onChange={(e) => change('maxGuests', e.target.value)}
              aria-invalid={Boolean(errors.maxGuests)}
              aria-describedby={errors.maxGuests ? 'er-guests-error' : 'er-guests-hint'}
              className="field mt-1 h-10 w-full text-[13px]"
            />
            {errors.maxGuests ? (
              <p id="er-guests-error" className="mt-1 text-[12px] font-medium text-danger">
                {errors.maxGuests}
              </p>
            ) : (
              <p id="er-guests-hint" className="mt-1 text-[12px] text-ink-mute">
                ปกติประเภท {selectedType?.name ?? room.roomType.name} รองรับ {selectedType?.maxGuests ?? room.maxGuests} คน/ห้อง — เปลี่ยนได้เฉพาะห้องนี้
              </p>
            )}
          </div>

          <div>
            <span className="block text-[13px] font-medium">สถานะการใช้งาน</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={values.operationalStatus === 'ACTIVE'}
                onClick={() => change('operationalStatus', 'ACTIVE')}
                className={values.operationalStatus === 'ACTIVE' ? 'chip chip-on' : 'chip'}
              >
                เปิดให้บริการ
              </button>
              <button
                type="button"
                aria-pressed={values.operationalStatus === 'OUT_OF_SERVICE'}
                onClick={() => change('operationalStatus', 'OUT_OF_SERVICE')}
                className={values.operationalStatus === 'OUT_OF_SERVICE' ? 'chip chip-on' : 'chip'}
              >
                ปิดซ่อม
              </button>
            </div>
            <label className="mt-2 flex items-center gap-2 text-[13px] text-ink-soft">
              <input
                type="checkbox"
                checked={values.isActive}
                onChange={(e) => change('isActive', e.target.checked)}
                className="size-4"
              />
              แสดงในระบบ (ห้องปิดใช้งานจะไม่ถูกจองใหม่)
            </label>
          </div>
        </div>

        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className={`mt-3 rounded-lg border px-3 py-2 text-[12.5px] font-medium ${
            serverError ? 'border-danger/40 bg-danger-soft text-danger' : 'hidden'
          }`}
        >
          {serverError}
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => dialogRef.current?.close()} className="btn btn-quiet h-10 px-4 text-[13px]">
            ยกเลิก
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary h-10 px-4 text-[13px] disabled:opacity-60">
            {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
