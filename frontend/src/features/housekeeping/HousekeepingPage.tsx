import { useState } from 'react'
import { HOUSEKEEPING_POLL_MS, useHousekeepingRooms } from '../../api/queries'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatTimeAtHotel } from '../../lib/date'
import { OPERATIONAL_LABEL } from '../../lib/labels'
import RoomCard from './RoomCard'

const COLUMNS: HousekeepingStatus[] = ['DIRTY', 'CLEANING', 'CLEAN']

interface Handlers {
  onDone: (message: string) => void
  onError: (message: string) => void
}

function Column({ status, rooms, onDone, onError }: Handlers & { status: HousekeepingStatus; rooms: HousekeepingRoom[] }) {
  const id = `hk-${status}`
  return (
    <section aria-labelledby={id} className="rounded border border-slate-200 bg-slate-50 p-3">
      <h2 id={id} className="mb-3 flex flex-wrap items-center gap-2 text-base font-semibold">
        <HousekeepingBadge status={status} />
        <span className="text-sm font-normal text-slate-600">({rooms.length} ห้อง)</span>
      </h2>
      {rooms.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-600">ไม่มีห้อง</p>
      ) : (
        <ul className="space-y-2">
          {rooms.map((r) => (
            <RoomCard key={r.id} room={r} onDone={onDone} onError={onError} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default function HousekeepingPage() {
  const query = useHousekeepingRooms()
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const rooms = query.data
  const done = (message: string) => {
    setProblem('')
    setNotice(message)
  }
  const failed = (message: string) => {
    setNotice('')
    setProblem(message)
  }

  const sellable = (rooms ?? []).filter((r) => r.operationalStatus === 'ACTIVE')
  const outOfService = (rooms ?? []).filter((r) => r.operationalStatus === 'OUT_OF_SERVICE')

  return (
    <section aria-labelledby="hk-title">
      <div className="mb-4">
        <h1 id="hk-title" className="text-xl font-semibold">
          งานแม่บ้าน
        </h1>
        <p className="text-sm text-slate-600">
          อัปเดตอัตโนมัติทุก {HOUSEKEEPING_POLL_MS / 1000} วินาที
          {query.dataUpdatedAt > 0 && <> · โหลดล่าสุดเวลา {formatTimeAtHotel(new Date(query.dataUpdatedAt).toISOString(), true)} น.</>}
        </p>
      </div>

      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-emerald-900">
        {notice}
      </p>
      {problem && (
        <p role="alert" className="mb-3 rounded border border-red-400 bg-red-50 p-3 text-sm font-medium text-red-900">
          {problem}
        </p>
      )}

      {query.error && rooms && (
        <p role="alert" className="mb-3 rounded border border-amber-500 bg-amber-50 p-3 text-sm font-medium text-amber-900">
          โหลดข้อมูลล่าสุดไม่สำเร็จ กำลังแสดงข้อมูลเดิมและจะลองใหม่อัตโนมัติ
        </p>
      )}

      {query.error && !rooms ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !rooms ? (
        <LoadingState label="กำลังโหลดงานแม่บ้าน" />
      ) : rooms.length === 0 ? (
        <EmptyState title="ยังไม่มีข้อมูลห้อง">ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว</EmptyState>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            {COLUMNS.map((status) => (
              <Column key={status} status={status} rooms={sellable.filter((r) => r.housekeepingStatus === status)} onDone={done} onError={failed} />
            ))}
          </div>

          {outOfService.length > 0 && (
            <section aria-labelledby="hk-oos" className="mt-6 rounded border border-slate-400 bg-slate-100 p-3">
              <h2 id="hk-oos" className="mb-1 text-base font-semibold">
                {OPERATIONAL_LABEL.OUT_OF_SERVICE} <span className="text-sm font-normal text-slate-600">({outOfService.length} ห้อง)</span>
              </h2>
              <p className="mb-3 text-sm text-slate-700">ห้องกลุ่มนี้ไม่พร้อมขาย จึงไม่มีปุ่มเปลี่ยนสถานะความสะอาด</p>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {outOfService.map((r) => (
                  <RoomCard key={r.id} room={r} onDone={done} onError={failed} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  )
}
