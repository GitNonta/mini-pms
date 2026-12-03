import type { HousekeepingStatus } from '../api/types'
import { HOUSEKEEPING_LABEL } from '../lib/labels'

const STYLE: Record<HousekeepingStatus, string> = {
  DIRTY: 'border-warn/25 bg-warn-soft text-warn',
  CLEANING: 'border-info/25 bg-info-soft text-info',
  CLEAN: 'border-ok/25 bg-ok-soft text-ok',
}

const MARK: Record<HousekeepingStatus, string> = { DIRTY: '●', CLEANING: '◐', CLEAN: '✓' }

/** Housekeeping status as text plus a symbol, never colour alone. */
export default function HousekeepingBadge({ status }: { status: HousekeepingStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${STYLE[status]}`}
    >
      <span aria-hidden="true" className="text-[9px] leading-none">
        {MARK[status]}
      </span>
      {HOUSEKEEPING_LABEL[status]}
    </span>
  )
}
