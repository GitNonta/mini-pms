import { useSetHousekeeping } from '../../api/mutations'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import { formatTimeAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { HOUSEKEEPING_LABEL, OPERATIONAL_LABEL } from '../../lib/labels'

interface Action {
  status: HousekeepingStatus
  label: string
  primary: boolean
}

/** Allowed workflow: DIRTY -> CLEANING -> CLEAN, and CLEANING -> DIRTY if cleaning is interrupted (API_CONTRACT 4.11). */
const ACTIONS: Record<HousekeepingStatus, Action[]> = {
  DIRTY: [{ status: 'CLEANING', label: 'เริ่มทำความสะอาด', primary: true }],
  CLEANING: [
    { status: 'CLEAN', label: 'ทำความสะอาดเสร็จ', primary: true },
    { status: 'DIRTY', label: 'หยุดทำ (กลับเป็นยังไม่สะอาด)', primary: false },
  ],
  CLEAN: [],
}

interface Props {
  room: HousekeepingRoom
  onDone: (message: string) => void
  /** Reported to the page, not kept here: after the board reloads the card may move to another column and unmount. */
  onError: (message: string) => void
}

export default function RoomCard({ room, onDone, onError }: Props) {
  const mutation = useSetHousekeeping()
  const outOfService = room.operationalStatus === 'OUT_OF_SERVICE'

  const change = (status: HousekeepingStatus) => {
    mutation.mutate(
      { id: room.id, status },
      {
        onSuccess: () => onDone(`ห้อง ${room.roomNumber}: ${HOUSEKEEPING_LABEL[status]}`),
        onError: (err) => onError(`ห้อง ${room.roomNumber}: ${describeError(err)} (โหลดบอร์ดใหม่แล้ว)`),
      },
    )
  }

  return (
    <li className="rounded border border-slate-200 bg-white p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-lg font-semibold">
          <span className="sr-only">ห้อง </span>
          {room.roomNumber}
        </p>
        <p className="text-xs text-slate-600">{room.roomType.name}</p>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {room.statusChangedAt ? `เปลี่ยนสถานะเมื่อ ${formatTimeAtHotel(room.statusChangedAt)} น.` : 'ยังไม่มีประวัติการเปลี่ยนสถานะ'}
      </p>

      {outOfService ? (
        <p className="mt-2 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-white">
          {OPERATIONAL_LABEL.OUT_OF_SERVICE} · ไม่พร้อมขาย (สถานะความสะอาดเดิม: {HOUSEKEEPING_LABEL[room.housekeepingStatus]})
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {ACTIONS[room.housekeepingStatus].map((a) => (
            <button
              key={a.status}
              type="button"
              disabled={mutation.isPending}
              onClick={() => change(a.status)}
              aria-label={`${a.label} ห้อง ${room.roomNumber}`}
              className={`rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
                a.primary ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-400 bg-white text-slate-800'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}
