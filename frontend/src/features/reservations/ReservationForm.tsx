import type { ReactNode } from 'react'
import type { Room } from '../../api/types'
import { isValidDate, nightsBetween } from '../../lib/date'
import { OPERATIONAL_LABEL } from '../../lib/labels'
import { formatTHB, multiplyDecimal } from '../../lib/money'
import { groupRooms } from '../../lib/matrix'
import type { FormErrors, FormValues } from '../../lib/reservationForm'

const INPUT = 'mt-1 w-full rounded border bg-white px-2 py-1.5'

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-800">
          {error}
        </p>
      )}
    </div>
  )
}

function describedBy(id: string, error?: string, hint?: string) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined
}

interface Props {
  values: FormValues
  errors: FormErrors
  rooms: Room[]
  onChange: (field: keyof FormValues, value: string) => void
}

export default function ReservationForm({ values, errors, rooms, onChange }: Props) {
  const text = (field: keyof FormValues, label: string, opts: { type?: string; required?: boolean; hint?: string; autoComplete?: string } = {}) => {
    const id = `rf-${field}`
    return (
      <Field id={id} label={label + (opts.required ? ' *' : '')} error={errors[field]} hint={opts.hint}>
        <input
          id={id}
          type={opts.type ?? 'text'}
          value={values[field]}
          required={opts.required}
          autoComplete={opts.autoComplete ?? 'off'}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={describedBy(id, errors[field], opts.hint)}
          onChange={(e) => onChange(field, e.target.value)}
          className={`${INPUT} ${errors[field] ? 'border-red-700' : 'border-slate-400'}`}
        />
      </Field>
    )
  }

  const nights = isValidDate(values.checkIn) && isValidDate(values.checkOut) ? nightsBetween(values.checkIn, values.checkOut) : 0
  const selected = rooms.find((r) => String(r.id) === values.roomId)
  const estimate = nights > 0 && selected ? multiplyDecimal(selected.basePrice, nights) : null

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field id="rf-roomId" label="ห้อง *" error={errors.roomId}>
          <select
            id="rf-roomId"
            value={values.roomId}
            required
            aria-invalid={errors.roomId ? true : undefined}
            aria-describedby={describedBy('rf-roomId', errors.roomId)}
            onChange={(e) => onChange('roomId', e.target.value)}
            className={`${INPUT} ${errors.roomId ? 'border-red-700' : 'border-slate-400'}`}
          >
            <option value="">เลือกห้อง</option>
            {groupRooms(rooms).map((g) => (
              <optgroup key={g.code} label={g.name}>
                {g.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomNumber} · {formatTHB(r.basePrice)}/คืน{r.operationalStatus === 'OUT_OF_SERVICE' ? ` (${OPERATIONAL_LABEL.OUT_OF_SERVICE})` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
      </div>
      <div className="sm:col-span-2">{text('guestName', 'ชื่อแขก', { required: true, autoComplete: 'name' })}</div>
      {text('phone', 'เบอร์โทร', { type: 'tel', autoComplete: 'tel' })}
      {text('email', 'อีเมล', { type: 'email', autoComplete: 'email' })}
      {text('checkIn', 'วันเช็คอิน', { type: 'date', required: true })}
      {text('checkOut', 'วันเช็คเอาท์', { type: 'date', required: true, hint: 'วันเช็คเอาท์ไม่นับเป็นคืนเข้าพัก' })}
      {text('guestCount', 'จำนวนผู้เข้าพัก', { type: 'number', required: true })}
      <div className="rounded border border-slate-200 bg-slate-50 p-3 text-sm" aria-live="polite">
        <p className="font-medium">จำนวนคืน: {nights > 0 ? nights : '-'}</p>
        <p>ยอดประมาณการ: {estimate ? formatTHB(estimate) : '-'}</p>
        <p className="mt-1 text-xs text-slate-600">ประมาณจากราคามาตรฐานของห้อง เซิร์ฟเวอร์เป็นผู้คำนวณยอดจริงเมื่อบันทึก</p>
      </div>
      <div className="sm:col-span-2">
        <Field id="rf-notes" label="หมายเหตุ" error={errors.notes}>
          <textarea id="rf-notes" rows={2} value={values.notes} onChange={(e) => onChange('notes', e.target.value)} className={`${INPUT} border-slate-400`} />
        </Field>
      </div>
    </div>
  )
}
