import { useSetHousekeeping } from '../../api/mutations'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { CheckIcon, ClockIcon, PlayIcon } from '../../components/icons'
import { formatTimeAtHotel } from '../../lib/date'
import { describeError } from '../../lib/errors'
import { HOUSEKEEPING_LABEL } from '../../lib/labels'

/** Allowed workflow: DIRTY -> CLEANING -> CLEAN, and CLEANING -> DIRTY if cleaning is interrupted (API_CONTRACT 4.11). */
const NEXT: Record<'DIRTY' | 'CLEANING', { status: HousekeepingStatus; label: string }> = {
  DIRTY: { status: 'CLEANING', label: 'เริ่มทำความสะอาด' },
  CLEANING: { status: 'CLEAN', label: 'ทำความสะอาดเสร็จ' },
}

interface Props {
  room: HousekeepingRoom
  onDone: (message: string) => void
  /** Reported to the page: after the board reloads the row may move and unmount. */
  onError: (message: string) => void
}

export default function RoomRow({ room, onDone, onError }: Props) {
  const mutation = useSetHousekeeping()
  const status = room.housekeepingStatus === 'CLEAN' ? 'DIRTY' : room.housekeepingStatus
  const next = NEXT[status]

  const change = (target: HousekeepingStatus) => {
    mutation.mutate(
      { id: room.id, status: target },
      {
        onSuccess: () => onDone(`อัปเดตสถานะห้อง ${room.roomNumber} เป็น ${HOUSEKEEPING_LABEL[target]} เรียบร้อยแล้ว`),
        onError: (err) => onError(`ห้อง ${room.roomNumber}: ${describeError(err)} (โหลดบอร์ดใหม่แล้ว)`),
      },
    )
  }

  return (
    <tr className="hover:bg-sheet/70">
      <th scope="row" className="text-left align-middle">
        <span className="block text-[14px] font-semibold leading-tight">{room.roomNumber}</span>
        <span className="mt-0.5 block text-[11px] font-normal text-ink-mute">{room.roomType.name}</span>
      </th>
      <td data-col="status" className="align-middle">
        <HousekeepingBadge status={room.housekeepingStatus} />
      </td>
      <td data-col="time" className="hidden align-middle text-[12px] text-ink-soft sm:table-cell">
        <span className="inline-flex items-center gap-1">
          <ClockIcon size={12} className="shrink-0 text-ink-mute" />
          {room.statusChangedAt ? `${formatTimeAtHotel(room.statusChangedAt)} น.` : '—'}
        </span>
      </td>
      <td data-col="actions" className="align-middle">
        <div className="flex flex-wrap justify-end gap-1.5">
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => change(next.status)}
            aria-label={`${next.label} ห้อง ${room.roomNumber}`}
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-brand bg-brand px-2.5 text-xs font-medium text-white transition-colors hover:border-brand-dark hover:bg-brand-dark disabled:opacity-50"
          >
            <PlayIcon size={12} className="shrink-0" />
            {next.label}
          </button>
          {room.housekeepingStatus === 'CLEANING' && (
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => change('DIRTY')}
              aria-label={`หยุดทำ (กลับเป็นยังไม่สะอาด) ห้อง ${room.roomNumber}`}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-ink-soft transition-colors hover:border-line-strong hover:bg-canvas disabled:opacity-50"
            >
              หยุดทำ
            </button>
          )}
          {mutation.isPending && <CheckIcon size={14} className="self-center text-ok" />}
        </div>
      </td>
    </tr>
  )
}
