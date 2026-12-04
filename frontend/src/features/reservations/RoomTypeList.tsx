import { formatTHB, multiplyDecimal } from '../../lib/money'

export interface RoomTypeGroupView {
  code: string
  name: string
  basePrice: string
  /** ห้องว่างจริงของประเภทนี้ในช่วงวันที่เลือก (จาก GET /api/rooms/available) */
  rooms: { id: number; roomNumber: string }[]
}

interface Props {
  groups: RoomTypeGroupView[]
  nights: number
  selectedRoomId: number | null
  onSelectRoom: (roomId: number) => void
}

/**
 * รายการประเภทห้องว่าง คลิกแถวเพื่อเลือก แถวที่เลือกขยายการ์ดแสดงแผนราคาและจำนวนห้อง
 * MVP รับ roomId เดียวต่อการจอง (API_CONTRACT 4.7) จึงเลือกห้องได้ครั้งละ 1 ห้อง
 */
export default function RoomTypeList({ groups, nights, selectedRoomId, onSelectRoom }: Props) {
  return (
    <ul className="mt-2 space-y-2">
      {groups.map((group) => {
        const selected = selectedRoomId != null && group.rooms.some((r) => r.id === selectedRoomId)
        const lineTotal = nights > 0 ? multiplyDecimal(group.basePrice, nights) : null
        return (
          <li key={group.code}>
            <div
              className={`overflow-hidden rounded-lg border transition-colors ${
                selected ? 'border-brand bg-brand-soft/40' : 'border-line bg-surface hover:border-line-strong'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectRoom(group.rooms[0].id)}
                aria-pressed={selected}
                className="flex w-full items-center gap-3 p-2.5 text-left"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-14 shrink-0 place-items-center rounded-md border text-lg ${
                    selected ? 'border-brand/30 bg-brand-soft text-brand-dark' : 'border-line bg-sheet text-ink-mute'
                  }`}
                >
                  🛏
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-ink">{group.name}</span>
                  <span className="block text-[12px] text-ink-mute">
                    {group.rooms.length} ห้องว่าง · ห้อง {group.rooms[0].roomNumber}
                    {group.rooms.length > 1 ? ` +${group.rooms.length - 1}` : ''}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[14px] font-semibold tabular-nums text-ink">{formatTHB(group.basePrice)}</span>
                  <span className="block text-[11px] text-ink-mute">ต่อคืน</span>
                </span>
              </button>

              {lineTotal && (
                <p className="border-t border-line/70 px-3 py-1.5 text-[11.5px] text-ink-mute">
                  รวม {formatTHB(lineTotal)} · {nights} คืน
                </p>
              )}

              {selected && (
                <div className="space-y-2.5 border-t border-brand/20 bg-surface px-3 py-3">
                  <fieldset>
                    <legend className="text-[12.5px] font-medium text-ink-soft">Rate plan</legend>
                    <label className="mt-1 flex cursor-default items-center gap-2 rounded-md border border-brand bg-brand-soft px-3 py-2 text-[13px] font-medium text-brand-dark">
                      <input type="radio" name="cw-rate-plan" checked readOnly className="accent-[#2f7f5c]" />
                      Room only
                    </label>
                    <p className="mt-1 text-[11px] text-ink-mute">แผนราคาเดียวของระบบปัจจุบัน (ตามราคาฐานของห้อง)</p>
                  </fieldset>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-sheet px-3 py-2">
                    <div>
                      <p className="text-[13px] font-medium text-ink">จำนวนห้อง</p>
                      <p className="text-[11px] text-ink-mute">จองได้ครั้งละ 1 ห้องใน MVP</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="ลดจำนวนห้อง" disabled className="btn-icon size-9 rounded-full">
                        −
                      </button>
                      <span aria-live="polite" className="w-8 text-center text-[15px] font-semibold tabular-nums">
                        1
                      </span>
                      <button
                        type="button"
                        aria-label="เพิ่มจำนวนห้อง"
                        disabled
                        title="จองได้ครั้งละ 1 ห้องใน MVP"
                        className="btn-icon size-9 rounded-full"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
