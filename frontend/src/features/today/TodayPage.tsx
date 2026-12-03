import { useState } from 'react'
import { useReservations, useRooms } from '../../api/queries'
import type { Reservation, Room } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import { CalendarIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatDate, isValidDate, todayAtHotel } from '../../lib/date'
import FrontDeskRow, { type RowAction } from './FrontDeskRow'

interface ListProps {
  id: string
  title: string
  emptyTitle: string
  action: RowAction
  query: ReturnType<typeof useReservations>
  roomsById: Map<number, Room>
  onDone: (message: string) => void
}

function ReservationList({ id, title, emptyTitle, action, query, roomsById, onDone }: ListProps) {
  const items: Reservation[] | undefined = query.data
  return (
    <section aria-labelledby={id} className="card mb-4 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 id={id} className="text-sm font-semibold">
          {title}
        </h2>
        {items && (
          <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-soft">{items.length} รายการ</span>
        )}
      </div>
      {query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !items ? (
        <LoadingState label={`กำลังโหลด${title}`} />
      ) : items.length === 0 ? (
        <EmptyState title={emptyTitle} />
      ) : (
        <ul>
          {items.map((r) => (
            <FrontDeskRow key={r.id} reservation={r} room={roomsById.get(r.room.id)} action={action} onDone={onDone} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default function TodayPage() {
  const [date, setDate] = useState(() => todayAtHotel())
  const [notice, setNotice] = useState('')
  const day = isValidDate(date) ? date : todayAtHotel()

  const arrivals = useReservations({ checkInOn: day, status: 'CONFIRMED' })
  const departures = useReservations({ checkOutOn: day, status: 'CHECKED_IN' })
  const rooms = useRooms()
  const roomsById = new Map((rooms.data ?? []).map((r) => [r.id, r]))

  return (
    <section aria-labelledby="today-title">
      <PageHeader
        id="today-title"
        title="แขกมาถึงและออกวันนี้"
        subtitle={`วันที่ ${formatDate(day)}`}
        icon={<CalendarIcon size={20} />}
        actions={
          <div className="flex items-center gap-2">
            <label htmlFor="today-date" className="text-xs font-medium text-ink-soft">
              ดูวันที่
            </label>
            <input
              id="today-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="field h-9 w-auto text-sm"
            />
          </div>
        }
      />

      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-ok">
        {notice}
      </p>

      <ReservationList
        id="arrivals-title"
        title="แขกที่มาถึง"
        emptyTitle="ไม่มีแขกที่รอเช็คอินในวันนี้"
        action="check-in"
        query={arrivals}
        roomsById={roomsById}
        onDone={setNotice}
      />
      <ReservationList
        id="departures-title"
        title="แขกที่ออก"
        emptyTitle="ไม่มีแขกที่รอเช็คเอาท์ในวันนี้"
        action="check-out"
        query={departures}
        roomsById={roomsById}
        onDone={setNotice}
      />
    </section>
  )
}
