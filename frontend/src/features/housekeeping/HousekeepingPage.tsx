import { useState } from 'react'
import { HOUSEKEEPING_POLL_MS, useHousekeepingRooms } from '../../api/queries'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { SparkleIcon } from '../../components/icons'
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
    <section aria-labelledby={id} className="card p-3">
      <h2 id={id} className="mb-3 flex flex-wrap items-center gap-2 border-b border-line pb-3 text-sm font-semibold">
        <HousekeepingBadge status={status} />
        <span className="text-xs font-normal text-ink-mute">({rooms.length} ห้อง)</span>
      </h2>
      {rooms.length === 0 ? (
        <p className="py-6 text-center text-xs text-ink-mute">ไม่มีห้อง</p>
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
      <PageHeader
        id="hk-title"
        title="งานแม่บ้าน"
        icon={<SparkleIcon size={20} />}
        subtitle={
          <>
            อัปเดตอัตโนมัติทุก {HOUSEKEEPING_POLL_MS / 1000} วินาที
            {query.dataUpdatedAt > 0 && <> · โหลดล่าสุดเวลา {formatTimeAtHotel(new Date(query.dataUpdatedAt).toISOString(), true)} น.</>}
          </>
        }
      />

      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-ok">
        {notice}
      </p>
      {problem && (
        <p role="alert" className="mb-3 rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm font-medium text-danger">
          {problem}
        </p>
      )}

      {query.error && rooms && (
        <p role="alert" className="mb-3 rounded-lg border border-warn/25 bg-warn-soft p-3 text-sm font-medium text-warn">
          โหลดข้อมูลล่าสุดไม่สำเร็จ กำลังแสดงข้อมูลเดิมและจะลองใหม่อัตโนมัติ
        </p>
      )}

      {query.error && !rooms ? (
        <div className="card">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : !rooms ? (
        <div className="card">
          <LoadingState label="กำลังโหลดงานแม่บ้าน" />
        </div>
      ) : rooms.length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลห้อง">ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว</EmptyState>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-3 lg:grid-cols-3">
            {COLUMNS.map((status) => (
              <Column
                key={status}
                status={status}
                rooms={sellable.filter((r) => r.housekeepingStatus === status)}
                onDone={done}
                onError={failed}
              />
            ))}
          </div>

          {outOfService.length > 0 && (
            <section aria-labelledby="hk-oos" className="card mt-3 border-dashed p-3">
              <h2 id="hk-oos" className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold">
                {OPERATIONAL_LABEL.OUT_OF_SERVICE}
                <span className="text-xs font-normal text-ink-mute">({outOfService.length} ห้อง)</span>
              </h2>
              <p className="mb-3 text-xs text-ink-soft">ห้องกลุ่มนี้ไม่พร้อมขาย จึงไม่มีปุ่มเปลี่ยนสถานะความสะอาด</p>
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
