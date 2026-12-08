import type { ReactNode } from 'react'
import type { Room } from '../../api/types'
import { OPERATIONAL_LABEL } from '../../lib/labels'
import { formatTHB } from '../../lib/money'
import { groupRooms } from '../../lib/matrix'
import type { FormErrors, FormValues } from '../../lib/reservationForm'
import { COUNTRY_CODES } from '../../lib/reservationForm'
import DateRangeField from '../../components/DateRangeField'

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-medium text-ink-soft">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1 text-[11px] text-ink-mute">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-[12px] font-medium text-danger">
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
  /** Present only when creating: the pending-hold checkbox is never shown while editing. */
  isCreate?: boolean
  pendingHold?: boolean
  onPendingHoldChange?: (checked: boolean) => void
  /** Wizard guest step: ชื่อแขก เบอร์โทร อีเมล หมายเหตุ เท่านั้น (วัน/ห้อง/จำนวนถูกเลือกไว้แล้วในขั้นที่พัก) */
  guestOnly?: boolean
}

export default function ReservationForm({
  values,
  errors,
  rooms,
  onChange,
  isCreate = false,
  pendingHold = false,
  onPendingHoldChange,
  guestOnly = false,
}: Props) {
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
          className={`field mt-1 ${errors[field] ? 'field-invalid' : ''}`}
        />
      </Field>
    )
  }

  // เบอร์โทรมาตรฐานสากล: dropdown รหัสประเทศ + ช่องเลขภายในประเทศ — บังคับกรอก ระบบตัด 0 ข้างหน้าให้ตอนบันทึก
  const phoneField = () => (
    <Field id="rf-phone" label="เบอร์โทร *" error={errors.phone}>
      <div className="mt-1 flex gap-1.5">
        <select
          id="rf-countryCode"
          aria-label="รหัสประเทศ"
          value={values.countryCode}
          onChange={(e) => onChange('countryCode', e.target.value)}
          className={`field w-[7.5rem] shrink-0 ${errors.phone ? 'field-invalid' : ''}`}
        >
          {COUNTRY_CODES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          id="rf-phone"
          type="tel"
          value={values.phone}
          required
          autoComplete="tel-national"
          inputMode="tel"
          placeholder="081-234-5678"
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={describedBy('rf-phone', errors.phone)}
          onChange={(e) => onChange('phone', e.target.value)}
          className={`field min-w-0 flex-1 ${errors.phone ? 'field-invalid' : ''}`}
        />
      </div>
      <p className="mt-1 text-[11px] text-ink-mute">ระบบบันทึกเป็นรูปแบบสากล +{values.countryCode || '66'}… โดยตัด 0 ข้างหน้าให้อัตโนมัติ</p>
    </Field>
  )

  return (
    <div className="grid gap-x-3 gap-y-3 sm:grid-cols-3 md:grid-cols-6">
      {guestOnly ? (
        <>
          <div className="sm:col-span-2">{text('guestName', 'ชื่อแขก', { required: true, autoComplete: 'name' })}</div>
          <div className="sm:col-span-2">{phoneField()}</div>
          <div className="sm:col-span-2">{text('email', 'อีเมล', { type: 'email', autoComplete: 'email' })}</div>
          <div className="sm:col-span-3 md:col-span-6">
            <Field id="rf-notes" label="หมายเหตุ" error={errors.notes}>
              <textarea
                id="rf-notes"
                rows={2}
                value={values.notes}
                onChange={(e) => onChange('notes', e.target.value)}
                className={`field mt-1 ${errors.notes ? 'field-invalid' : ''}`}
              />
            </Field>
          </div>
        </>
      ) : (
        <>
          <div className="sm:col-span-3 md:col-span-6">
            <Field id="rf-roomId" label="ห้อง *" error={errors.roomId}>
              <select
                id="rf-roomId"
                value={values.roomId}
                required
                aria-invalid={errors.roomId ? true : undefined}
                aria-describedby={describedBy('rf-roomId', errors.roomId)}
                onChange={(e) => onChange('roomId', e.target.value)}
                className={`field mt-1 ${errors.roomId ? 'field-invalid' : ''}`}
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
          <div className="md:col-span-2">{phoneField()}</div>
          <div className="sm:col-span-2">{text('email', 'อีเมล', { type: 'email', autoComplete: 'email' })}</div>
          <div className="md:col-span-2">{text('guestCount', 'จำนวนผู้เข้าพัก', { type: 'number', required: true })}</div>
          <div className="sm:col-span-3 md:col-span-6">
            <DateRangeField
              checkIn={values.checkIn}
              checkOut={values.checkOut}
              errors={{ checkIn: errors.checkIn, checkOut: errors.checkOut }}
              onChange={onChange}
            />
            <p className="mt-1 text-[11px] text-ink-mute">วันเช็คเอาท์ไม่นับเป็นคืนเข้าพัก</p>
          </div>
          <div className="sm:col-span-3 md:col-span-6">
            <Field id="rf-notes" label="หมายเหตุ" error={errors.notes}>
              <textarea
                id="rf-notes"
                rows={2}
                value={values.notes}
                onChange={(e) => onChange('notes', e.target.value)}
                className={`field mt-1 ${errors.notes ? 'field-invalid' : ''}`}
              />
            </Field>
          </div>
        </>
      )}
      {isCreate && !guestOnly && (
        <div className="sm:col-span-3 md:col-span-6">
          <label htmlFor="rf-pending-hold" className="flex cursor-pointer items-center gap-2 pt-1 text-[13px]">
            <input
              id="rf-pending-hold"
              type="checkbox"
              checked={pendingHold}
              onChange={(e) => onPendingHoldChange?.(e.target.checked)}
              className="accent-[#2563eb]"
            />
            <span className="font-medium text-ink">รอยืนยันการจอง</span>
          </label>
          <p className="mt-0.5 pl-6 text-[11px] text-ink-mute">ถ้าไม่ติ๊ก การจองจะถูกยืนยันทันที</p>
        </div>
      )}
    </div>
  )
}