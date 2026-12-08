/**
 * ขั้นที่ 1 (ที่พัก) ของหน้าต่างสร้างการจอง
 * เลือกช่วงวันเข้าพัก จำนวนผู้ใหญ่/เด็ก และรายการประเภทห้องว่างที่พร้อมจอง
 */
import { useMemo, useState } from 'react'
import type { AvailableRoom, Room } from '../../api/types'
import DateRangeField from '../../components/DateRangeField'
import { formatDate } from '../../lib/date'
import { describeError } from '../../lib/errors'
import RoomTypeList, { type RoomTypeGroupView } from './RoomTypeList'

export interface StayState {
  checkIn: string
  checkOut: string
  adults: number
  children: number
  roomId: number | null
}

interface Props {
  stay: StayState
  nights: number
  rooms: Room[]
  available: {
    data?: AvailableRoom[]
    isPending: boolean
    isError: boolean
    error: unknown
  }
  /** ห้องที่ผู้ใช้นี้กำลังล็อกไว้เอง (room hold) — คงไว้ในรายการของตัวเองแม้ /rooms/available ซ่อนจากคนอื่นแล้ว */
  heldRoom?: AvailableRoom
  onPatchStay: (patch: Partial<StayState>) => void
}

function StayDates({ stay, onChange }: { stay: StayState; onChange: (patch: Partial<StayState>) => void }) {
  return (
    <div className="rounded-lg border border-line bg-sheet p-3">
      <DateRangeField
        checkIn={stay.checkIn}
        checkOut={stay.checkOut}
        required={false}
        idPrefix="cw"
        onChange={(field, value) =>
          onChange(field === 'checkIn' ? { checkIn: value, checkOut: value !== '' && value >= stay.checkOut ? '' : stay.checkOut } : { checkOut: value })
        }
      />
    </div>
  )
}

