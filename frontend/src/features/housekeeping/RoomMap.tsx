import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import { HOUSEKEEPING_LABEL } from '../../lib/labels'

const CHIP: Record<HousekeepingStatus | 'OUT_OF_SERVICE', string> = {
  CLEAN: 'border-ok/25 bg-ok/15 text-ok',
  DIRTY: 'border-warn/35 bg-warn/20 text-warn',
  CLEANING: 'border-info/25 bg-info/15 text-info',
  OUT_OF_SERVICE: 'border-past-ink/20 bg-past text-past-ink',
}

const LEGEND: { key: HousekeepingStatus | 'OUT_OF_SERVICE'; label: string; dot: string }[] = [
  { key: 'CLEAN', label: 'พร้อมเข้าพัก', dot: 'bg-ok' },
  { key: 'DIRTY', label: 'ยังไม่สะอาด', dot: 'bg-warn' },
  { key: 'CLEANING', label: 'กำลังทำความสะอาด', dot: 'bg-info' },
  { key: 'OUT_OF_SERVICE', label: 'ปิดซ่อม', dot: 'bg-past-ink' },
]

function stateOf(room: HousekeepingRoom): HousekeepingStatus | 'OUT_OF_SERVICE' {
  return room.operationalStatus === 'OUT_OF_SERVICE' ? 'OUT_OF_SERVICE' : room.housekeepingStatus
}

function range(rooms: HousekeepingRoom[]): string {
  const numbers = rooms.map((r) => r.roomNumber).sort((a, b) => Number(a) - Number(b))
  return numbers.length > 1 ? `${numbers[0]}–${numbers[numbers.length - 1]}` : (numbers[0] ?? '')
}

/** Every room at a glance; the work list above is where a status is actually changed. */
export default function RoomMap({
  rooms,
  scope,
  departures,
}: {
  rooms: HousekeepingRoom[]
  scope?: string
  /** Room ids with a guest departing inside the selected period. */
  departures?: Set<number>
}) {
  const groups = new Map<string, { name: string; rooms: HousekeepingRoom[] }>()
  for (const room of rooms) {
    const group = groups.get(room.roomType.code) ?? { name: room.roomType.name, rooms: [] }
    group.rooms.push(room)
    groups.set(room.roomType.code, group)
  }

  return (
    <section aria-labelledby="hk-map" className="card p-3.5">
      <h2 id="hk-map" className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true" className="grid size-5 place-items-center rounded bg-canvas text-[10px] text-ink-soft">
          ▦
        </span>
        สถานะห้องพัก (ทุกห้อง)
      </h2>

      {scope && <p className="mb-2 text-[11px] text-ink-mute">แสดง: {scope}</p>}

      <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-1.5 border-b border-line pb-3">
        {LEGEND.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            <span aria-hidden="true" className={`size-2 rounded-full ${item.dot}`} />
            {item.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-[11px] text-ink-soft">
          <span aria-hidden="true" className="size-2 rounded-full border-2 border-brand bg-surface" />
          แขกออกในช่วงที่เลือก
        </li>
      </ul>

      <div className="space-y-3">
        {[...groups.entries()].map(([code, group]) => (
          <div key={code}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <p className="text-[12px] font-semibold">
                {group.name} <span className="font-normal text-ink-mute">({range(group.rooms)})</span>
              </p>
              <span className="text-[10px] text-ink-mute">{group.rooms.length} ห้อง</span>
            </div>
            <ul className="grid grid-cols-5 gap-1.5">
              {group.rooms.map((room) => {
                const state = stateOf(room)
                const leaves = departures?.has(room.id) ?? false
                const stateLabel = state === 'OUT_OF_SERVICE' ? 'ปิดซ่อม' : HOUSEKEEPING_LABEL[state]
                return (
                  <li
                    key={room.id}
                    title={`ห้อง ${room.roomNumber} · ${stateLabel}${leaves ? ' · มีแขกออกในช่วงที่เลือก' : ''}`}
                    className={`grid h-9 place-items-center rounded-lg border text-[12.5px] font-medium tabular-nums ${CHIP[state]} ${
                      leaves ? 'ring-2 ring-brand ring-offset-1' : ''
                    }`}
                  >
                    <span className="sr-only">
                      ห้อง {room.roomNumber} {stateLabel}
                      {leaves ? ' มีแขกออกในช่วงที่เลือก' : ''}
                    </span>
                    <span aria-hidden="true">{room.roomNumber}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
