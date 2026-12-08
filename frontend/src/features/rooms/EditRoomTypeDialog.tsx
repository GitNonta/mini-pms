import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useUpdateRoomType } from '../../api/mutations'
import type { RoomType } from '../../api/types'
import { describeError } from '../../lib/errors'
import { XIcon } from '../../components/icons'

interface Props {
  roomType: RoomType
  onClose: () => void
  onSaved: (message: string) => void
}

/**
 * แก้ไขประเภทห้อง: ชื่อประเภท, ราคาพื้นฐานต่อคืน และจำนวนแขกสูงสุดเริ่มต้น
 * การเปลี่ยนราคามีผลกับการจองใหม่ ส่วนการจองที่บันทึกไว้ผูกกับราคาเดิม
 */
export default function EditRoomTypeDialog({ roomType, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const [name, setName] = useState(roomType.name)
  const [basePrice, setBasePrice] = useState(roomType.basePrice)
  const [maxGuests, setMaxGuests] = useState(String(roomType.maxGuests))
  const [errors, setErrors] = useState<{ name?: string; basePrice?: string; maxGuests?: string }>({})
  const [serverError, setServerError] = useState<string | null>(null)

  const update = useUpdateRoomType()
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

  const validate = (): boolean => {
    const found: { name?: string; basePrice?: string; maxGuests?: string } = {}
    if (!name.trim()) found.name = 'กรอกชื่อประเภทห้อง'
    else if (name.trim().length > 50) found.name = 'ชื่อยาวได้ถึง 50 ตัวอักษร'
    if (!/^\d+(\.\d{1,2})?$/.test(basePrice) || Number(basePrice) <= 0) found.basePrice = 'ราคาต้องเป็นตัวเลขมากกว่า 0 เช่น 1800 หรือ 1800.00'
    const guests = Number(maxGuests)
    if (!Number.isInteger(guests) || guests < 1 || guests > 20) found.maxGuests = 'จำนวนแขกต้องเป็น 1–20'
    setErrors(found)
    return Object.keys(found).length === 0
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setServerError(null)
    if (!validate()) return
    const payload: Record<string, unknown> = {}
    if (name.trim() !== roomType.name) payload.name = name.trim()
    // จัดรูปทศนิยม 2 ตำแหน่งตามสัญญาเงิน (สตริงทศนิยม ไม่ใช้ float)
    const normalizedPrice = Number(basePrice).toFixed(2)
    if (normalizedPrice !== roomType.basePrice) payload.basePrice = normalizedPrice
    if (Number(maxGuests) !== roomType.maxGuests) payload.maxGuests = Number(maxGuests)

    if (Object.keys(payload).length === 0) {
      dialogRef.current?.close()
      return
    }
    update.mutate(
      { id: roomType.id, payload },
      {
        onSuccess: (updated) => {
          onSaved(`บันทึกการแก้ไขประเภทห้อง ${updated.name} แล้ว`)
          dialogRef.current?.close()
        },
        onError: (error) => setServerError(describeError(error)),
      },
    )
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="ert-title"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-[28rem] overflow-hidden rounded-[20px] border border-line bg-surface p-0 text-ink shadow-sheet backdrop:bg-ink/45 backdrop:backdrop-blur-[2px]"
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
        <h2 id="ert-title" className="mt-1 pr-12 text-xl font-semibold tracking-tight">
          แก้ไขประเภทห้อง {roomType.name}
        </h2>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="ert-name" className="block text-[13px] font-medium">
              ชื่อประเภทห้อง
            </label>
            <input
              id="ert-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setErrors((er) => ({ ...er, name: undefined }))
              }}
              aria-invalid={Boolean(errors.name)}
              maxLength={50}
              className="field mt-1 h-10 w-full text-[13px]"
            />
            {errors.name && (
              <p className="mt-1 text-[12px] font-medium text-danger">{errors.name}</p>
            )}
          </div>

          <div>
            <label htmlFor="ert-price" className="block text-[13px] font-medium">
              ราคาพื้นฐานต่อคืน (บาท)
            </label>
            <input
              id="ert-price"
              type="text"
              inputMode="decimal"
              value={basePrice}
              onChange={(e) => {
                setBasePrice(e.target.value)
                setErrors((er) => ({ ...er, basePrice: undefined }))
              }}
              aria-invalid={Boolean(errors.basePrice)}
              className="field mt-1 h-10 w-full text-[13px]"
            />
            {errors.basePrice ? (
              <p className="mt-1 text-[12px] font-medium text-danger">{errors.basePrice}</p>
            ) : (
              <p className="mt-1 text-[12px] text-ink-mute">
                ใช้เป็นราคาเริ่มต้นของการจองใหม่ การจองที่บันทึกไว้ยังใช้ราคาเดิม
              </p>
            )}
          </div>

          <div>
            <label htmlFor="ert-guests" className="block text-[13px] font-medium">
              จำนวนแขกสูงสุดเริ่มต้น
            </label>
            <input
              id="ert-guests"
              type="number"
              min={1}
              max={20}
              value={maxGuests}
              onChange={(e) => {
                setMaxGuests(e.target.value)
                setErrors((er) => ({ ...er, maxGuests: undefined }))
              }}
              aria-invalid={Boolean(errors.maxGuests)}
              className="field mt-1 h-10 w-full text-[13px]"
            />
            {errors.maxGuests ? (
              <p className="mt-1 text-[12px] font-medium text-danger">{errors.maxGuests}</p>
            ) : (
              <p className="mt-1 text-[12px] text-ink-mute">
                คือจำนวนแขกสูงสุดที่ห้องประเภทนี้รับได้ (คน/ห้อง) — ห้องที่ยังไม่ได้ตั้งค่าเองจะใช้ค่านี้ และห้องแต่ละห้องตั้งทับได้ในหน้ารายการห้อง
              </p>
            )}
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
