import { useSetHousekeeping } from '../../api/mutations'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import { CheckIcon, ClockIcon } from '../../components/icons'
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

const EDGE: Record<HousekeepingStatus, string> = {
  DIRTY: 'border-l-warn',
  CLEANING: 'border-l-info',
  CLEAN: 'border-l-ok',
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
        onSuccess: () => onDone(`ห้อง ${room.roomNumber}: ${HOUSEKEEPING_LABEL[status]} แล้ว`),
        onError: (err) => onError(`ห้อง ${room.roomNumber}: ${describeError(err)} (โหลดบอร์ดใหม่แล้ว)`),
      },
    )
  }

  return (
    <li
      className={`rounded-lg border border-line border-l-[3px] bg-surface p-2.5 transition-colors hover:border-line-strong ${
        outOfService ? 'border-l-line-strong' : EDGE[room.housekeepingStatus]
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold leading-tight tracking-tight">
          <span className="sr-only">ห้อง </span>
          {room.roomNumber}
        </p>
        <p className="truncate text-[11px] text-ink-mute">{room.roomType.name}</p>
      </div>
      <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-mute">
        <ClockIcon size={11} className="shrink-0" />
        {room.statusChangedAt ? `เปลี่ยนสถานะเมื่อ ${formatTimeAtHotel(room.statusChangedAt)} น.` : 'ยังไม่มีประวัติการเปลี่ยนสถานะ'}
      </p>

      {outOfService ? (
        <p className="mt-2.5 rounded-md bg-ink px-2 py-1.5 text-[11px] font-medium text-white">
          {OPERATIONAL_LABEL.OUT_OF_SERVICE} · ไม่พร้อมขาย (สถานะความสะอาดเดิม: {HOUSEKEEPING_LABEL[room.housekeepingStatus]})
        </p>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {ACTIONS[room.housekeepingStatus].map((a) => (
            <button
              key={a.status}
              type="button"
              disabled={mutation.isPending}
              onClick={() => change(a.status)}
              aria-label={`${a.label} ห้อง ${room.roomNumber}`}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                a.primary
                  ? 'border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark'
                  : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-sheet'
              }`}
            >
              <CheckIcon size={12} className="shrink-0" />
              {a.label}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}
