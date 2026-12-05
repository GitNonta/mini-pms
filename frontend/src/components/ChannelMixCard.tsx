import type { ReservationSource } from '../api/types'
import { SOURCE_BAR_CLASS, SOURCE_LABEL, SOURCE_ORDER } from '../lib/labels'
import { formatTHB } from '../lib/money'

export interface ChannelMixItem {
  source: ReservationSource
  count: number
  countLabel?: string
  primaryAmount: string
  sharePct: number
  secondaryText?: string
}

export interface ChannelMixCardProps {
  id: string
  title: string
  subtitle?: string
  primaryColumnLabel: string
  items: ChannelMixItem[]
  totalAmount: string
  emptyMessage?: string
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

export default function ChannelMixCard({
  id,
  title,
  subtitle,
  primaryColumnLabel,
  items,
  totalAmount,
  emptyMessage,
}: ChannelMixCardProps) {
  const bySource = new Map<ReservationSource, ChannelMixItem>()
  for (const item of items) {
    bySource.set(item.source, item)
  }

  const orderedItems: ChannelMixItem[] = SOURCE_ORDER.map((source) => {
    const existing = bySource.get(source)
    if (existing) return existing
    return {
      source,
      count: 0,
      primaryAmount: '0.00',
      sharePct: 0,
    }
  })

  const activeSegments = orderedItems.filter((item) => item.sharePct > 0)
  const hasSecondary = orderedItems.some((item) => Boolean(item.secondaryText))

  const barAriaLabel =
    activeSegments.length > 0
      ? `สัดส่วนตามช่องทาง: ${activeSegments
          .map((item) => `${SOURCE_LABEL[item.source]} ${item.sharePct.toFixed(1)}%`)
          .join(', ')}`
      : 'สัดส่วนตามช่องทาง: ยังไม่มีข้อมูล'

  return (
    <section aria-labelledby={id} className="card mt-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div>
          <h2 id={id} className="text-base font-semibold text-ink">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-soft">{subtitle}</p>}
        </div>
        <span className="rounded-full border border-line bg-sheet px-2.5 py-1 text-xs font-medium text-ink-soft tabular-nums">
          รวม {formatTHB(totalAmount)}
        </span>
      </div>

      <div className="border-b border-line bg-sheet/50 px-5 py-3.5">
        <div
          role="img"
          aria-label={barAriaLabel}
          className="flex h-3 w-full overflow-hidden rounded-full bg-canvas"
        >
          {activeSegments.map((item) => (
            <div
              key={item.source}
              className={`h-full ${SOURCE_BAR_CLASS[item.source]} transition-[width] duration-300`}
              style={{ width: `${clampPct(item.sharePct)}%` }}
              title={`${SOURCE_LABEL[item.source]}: ${formatTHB(item.primaryAmount)} (${item.sharePct.toFixed(1)}%)`}
            />
          ))}
        </div>
        {activeSegments.length === 0 && emptyMessage && (
          <p className="mt-2 text-xs text-ink-mute">{emptyMessage}</p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="table-quiet">
          <thead>
            <tr>
              <th scope="col">ช่องทาง</th>
              <th scope="col" className="!text-right">
                จำนวน
              </th>
              {hasSecondary && <th scope="col">รายละเอียดเสริม</th>}
              <th scope="col" className="!text-right">
                {primaryColumnLabel}
              </th>
              <th scope="col" className="!text-right">
                สัดส่วน
              </th>
            </tr>
          </thead>
          <tbody>
            {orderedItems.map((item) => {
              const isActive = item.count > 0 || item.sharePct > 0
              const rowTone = isActive ? 'text-ink' : 'text-ink-mute'
              return (
                <tr key={item.source} className={isActive ? 'hover:bg-sheet/60' : 'opacity-70 hover:bg-sheet/40'}>
                  <th scope="row" className={`font-medium ${rowTone}`}>
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`size-2.5 shrink-0 rounded-full ${SOURCE_BAR_CLASS[item.source]}`}
                      />
                      <span>{SOURCE_LABEL[item.source]}</span>
                    </div>
                  </th>
                  <td className={`text-right tabular-nums ${rowTone}`}>
                    {item.count.toLocaleString()} {item.countLabel ?? 'รายการ'}
                  </td>
                  {hasSecondary && (
                    <td className="text-xs text-ink-soft tabular-nums">
                      {item.secondaryText ?? '—'}
                    </td>
                  )}
                  <td className={`text-right tabular-nums ${isActive ? 'font-semibold text-ink' : 'text-ink-mute'}`}>
                    {formatTHB(item.primaryAmount)}
                  </td>
                  <td className={`text-right tabular-nums ${rowTone}`}>
                    {item.sharePct.toFixed(1)}%
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
