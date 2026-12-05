/**
 * ขั้นที่ 1 (ที่พัก) ของหน้าต่างสร้างการจอง
 * เลือกช่วงวันเข้าพัก จำนวนผู้ใหญ่/เด็ก และรายการประเภทห้องว่างที่พร้อมจอง
 */
import { useMemo } from 'react'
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
}: {
  label: string
  caption: string
  value: number
  min: number
  onChange: (next: number) => void
}) {
  const id = `cw-${label}`
  return (
    <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2.5">
      <div>
        <p id={id} className="text-[13px] font-medium text-ink">
          {label}
        </p>
        <p className="text-[11px] text-ink-mute">{caption}</p>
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
        <span aria-live="polite" className="w-8 text-center text-[15px] font-semibold tabular-nums">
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

export default function WizardStayStep({ stay, nights, rooms, available, onPatchStay }: Props) {
  const groups = useMemo(() => (available.data ? groupAvailable(available.data, rooms) : []), [available.data, rooms])

  return (
    <div className="space-y-3">
      <StayDates stay={stay} onChange={onPatchStay} />

      <div className="grid gap-2 sm:grid-cols-2">
        <Stepper label="ผู้ใหญ่" caption="อายุ 15 ปีขึ้นไป" value={stay.adults} min={1} onChange={(adults) => onPatchStay({ adults })} />
        <Stepper label="เด็ก" caption="อายุ 0-12 ปี" value={stay.children} min={0} onChange={(children) => onPatchStay({ children })} />
      </div>

      <div>
        <p className="text-[12.5px] font-medium text-ink-soft">ประเภทห้อง</p>
        <p className="text-[11px] text-ink-mute">
          ระบบคัดห้องว่างตามช่วงวันที่เลือกให้แล้ว
          {stay.checkIn && stay.checkOut && nights > 0 ? ` (${formatDate(stay.checkIn)} – ${formatDate(stay.checkOut)})` : ''}
        </p>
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
