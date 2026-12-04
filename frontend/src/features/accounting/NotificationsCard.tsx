import { Link } from 'react-router-dom'
import type { DueRow, HousekeepingRoom, Reservation } from '../../api/types'

export interface NotificationItem {
  key: string
  text: string
  detail?: string
  tone: 'warn' | 'info' | 'past' | 'ok'
}

const DOT: Record<NotificationItem['tone'], string> = {
  warn: 'bg-warn',
  info: 'bg-info',
  past: 'bg-past-ink',
  ok: 'bg-ok',
}

interface Props {
  housekeeping: HousekeepingRoom[] | undefined
  weekReservations: Reservation[] | undefined
  due: DueRow[] | undefined
  latestPayment: { paymentNo: string } | null
}

/** Real data only: dirty rooms, this week's bookings, closed rooms, latest receipt. */
export function buildNotifications(
  housekeeping: HousekeepingRoom[] | undefined,
  weekReservations: Reservation[] | undefined,
  _due: DueRow[] | undefined,
  latestPayment: { paymentNo: string } | null,
): NotificationItem[] {
  const items: NotificationItem[] = []

  for (const room of housekeeping ?? []) {
    if (room.operationalStatus === 'OUT_OF_SERVICE') {
      items.push({ key: `oos-${room.id}`, text: `ห้อง ${room.roomNumber} ปิดปรับปรุง`, tone: 'past' })
    } else if (room.housekeepingStatus === 'DIRTY') {
      items.push({ key: `dirty-${room.id}`, text: `ห้อง ${room.roomNumber} รอทำความสะอาด`, tone: 'warn' })
    }
  }

  if (weekReservations) {
    const active = weekReservations.filter((r) => r.status !== 'CANCELLED').length
    items.push({ key: 'week-bookings', text: `มีการจองทั้งหมด ${active} รายการในสัปดาห์นี้`, tone: 'info' })
  }

  if (latestPayment) {
    items.push({ key: 'latest-receipt', text: `ใบเสร็จ ${latestPayment.paymentNo} ถูกบันทึก`, detail: 'เมื่อสักครู่', tone: 'ok' })
  }

  return items
}

export default function NotificationsCard(props: Props) {
  const items = buildNotifications(props.housekeeping, props.weekReservations, props.due, props.latestPayment)

  return (
    <section aria-labelledby="acc-noti-title" className="card min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h2 id="acc-noti-title" className="text-sm font-semibold">
          แจ้งเตือนล่าสุด
        </h2>
        <Link to="/housekeeping" className="ml-auto text-xs font-medium text-brand-dark hover:underline">
          ดูทั้งหมด →
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-ink-mute">ยังไม่มีการแจ้งเตือน</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.key} className="flex items-center gap-2.5 px-4 py-2.5 text-[13px]">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[item.tone]}`} />
              <span className="min-w-0 flex-1 truncate">{item.text}</span>
              {item.detail && <span className="shrink-0 text-[11px] text-ink-mute">{item.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
