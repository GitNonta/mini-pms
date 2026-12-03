import { useState } from 'react'
import { useReservations, useRooms } from '../../api/queries'
import type { Reservation, Room } from '../../api/types'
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
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
        {items && <span className="ml-2 text-sm font-normal text-slate-600">({items.length} รายการ)</span>}
      </h2>
      {query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !items ? (
        <LoadingState label={`กำลังโหลด${title}`} />
      ) : items.length === 0 ? (
        <EmptyState title={emptyTitle} />
      ) : (
        <ul className="space-y-2">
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
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="today-title" className="text-xl font-semibold">
            แขกมาถึงและออกวันนี้
          </h1>
          <p className="text-sm text-slate-600">วันที่ {formatDate(day)}</p>
        </div>
        <div>
          <label htmlFor="today-date" className="block text-sm font-medium">
            ดูวันที่
          </label>
          <input
            id="today-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 rounded border border-slate-400 bg-white px-2 py-1.5"
          />
        </div>
      </div>

      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-emerald-900">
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
