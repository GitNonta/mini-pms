import { useEffect, useRef, useState } from 'react'
import { addDays, calendarWeeks, formatDate, formatDateLong, nightsBetween, todayAtHotel } from '../lib/date'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
function monthLabel(iso: string): string {
  return new Intl.DateTimeFormat('th-TH-u-ca-gregory', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(
    new Date(`${iso.slice(0, 7)}-01T00:00:00Z`),
  )
}
function shiftMonth(iso: string, delta: number): string {
  const [y, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 10)
}
function Trigger({
  id,
  label,
  value,
  error,
  required,
  expanded,
  onOpen,
}: {
  id: string
  label: string
  value: string
  error?: string
  required?: boolean
  expanded: boolean
  onOpen: () => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-medium text-ink-soft">
        {label} {required ? '*' : ''}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onClick={onOpen}
        className={`field mt-1 flex items-center justify-between gap-2 text-left ${error ? 'field-invalid' : ''}`}
      >
        <span className={`tabular-nums ${value ? '' : 'text-ink-mute'}`}>{value ? formatDate(value) : 'เลือกวันที่'}</span>
        <CalendarIcon size={16} className="shrink-0 text-ink-mute" />
      </button>
      {error && (
        <p id={`${id}-error`} className="mt-1 text-[12px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
/** ช่องหนึ่งวัน ปลายช่วงเป็นวงกลมเขียวเข้ม คืนกลางช่วงเป็นแถบเขียวอ่อน วันที่ผ่านมาแล้วกดไม่ได้ */
function Day({
  day,
  checkIn,
  checkOut,
  today,
  onPick,
}: {
  day: string
  checkIn: string
  checkOut: string
  today: string
  onPick: (day: string) => void
}) {
  const inBand = !!checkIn && !!checkOut && day >= checkIn && day < checkOut
  const isEdge = day === checkIn || day === checkOut
  const isPast = day < today
  // ปฏิทินแบบเคาน์เตอร์ (ภาพอ้างอิง): วันที่ผ่านมาแล้วจองไม่ได้ แสดงเป็นสีเทาจาง
  if (isPast) {
    return (
      <div className="relative grid h-9 place-items-center">
        <span aria-hidden="true" className="grid size-9 place-items-center text-[13px] tabular-nums text-ink-mute/50">
          {Number(day.slice(8))}
        </span>
      </div>
    )
  }
  const tone = isEdge ? 'bg-brand font-semibold text-white hover:bg-brand-dark' : 'hover:bg-brand-soft text-ink'
  return (
    <div className="relative grid h-9 place-items-center">
      {inBand && !isEdge && (
        <span
          aria-hidden="true"
          className={`absolute inset-y-0.5 inset-x-0 bg-brand-soft ${day === addDays(checkIn, 1) ? 'left-1 rounded-l-full' : ''} ${
            day === addDays(checkOut, -1) ? 'right-1 rounded-r-full' : ''
          }`}
        />
      )}
      <button
        type="button"
        onClick={() => onPick(day)}
        aria-label={formatDateLong(day)}
        aria-pressed={isEdge}
        className={`relative grid size-9 place-items-center rounded-full text-[13px] tabular-nums transition-colors ${tone}`}
      >
        {Number(day.slice(8))}
      </button>
    </div>
  )
}
interface Props {
  checkIn: string
  checkOut: string
  errors?: { checkIn?: string; checkOut?: string }
  required?: boolean
  idPrefix?: string
  onChange: (field: 'checkIn' | 'checkOut', value: string) => void
}
/**
 * ปฏิทินเลือกวันเข้า/ออกสองเดือนเคียงกัน ตามรูปแบบเคาน์เตอร์ (ภาพอ้างอิง)
 * เลือกครั้งแรกเป็นวันเข้า ครั้งที่สองเป็นวันออก เลือกซ้ำเริ่มช่วงใหม่ กดยืนยันค่อยอัปเดตฟอร์ม
 */
export default function DateRangeField({ checkIn, checkOut, errors, required = true, idPrefix = 'rf', onChange }: Props) {
  const today = todayAtHotel()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ checkIn: string; checkOut: string } | null>(null)
  const [anchor, setAnchor] = useState(() => `${(checkIn || today).slice(0, 7)}-01`)
  const wrapRef = useRef<HTMLDivElement>(null)
  // เปิดใหม่แสดงเดือนที่เลือกไว้ ร่างใหม่เริ่มจากค่าที่ฟอร์มมีอยู่ Escape/คลิกนอกแผงปิดโดยยกเลิกร่าง
  const openCalendar = () => {
    setDraft(null)
    setAnchor(`${(checkIn || today).slice(0, 7)}-01`)
    setOpen(true)
  }
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])
  const shown = draft ?? { checkIn, checkOut }
  // ใช้ functional update เพราะคลิกวันที่สองอาจเกิดก่อน re-render รอบแรก ต้องอ่านร่างล่าสุดเสมอ
  const pick = (day: string) => {
    setDraft((prev) => {
      const base = prev ?? { checkIn, checkOut }
      if (!base.checkIn || base.checkOut) return { checkIn: day, checkOut: '' }
      if (day <= base.checkIn) return { ...base, checkIn: day }
      return { ...base, checkOut: day }
    })
  }
  const reset = () => {
    setDraft({ checkIn: '', checkOut: '' })
    setAnchor(`${today.slice(0, 7)}-01`)
  }
  // "ยืนยัน" ส่งช่วงที่ร่างไว้ขึ้นฟอร์ม "รีเซ็ต" ล้างเฉพาะในแผง ไม่กระทบฟอร์มจนกดยืนยัน
  const confirm = () => {
    if (draft) {
      onChange('checkIn', draft.checkIn)
      onChange('checkOut', draft.checkOut)
      setDraft(null)
    }
    setOpen(false)
  }
  const months = [anchor, shiftMonth(anchor, 1)]
  const summary =
    shown.checkIn && shown.checkOut
      ? `${formatDate(shown.checkIn)} – ${formatDate(shown.checkOut)} · ${nightsBetween(shown.checkIn, shown.checkOut)} คืน`
      : shown.checkIn
        ? `${formatDate(shown.checkIn)} – เลือกวันเช็คเอาท์`
        : 'เลือกวันเช็คอิน แล้วเลือกวันเช็คเอาท์'
  return (
    <div ref={wrapRef}>
      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
        <Trigger
          id={`${idPrefix}-checkIn`}
          label="วันเช็คอิน"
          value={checkIn}
          error={errors?.checkIn}
          required={required}
          expanded={open}
          onOpen={openCalendar}
        />
        <Trigger
          id={`${idPrefix}-checkOut`}
          label="วันเช็คเอาท์"
          value={checkOut}
          error={errors?.checkOut}
          required={required}
          expanded={open}
          onOpen={openCalendar}
        />
      </div>
      {open && (
        <div
          role="group"
          aria-label="ปฏิทินเลือกวันเข้าพัก"
          className="mt-2 rounded-lg border border-line bg-surface p-2.5 shadow-card sm:p-3.5"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              onClick={() => setAnchor((a) => shiftMonth(a, -1))}
              className="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-ink"
            >
              <ChevronLeftIcon size={18} />
            </button>
            <div className="grid flex-1 grid-cols-2">
              {months.map((m) => (
                <p key={m} className="text-center text-[13.5px] font-semibold">
                  {monthLabel(m)}
                </p>
              ))}
            </div>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              onClick={() => setAnchor((a) => shiftMonth(a, 1))}
              className="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-canvas hover:text-ink"
            >
              <ChevronRightIcon size={18} />
            </button>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-4">
            {months.map((m) => (
              <div key={m}>
                <div className="grid grid-cols-7">
                  {WEEKDAYS.map((d) => (
                    <span key={d} aria-hidden="true" className="pb-1 text-center text-[11px] font-medium text-ink-mute">
                      {d}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {calendarWeeks(Number(m.slice(0, 4)), Number(m.slice(5, 7)))
                    .flat()
                    .map((day, idx) =>
                      day ? (
                        <Day key={day} day={day} checkIn={shown.checkIn} checkOut={shown.checkOut} today={today} onPick={pick} />
                      ) : (
                        <span key={`pad-${m}-${idx}`} aria-hidden="true" className="h-9" />
                      ),
                    )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
            <p className="text-[11.5px] text-ink-mute">{summary}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={reset} className="btn btn-quiet">
                รีเซ็ต
              </button>
              <button type="button" onClick={confirm} className="btn btn-primary">
                ยืนยัน
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}