function Stepper({
  label,
  caption,
  value,
  min,
  onChange,
  overLimit,
}: {
  label: string
  caption: string
  value: number
  min: number
  onChange: (next: number) => void
  overLimit?: boolean
}) {
  const id = `cw-${label}`
  return (
    <div
      className={`flex items-center justify-between rounded-lg border bg-surface px-3 py-2.5 ${
        overLimit ? 'border-danger' : 'border-line'
      }`}
    >
      <div>
        <p id={id} className={`text-[13px] font-medium ${overLimit ? 'text-danger' : 'text-ink'}`}>
          {label}
          {overLimit ? ' · เกิน' : ''}
        </p>
        <p className={`text-[11px] ${overLimit ? 'font-medium text-danger' : 'text-ink-mute'}`}>{caption}</p>
      </div>
      <div className="flex items-center gap-2" role="group" aria-labelledby={id}>
        <button
          type="button"
          aria-label={`ลด${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="btn-icon size-9 rounded-full text-base"
        >
          −
        </button>
        <span
          aria-live="polite"
          className={`w-8 text-center text-[15px] font-semibold tabular-nums ${overLimit ? 'text-danger' : ''}`}
        >
          {value}
        </span>
        <button
          type="button"
          aria-label={`เพิ่ม${label}`}
          onClick={() => onChange(value + 1)}
          className="btn-icon size-9 rounded-full text-base"
        >
          +
        </button>
      </div>
    </div>
  )
}

/** จัดกลุ่มห้องว่างตามประเภท นับจำนวนว่างจริงต่อประเภท ไม่เดาความจุหรือขนาดห้องที่สัญญาไม่มี */
function groupAvailable(available: AvailableRoom[], rooms: Room[]): RoomTypeGroupView[] {
  const meta = new Map<string, { code: string; name: string }>()
  for (const room of rooms) meta.set(room.roomNumber, { code: room.roomType.code, name: room.roomType.name })

  const groups = new Map<string, RoomTypeGroupView>()
  for (const room of available) {
    const info = meta.get(room.roomNumber)
    const group = groups.get(info?.code ?? `room-${room.id}`) ?? {
      code: info?.code ?? `room-${room.id}`,
      name: info?.name ?? `ห้อง ${room.roomNumber}`,
      basePrice: room.basePrice,
      rooms: [],
    }
    group.rooms.push({ id: room.id, roomNumber: room.roomNumber })
    groups.set(group.code, group)
  }
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code))
}

export default function WizardStayStep({ stay, nights, rooms, available, heldRoom, onPatchStay }: Props) {
  const [roomQuery, setRoomQuery] = useState('')
  const trimmedQuery = roomQuery.trim().toLowerCase()

  const effectiveAvailable = useMemo(() => {
    const base = available.data ?? []
    if (!heldRoom) return base
    return base.some((r) => r.id === heldRoom.id) ? base : [heldRoom, ...base]
  }, [available.data, heldRoom])

  const groups = useMemo(() => {
    if (!available.data && !heldRoom) return []
    const filtered = trimmedQuery
      ? effectiveAvailable.filter((room) => room.roomNumber.toLowerCase().includes(trimmedQuery))
      : effectiveAvailable
    return groupAvailable(filtered, rooms)
  }, [available.data, effectiveAvailable, heldRoom, rooms, trimmedQuery])

  // ความจุสูงสุดของห้องที่เลือก (จาก /rooms/available หรือห้องที่ถือไว้เอง) — ใช้เตือนสีแดงเมื่อจำนวนผู้เข้าพักเกิน
  const selectedMaxGuests =
    stay.roomId != null ? effectiveAvailable.find((r) => r.id === stay.roomId)?.maxGuests : undefined
  const totalGuests = stay.adults + stay.children
  const overCapacity = selectedMaxGuests !== undefined && totalGuests > selectedMaxGuests
  // เด็กตัวเดียวก็เกินได้เมื่อห้องจุ 1 — เตือนฝั่งที่บวกเพิ่มล่าสุด: ถ้าผู้ใหญ่เดี่ยวเกินก็เตือนผู้ใหญ่
  const adultsOver = selectedMaxGuests !== undefined && stay.adults > selectedMaxGuests

  return (
    <div className="space-y-3">
      <StayDates stay={stay} onChange={onPatchStay} />

      <div className="grid gap-2 sm:grid-cols-2">
        <Stepper
          label="ผู้ใหญ่"
          caption={adultsOver && selectedMaxGuests !== undefined ? `ห้องจุได้สูงสุด ${selectedMaxGuests} คน` : 'อายุ 15 ปีขึ้นไป'}
          value={stay.adults}
          min={1}
          overLimit={adultsOver}
          onChange={(adults) => onPatchStay({ adults })}
        />
        <Stepper
          label="เด็ก"
          caption={overCapacity && !adultsOver && selectedMaxGuests !== undefined ? `ห้องจุได้สูงสุด ${selectedMaxGuests} คน` : 'อายุ 0-12 ปี'}
          value={stay.children}
          min={0}
          overLimit={overCapacity && !adultsOver}
          onChange={(children) => onPatchStay({ children })}
        />
      </div>
      {overCapacity ? (
        <p role="alert" className="text-[12.5px] font-medium text-danger">
          จำนวนผู้เข้าพัก {totalGuests} คน เกินความจุของห้อง (สูงสุด {selectedMaxGuests} คน)
        </p>
      ) : null}

      <div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[12.5px] font-medium text-ink-soft">ประเภทห้อง</p>
            <p className="text-[11px] text-ink-mute">
              ระบบคัดห้องว่างตามช่วงวันที่เลือกให้แล้ว
              {stay.checkIn && stay.checkOut && nights > 0 ? ` (${formatDate(stay.checkIn)} – ${formatDate(stay.checkOut)})` : ''}
            </p>
          </div>
          <div className="sm:w-52">
            <label htmlFor="cw-room-search" className="sr-only">
              ค้นหาเลขห้อง
            </label>
            <input
              id="cw-room-search"
              type="search"
              value={roomQuery}
              onChange={(event) => setRoomQuery(event.target.value)}
              placeholder="ค้นหาเลขห้อง เช่น 205"
              className="field h-9 py-1.5 text-[13px]"
            />
          </div>
        </div>
        {nights < 1 && stay.checkOut ? <p className="mt-1 text-[12px] font-medium text-danger">วันเช็คเอาท์ต้องหลังวันเช็คอิน</p> : null}
        {available.isPending && stay.checkIn && stay.checkOut && <p className="mt-2 text-[13px] text-ink-soft">กำลังค้นหาห้องว่าง…</p>}
        {available.isError && (
          <p role="alert" className="mt-2 rounded-lg border border-danger/25 bg-danger-soft p-3 text-[13px] text-danger">
            {describeError(available.error)}
          </p>
        )}
        {available.data && available.data.length === 0 && (
          <p className="mt-2 rounded-lg border border-line bg-sheet p-3 text-[13px] text-ink-soft">
            ไม่มีห้องว่างในช่วงวันที่เลือก ลองเปลี่ยนวันหรือลดจำนวนห้อง
          </p>
        )}
        {available.data && available.data.length > 0 && trimmedQuery && groups.length === 0 && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-line bg-sheet p-3 text-[13px] text-ink-soft">
            <span>ไม่พบห้องว่างที่ตรงกับเลขห้อง “{roomQuery.trim()}”</span>
            <button type="button" onClick={() => setRoomQuery('')} className="btn btn-quiet h-7 px-2.5 text-xs">
              ล้างคำค้นหา
            </button>
          </div>
        )}
        {groups.length > 0 && (
          <RoomTypeList
            groups={groups}
            nights={nights}
            selectedRoomId={stay.roomId}
            onSelectRoom={(roomId) => onPatchStay({ roomId })}
          />
        )}
      </div>
    </div>
  )
}
