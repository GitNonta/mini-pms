import type { HousekeepingStatus } from '../api/types'
import { HOUSEKEEPING_LABEL } from '../lib/labels'

const STYLE: Record<HousekeepingStatus, string> = {
  DIRTY: 'border-amber-500 bg-amber-100 text-amber-900',
  CLEANING: 'border-sky-500 bg-sky-100 text-sky-900',
  CLEAN: 'border-emerald-600 bg-emerald-100 text-emerald-900',
}

const MARK: Record<HousekeepingStatus, string> = { DIRTY: '●', CLEANING: '◐', CLEAN: '✓' }

/** Housekeeping status as text plus a symbol, never colour alone. */
export default function HousekeepingBadge({ status }: { status: HousekeepingStatus }) {
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-xs font-medium ${STYLE[status]}`}>
      <span aria-hidden="true">{MARK[status]} </span>
      {HOUSEKEEPING_LABEL[status]}
    </span>
  )
}
