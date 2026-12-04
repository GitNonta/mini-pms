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
  expanded,
  onOpen,
}: {
  id: string
  label: string
  value: string
  error?: string
  expanded: boolean
  onOpen: () => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-medium text-ink-soft">
        {label} *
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

/** One day cell. The stay band runs check-in to the night before check-out; both edges get a ring. */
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
  const isToday = day === today
  const isWeekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())

  const tone = isEdge
    ? 'border-2 border-danger font-semibold text-danger'
    : isToday
      ? 'bg-danger font-semibold text-white hover:bg-danger'
      : `hover:bg-canvas ${isWeekend ? 'text-danger' : 'text-ink'}`

  return (
    <div className="relative grid h-9 place-items-center">
      {inBand && (
        <span
          aria-hidden="true"
          className={`absolute inset-y-0.5 inset-x-0 bg-danger-soft ${day === checkIn ? 'left-1 rounded-l-full' : ''} ${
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
  onChange: (field: 'checkIn' | 'checkOut', value: string) => void
}

/**
 * Two-month check-in/check-out calendar, styled after the hotel's front-desk picker.
 * First pick sets check-in; a later second pick sets check-out; picking again starts a new range.
 */
export default function DateRangeField({ checkIn, checkOut, errors, onChange }: Props) {
  const today = todayAtHotel()
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState(() => `${(checkIn || today).slice(0, 7)}-01`)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Re-opening shows the selected month, and Escape or a click outside closes the panel.
  const openCalendar = () => {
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

  const pick = (day: string) => {
    if (!checkIn || checkOut) {
      onChange('checkIn', day)
      onChange('checkOut', '')
    } else if (day <= checkIn) {
      onChange('checkIn', day)
    } else {
      onChange('checkOut', day)
    }
  }

  const months = [anchor, shiftMonth(anchor, 1)]
  const summary =
    checkIn && checkOut
      ? `${formatDate(checkIn)} – ${formatDate(checkOut)} · ${nightsBetween(checkIn, checkOut)} คืน`
      : checkIn
        ? `${formatDate(checkIn)} – เลือกวันเช็คเอาท์`
        : 'เลือกวันเช็คอิน แล้วเลือกวันเช็คเอาท์'

  return (
    <div ref={wrapRef}>
      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
        <Trigger
          id="rf-checkIn"
          label="วันเช็คอิน"
          value={checkIn}
          error={errors?.checkIn}
          expanded={open}
          onOpen={openCalendar}
        />
        <Trigger
          id="rf-checkOut"
          label="วันเช็คเอาท์"
          value={checkOut}
          error={errors?.checkOut}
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
            <div className="grid flex-1 grid-cols-1 sm:grid-cols-2">
              {months.map((m, i) => (
                <p key={m} className={`text-center text-[13.5px] font-semibold ${i ? 'hidden sm:block' : ''}`}>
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

          <div className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {months.map((m, i) => (
              <div key={m} className={i ? 'hidden sm:block' : ''}>
                <div className="grid grid-cols-7">
                  {WEEKDAYS.map((d, idx) => (
                    <span
                      key={d}
                      aria-hidden="true"
                      className={`pb-1 text-center text-[11px] font-medium ${idx === 0 ? 'text-danger' : 'text-ink-mute'}`}
                    >
                      {d}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {calendarWeeks(Number(m.slice(0, 4)), Number(m.slice(5, 7)))
                    .flat()
                    .map((day, idx) =>
                      day ? (
                        <Day key={day} day={day} checkIn={checkIn} checkOut={checkOut} today={today} onPick={pick} />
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
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn border-danger bg-danger text-white hover:brightness-95"
            >
              เสร็จแล้ว
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
