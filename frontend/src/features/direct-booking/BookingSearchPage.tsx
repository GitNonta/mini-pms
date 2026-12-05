import { useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { useCreateReservation } from '../../api/mutations'
import { useAvailableRooms, useRooms } from '../../api/queries'
import type { Money, Reservation } from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import HotelGallery from './HotelGallery'
import RoomPhotoStrip from './RoomPhotoStrip'
import {
  addDays,
  formatDate,
  formatTimeAtHotel,
  isValidDate,
  nightsBetween,
  todayAtHotel,
} from '../../lib/date'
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
  /** ห้องแรกที่ว่างของประเภทนี้ — ใช้เป็น roomId ตอนขอถือห้อง */
  roomId: number
}

interface GuestForm {
  guestName: string
  phone: string
  email: string
  guestCount: string
}

const EMPTY_GUEST: GuestForm = { guestName: '', phone: '', email: '', guestCount: '2' }

function validate({ checkIn, checkOut }: Range): { checkIn?: string; checkOut?: string } {
  const errors: { checkIn?: string; checkOut?: string } = {}
  if (!isValidDate(checkIn)) errors.checkIn = 'เลือกวันเช็คอิน'
  if (!isValidDate(checkOut)) errors.checkOut = 'เลือกวันเช็คเอาท์'
  if (!errors.checkIn && !errors.checkOut && checkOut <= checkIn) errors.checkOut = 'วันเช็คเอาท์ต้องหลังวันเช็คอิน'
  return errors
}

function validateGuest(values: GuestForm): Partial<Record<keyof GuestForm, string>> {
  const errors: Partial<Record<keyof GuestForm, string>> = {}
  if (!values.guestName.trim()) errors.guestName = 'กรุณากรอกชื่อผู้เข้าพัก'
  // เจ้าหน้าที่ต้องโทรยืนยัน/แจ้งเรื่องห้อง จึงต้องมีเบอร์ติดต่อ (DIRECT_BOOKING_SPEC.md §6)
  if (!values.phone.trim()) errors.phone = 'กรุณากรอกเบอร์โทรศัพท์'
  if (values.email.trim() && !/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = 'รูปแบบอีเมลไม่ถูกต้อง'
  if (!/^\d+$/.test(values.guestCount) || Number(values.guestCount) < 1) errors.guestCount = 'จำนวนผู้เข้าพักต้องตั้งแต่ 1 คน'
  return errors
}

/** ข้อความภาษาแขก ไม่ใช่รหัส error ดิบ (DIRECT_BOOKING_SPEC.md §9 ข้อ 8) */
function holdErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'RESERVATION_CONFLICT') return 'ห้องประเภทนี้เพิ่งถูกจองไปแล้ว กรุณาเลือกประเภทห้องอื่น'
    if (error.code === 'ROOM_NOT_BOOKABLE') return 'ห้องนี้ปิดปรับปรุงอยู่ กรุณาเลือกประเภทห้องอื่น'
  }
  return 'ขออภัย ระบบถือห้องไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือโทรหาโรงแรม'
}

/**
 * หน้าจองตรงฝั่งแขก (P3.1 อ่านห้องว่าง + P3.2 ขอถือห้อง 15 นาที)
 * ใช้ endpoint เดิมของสัญญา: GET /api/rooms/available (§4.5) และ POST /api/reservations
 * ด้วย status=PENDING + source=DIRECT (§4.7) — ไม่มี public endpoint และไม่รับชำระเงินออนไลน์
 */
