import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAvailableRooms, useRooms } from '../../api/queries'
import type { Money } from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, formatDate, isValidDate, nightsBetween, todayAtHotel } from '../../lib/date'
import { formatTHB, multiplyDecimal } from '../../lib/money'

interface Range {
  checkIn: string
  checkOut: string
}

interface TypeGroup {
  key: string
  name: string
  price: Money
  rooms: number
}

function validate({ checkIn, checkOut }: Range): { checkIn?: string; checkOut?: string } {
  const errors: { checkIn?: string; checkOut?: string } = {}
  if (!isValidDate(checkIn)) errors.checkIn = 'เลือกวันเช็คอิน'
  if (!isValidDate(checkOut)) errors.checkOut = 'เลือกวันเช็คเอาท์'
  if (!errors.checkIn && !errors.checkOut && checkOut <= checkIn) errors.checkOut = 'วันเช็คเอาท์ต้องหลังวันเช็คอิน'
  return errors
}

/**
 * หน้าจองตรงฝั่งแขก (P3.1) — อ่านห้องว่างจริงจาก GET /api/rooms/available เท่านั้น
 * ไม่มีการสร้าง แก้ไข หรือยกเลิกการจองจากหน้านี้ และไม่แสดงเลขห้อง (ดู DIRECT_BOOKING_SPEC.md §5)
 */
export default function BookingSearchPage() {
  const today = todayAtHotel()
  const initial: Range = { checkIn: addDays(today, 1), checkOut: addDays(today, 3) }

  const [draft, setDraft] = useState<Range>(initial)
  const [applied, setApplied] = useState<Range>(initial)
  const [errors, setErrors] = useState<{ checkIn?: string; checkOut?: string }>({})

  const nights = nightsBetween(applied.checkIn, applied.checkOut)
  const avail = useAvailableRooms(applied.checkIn, applied.checkOut, true)
  const rooms = useRooms()

  const typeById = new Map((rooms.data ?? []).map((room) => [room.id, room.roomType]))
  const groups: TypeGroup[] = []
  for (const room of avail.data ?? []) {
    const type = typeById.get(room.id)
    const key = type?.code ?? 'OTHER'
    const group = groups.find((g) => g.key === key)
    if (group) group.rooms += 1
    else groups.push({ key, name: type?.name ?? 'ห้องพัก', price: room.basePrice, rooms: 1 })
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const found = validate(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) setApplied(draft)
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-sheet">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <span className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-[10px] bg-brand text-[13px] font-semibold text-white">
              30
            </span>
            <span>
              <span className="block text-sm font-semibold">Mini Hotel</span>
              <span className="block text-[11px] text-ink-mute">จองห้องพักโดยตรง · ไม่ผ่านตัวแทน</span>
            </span>
          </span>
          <Link to="/" className="btn btn-quiet h-8 text-xs">
            หน้าหลังบ้าน (พนักงาน)
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.015em]">จองห้องพักโดยตรงกับโรงแรม</h1>
        <p className="mt-1 text-[13px] leading-snug text-ink-soft">
          เลือกวันเข้าพักเพื่อดูห้องว่างและราคาจริงจากระบบหน้าเคาน์เตอร์
        </p>

        <form onSubmit={submit} noValidate className="card mt-5 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="guest-checkIn" className="block text-[12.5px] font-medium text-ink-soft">
              วันเช็คอิน
            </label>
            <input
              id="guest-checkIn"
              type="date"
              value={draft.checkIn}
              min={today}
              aria-invalid={errors.checkIn ? true : undefined}
              aria-describedby={errors.checkIn ? 'guest-checkIn-error' : undefined}
              onChange={(event) => setDraft({ ...draft, checkIn: event.target.value })}
              className={`field mt-1 ${errors.checkIn ? 'field-invalid' : ''}`}
            />
            {errors.checkIn && (
              <p id="guest-checkIn-error" className="mt-1 text-[12px] font-medium text-danger">
                {errors.checkIn}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="guest-checkOut" className="block text-[12.5px] font-medium text-ink-soft">
              วันเช็คเอาท์
            </label>
            <input
              id="guest-checkOut"
              type="date"
              value={draft.checkOut}
              min={draft.checkIn ? addDays(draft.checkIn, 1) : today}
              aria-invalid={errors.checkOut ? true : undefined}
              aria-describedby={errors.checkOut ? 'guest-checkOut-error' : undefined}
              onChange={(event) => setDraft({ ...draft, checkOut: event.target.value })}
              className={`field mt-1 ${errors.checkOut ? 'field-invalid' : ''}`}
            />
            {errors.checkOut && (
              <p id="guest-checkOut-error" className="mt-1 text-[12px] font-medium text-danger">
                {errors.checkOut}
              </p>
            )}
          </div>
          <button type="submit" className="btn btn-primary h-10">
            ดูห้องว่าง
          </button>
        </form>

        <section aria-live="polite" className="mt-6">
          <h2 className="text-[15px] font-semibold">
            ห้องว่าง {formatDate(applied.checkIn)} – {formatDate(applied.checkOut)} · {nights} คืน
          </h2>

          {avail.isPending && <LoadingState label="กำลังตรวจห้องว่าง" />}
          {avail.isError && <ErrorState error={avail.error} onRetry={() => avail.refetch()} />}
          {avail.isSuccess && groups.length === 0 && (
            <EmptyState title="ไม่มีห้องว่างในช่วงวันที่เลือก">
              ลองเลื่อนวันเข้าพัก หรือติดต่อพนักงานต้อนรับเพื่อรอคิว
            </EmptyState>
          )}

          {avail.isSuccess && groups.length > 0 && (
            <>
              <p className="mt-1 text-[12px] text-ink-mute">เหลือทั้งหมด {avail.data.length} ห้อง</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-3">
                {groups.map((group) => {
                  const total = multiplyDecimal(group.price, nights)
                  return (
                    <li key={group.key} className="card p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-mute">{group.key}</p>
                      <p className="mt-1 text-[15px] font-semibold">{group.name}</p>
                      <p className="mt-2 text-[13px] text-ink-soft">
                        {formatTHB(group.price)} / คืน
                      </p>
                      <p className="mt-1 text-[12px] text-ink-mute">เหลือ {group.rooms} ห้อง</p>
                      {total && (
                        <p className="mt-3 border-t border-line pt-2 text-[13px] font-medium">
                          รวม {nights} คืน {formatTHB(total)}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        <p className="mt-8 rounded-lg border border-line bg-sheet px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
          หน้านี้แสดงข้อมูลห้องว่างเท่านั้น ยังไม่เปิดรับจองออนไลน์ — ติดต่อพนักงานต้อนรับเพื่อยืนยันการจอง
          เจ้าหน้าที่จะยืนยันและเก็บมัดจำให้ในระบบ
        </p>
      </main>
    </div>
  )
}