export default function BookingSearchPage() {
  const today = todayAtHotel()
  const initial: Range = { checkIn: addDays(today, 1), checkOut: addDays(today, 3) }

  const [draft, setDraft] = useState<Range>(initial)
  const [applied, setApplied] = useState<Range>(initial)
  const [errors, setErrors] = useState<{ checkIn?: string; checkOut?: string }>({})
  const resultsRef = useRef<HTMLElement>(null)

  const [holdType, setHoldType] = useState<TypeGroup | null>(null)
  const [guest, setGuest] = useState<GuestForm>(EMPTY_GUEST)
  const [guestErrors, setGuestErrors] = useState<Partial<Record<keyof GuestForm, string>>>({})
  const [hold, setHold] = useState<Reservation | null>(null)
  const [holdError, setHoldError] = useState<string | null>(null)
  const createHold = useCreateReservation()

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
    else groups.push({ key, name: type?.name ?? 'ห้องพัก', price: room.basePrice, rooms: 1, roomId: room.id })
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const found = validate(draft)
    setErrors(found)
    if (Object.keys(found).length === 0) {
      setApplied(draft)
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      resultsRef.current?.scrollIntoView?.({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    }
  }

  const openHold = (group: TypeGroup) => {
    setHoldType(group)
    setGuestErrors({})
    setHoldError(null)
  }

  const submitHold = (event: React.FormEvent) => {
    event.preventDefault()
    if (!holdType) return
    const found = validateGuest(guest)
    setGuestErrors(found)
    if (Object.keys(found).length > 0) return

    setHoldError(null)
    createHold.mutate(
      {
        roomId: holdType.roomId,
        guestName: guest.guestName.trim(),
        phone: guest.phone.trim(),
        email: guest.email.trim() || null,
        checkIn: applied.checkIn,
        checkOut: applied.checkOut,
        guestCount: Number(guest.guestCount),
        notes: null,
        status: 'PENDING',
        source: 'DIRECT',
      },
      {
        onSuccess: (reservation) => {
          setHold(reservation)
          setHoldType(null)
        },
        onError: (error) => setHoldError(holdErrorMessage(error)),
      },
    )
  }

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-sheet">
        <div className="flex w-full items-center gap-3 px-4 py-4 sm:px-6 lg:px-10">
          <span className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-[10px] bg-brand text-[13px] font-semibold text-white">
              30
            </span>
            <span>
              <span className="block text-sm font-semibold">Mini Hotel</span>
              <span className="block text-[11px] text-ink-mute">จองห้องพักโดยตรง · ไม่ผ่านตัวแทน</span>
            </span>
          </span>
        </div>
      </header>

      <main className="w-full px-4 pb-8 pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-6">
        <HotelGallery
          heading={
            <>
              <h1 className="text-[30px] font-bold leading-none tracking-[-0.02em] text-white sm:text-[38px]">Mini Hotel</h1>
              <p className="mt-1.5 text-[15px] font-medium leading-snug text-white sm:text-[17px]">
                จองห้องพักโดยตรงกับโรงแรม
              </p>
              <p className="mx-auto mt-1 hidden max-w-xl text-[12.5px] leading-snug text-white/85 sm:block">
                เลือกวันเข้าพักเพื่อดูห้องว่างและราคาจริงจากระบบหน้าเคาน์เตอร์
              </p>
            </>
          }
        >
          <form
            onSubmit={submit}
            noValidate
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <div>
              <label htmlFor="guest-checkIn" className="block text-[12.5px] font-medium text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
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
                <p id="guest-checkIn-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                  {errors.checkIn}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="guest-checkOut" className="block text-[12.5px] font-medium text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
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
                <p id="guest-checkOut-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                  {errors.checkOut}
                </p>
              )}
            </div>
            <button type="submit" className="btn btn-primary h-10">
              ดูห้องว่าง
            </button>
          </form>
        </HotelGallery>

        <section ref={resultsRef} aria-live="polite" className="mt-6 scroll-mt-4">
          <h2 className="text-[15px] font-semibold">
            ห้องว่าง {formatDate(applied.checkIn)} – {formatDate(applied.checkOut)} · {nights} คืน
          </h2>

          {avail.isPending && <LoadingState label="กำลังตรวจห้องว่าง" />}
          {avail.isError && <ErrorState error={avail.error} onRetry={() => avail.refetch()} />}
          {avail.isSuccess && groups.length === 0 && !hold && (
            <EmptyState title="ไม่มีห้องว่างในช่วงวันที่เลือก">
              ลองเลื่อนวันเข้าพัก หรือติดต่อพนักงานต้อนรับเพื่อรอคิว
            </EmptyState>
          )}

          {hold && (
            <div role="status" className="card mt-4 border-brand/40 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-mute">ถือห้องให้แล้ว</p>
              <p className="mt-1 text-[15px] font-semibold">รหัสการจอง {hold.reservationCode}</p>
              <p className="mt-2 text-[13px] text-ink-soft">
                {hold.nights} คืน · รวม {formatTHB(hold.totalAmount)}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed">
                ระบบถือห้องนี้ไว้ให้ 15 นาที (ถึงเวลา{' '}
                {hold.holdExpiresAt ? formatTimeAtHotel(hold.holdExpiresAt) : '-'} น.) กรุณาชำระเงินที่เคาน์เตอร์
                ภายในเวลาดังกล่าว มิฉะนั้นระบบจะคืนห้องโดยอัตโนมัติ
              </p>
              <button className="btn btn-quiet mt-3 h-9 text-xs" onClick={() => setHold(null)}>
                จองอีกห้อง
              </button>
            </div>
          )}

          {holdType && (
            <form onSubmit={submitHold} noValidate className="card mt-4 p-4">
              <h3 className="text-[15px] font-semibold">
                จอง {holdType.name} · {formatTHB(holdType.price)} / คืน
              </h3>
              <p className="mt-1 text-[12px] text-ink-mute">ชำระเงินที่โรงแรม ไม่ต้องจ่ายล่วงหน้าออนไลน์</p>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="guest-name" className="block text-[12.5px] font-medium text-ink-soft">
                    ชื่อผู้เข้าพัก
                  </label>
                  <input
                    id="guest-name"
                    value={guest.guestName}
                    onChange={(event) => setGuest({ ...guest, guestName: event.target.value })}
                    aria-invalid={guestErrors.guestName ? true : undefined}
                    aria-describedby={guestErrors.guestName ? 'guest-name-error' : undefined}
                    className={`field mt-1 ${guestErrors.guestName ? 'field-invalid' : ''}`}
                  />
                  {guestErrors.guestName && (
                    <p id="guest-name-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                      {guestErrors.guestName}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="guest-phone" className="block text-[12.5px] font-medium text-ink-soft">
                    เบอร์โทรศัพท์
                  </label>
                  <input
                    id="guest-phone"
                    inputMode="tel"
                    value={guest.phone}
                    onChange={(event) => setGuest({ ...guest, phone: event.target.value })}
                    aria-invalid={guestErrors.phone ? true : undefined}
                    aria-describedby={guestErrors.phone ? 'guest-phone-error' : undefined}
                    className={`field mt-1 ${guestErrors.phone ? 'field-invalid' : ''}`}
                  />
                  {guestErrors.phone && (
                    <p id="guest-phone-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                      {guestErrors.phone}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="guest-email" className="block text-[12.5px] font-medium text-ink-soft">
                    อีเมล (ไม่บังคับ)
                  </label>
                  <input
                    id="guest-email"
                    type="email"
                    value={guest.email}
                    onChange={(event) => setGuest({ ...guest, email: event.target.value })}
                    aria-invalid={guestErrors.email ? true : undefined}
                    aria-describedby={guestErrors.email ? 'guest-email-error' : undefined}
                    className={`field mt-1 ${guestErrors.email ? 'field-invalid' : ''}`}
                  />
                  {guestErrors.email && (
                    <p id="guest-email-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                      {guestErrors.email}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="guest-count" className="block text-[12.5px] font-medium text-ink-soft">
                    จำนวนผู้เข้าพัก
                  </label>
                  <input
                    id="guest-count"
                    type="number"
                    min={1}
                    value={guest.guestCount}
                    onChange={(event) => setGuest({ ...guest, guestCount: event.target.value })}
                    aria-invalid={guestErrors.guestCount ? true : undefined}
                    aria-describedby={guestErrors.guestCount ? 'guest-count-error' : undefined}
                    className={`field mt-1 ${guestErrors.guestCount ? 'field-invalid' : ''}`}
                  />
                  {guestErrors.guestCount && (
                    <p id="guest-count-error" className="mt-1 inline-block rounded bg-white/90 px-1.5 py-0.5 text-[12px] font-medium text-danger">
                      {guestErrors.guestCount}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button type="submit" className="btn btn-primary h-9 text-xs" disabled={createHold.isPending}>
                  {createHold.isPending ? 'กำลังถือห้อง…' : 'ถือห้องไว้ 15 นาที'}
                </button>
                <button type="button" className="btn btn-quiet h-9 text-xs" onClick={() => setHoldType(null)}>
                  ยกเลิก
                </button>
              </div>
              {holdError && (
                <p role="alert" className="mt-2 text-[12px] font-medium text-danger">
                  {holdError}
                </p>
              )}
            </form>
          )}

          {avail.isSuccess && groups.length > 0 && (
            <>
              <p className="mt-1 text-[12px] text-ink-mute">เหลือทั้งหมด {avail.data.length} ห้อง</p>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {groups.map((group) => {
                  const total = multiplyDecimal(group.price, nights)
                  return (
                    <li key={group.key} className="card overflow-hidden">
                      <RoomPhotoStrip code={group.key} name={group.name}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-white">{group.key}</p>
                          <p className="text-[11.5px] font-semibold text-white">เหลือ {group.rooms} ห้อง</p>
                        </div>
                        <p className="mt-0.5 text-[17px] font-bold leading-tight text-white">{group.name}</p>
                        <p className="mt-1 text-[13px] font-semibold text-white">
                          {formatTHB(group.price)} / คืน
                          {total && <span className="font-medium text-white/90"> · รวม {nights} คืน {formatTHB(total)}</span>}
                        </p>
                        <button className="btn btn-primary mt-2.5 h-9 w-full text-xs" onClick={() => openHold(group)}>
                          เลือกห้องนี้
                        </button>
                      </RoomPhotoStrip>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>

        <p className="mt-8 rounded-lg border border-line bg-sheet px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
          การกด “ถือห้องไว้ 15 นาที” จะล็อกห้องจริงในระบบและคืนห้องอัตโนมัติเมื่อครบเวลา ยังไม่มีการรับชำระเงินออนไลน์ —
          ชำระที่เคาน์เตอร์แล้วเจ้าหน้าที่จะยืนยันการจองให้
        </p>
      </main>
    </div>
  )
}
