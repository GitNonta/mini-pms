import { useState } from 'react'
import { HOUSEKEEPING_POLL_MS, useHousekeepingRooms } from '../../api/queries'
import type { HousekeepingRoom, HousekeepingStatus, RoomTypeCode } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import { BanIcon, BedIcon, BrushIcon, CheckIcon, ClockIcon, SparkleIcon, XIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatTimeAtHotel } from '../../lib/date'
import { HOUSEKEEPING_LABEL, OPERATIONAL_LABEL } from '../../lib/labels'
import RoomCard from './RoomCard'

const COLUMNS: { status: HousekeepingStatus; icon: typeof BrushIcon; tint: string }[] = [
  { status: 'DIRTY', icon: BrushIcon, tint: 'text-warn' },
  { status: 'CLEANING', icon: ClockIcon, tint: 'text-info' },
  { status: 'CLEAN', icon: CheckIcon, tint: 'text-ok' },
]

interface Handlers {
  onDone: (message: string) => void
  onError: (message: string) => void
}

function Column({ status, icon: Icon, tint, rooms, onDone, onError }: Handlers & { status: HousekeepingStatus; icon: typeof BrushIcon; tint: string; rooms: HousekeepingRoom[] }) {
  const id = `hk-${status}`
  return (
    <section aria-labelledby={id} className="card flex flex-col p-3">
      <h2 id={id} className="mb-3 flex flex-wrap items-center gap-2 border-b border-line pb-3 text-sm font-semibold">
        <Icon size={15} className={`shrink-0 ${tint}`} />
        <HousekeepingBadge status={status} />
        <span className="text-xs font-normal text-ink-mute">({rooms.length} ห้อง)</span>
      </h2>
      {rooms.length === 0 ? (
        <p className="py-8 text-center text-xs text-ink-mute">ไม่มีห้อง</p>
      ) : (
        <ul
          tabIndex={0}
          aria-label={`รายการห้อง: ${HOUSEKEEPING_LABEL[status]}`}
          className="space-y-2 rounded-md lg:max-h-[420px] lg:overflow-y-auto lg:pr-1"
        >
          {rooms.map((r) => (
            <RoomCard key={r.id} room={r} onDone={onDone} onError={onError} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** One number per card, tinted tile, label underneath: the summary the board opens with. */
function Stat({ icon: Icon, value, label, tint }: { icon: typeof BedIcon; value: number; label: string; tint: string }) {
  return (
    <div className="card flex items-center gap-3 p-3.5">
      <span className={`grid size-10 shrink-0 place-items-center rounded-lg border ${tint}`}>
        <Icon size={19} />
      </span>
      <span className="min-w-0">
        <span className="block text-xl font-semibold leading-none tabular-nums">{value}</span>
        <span className="mt-1 block truncate text-[11.5px] text-ink-mute">{label}</span>
      </span>
    </div>
  )
}

export default function HousekeepingPage() {
  const query = useHousekeepingRooms()
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [type, setType] = useState<'all' | RoomTypeCode>('all')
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
  const types = [...new Map((rooms ?? []).map((r) => [r.roomType.code, r.roomType.name])).entries()]
  const shown = type === 'all' ? sellable : sellable.filter((r) => r.roomType.code === type)

  const stats = {
    total: (rooms ?? []).length,
    ready: (rooms ?? []).filter((r) => r.operationalStatus === 'ACTIVE' && r.housekeepingStatus === 'CLEAN').length,
    pending: (rooms ?? []).filter((r) => r.operationalStatus === 'ACTIVE' && r.housekeepingStatus !== 'CLEAN').length,
    off: outOfService.length,
  }

  return (
    <section aria-labelledby="hk-title">
      <PageHeader
        id="hk-title"
        title="งานแม่บ้าน"
        icon={<SparkleIcon size={20} />}
        subtitle={
          <>
            ตรวจสอบสถานะห้องและยืนยันการทำความสะอาด · อัปเดตอัตโนมัติทุก {HOUSEKEEPING_POLL_MS / 1000} วินาที
            {query.dataUpdatedAt > 0 && <> · โหลดล่าสุดเวลา {formatTimeAtHotel(new Date(query.dataUpdatedAt).toISOString(), true)} น.</>}
          </>
        }
      />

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
          <div className="mb-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Stat icon={BedIcon} value={stats.total} label="ห้องทั้งหมด" tint="border-info/20 bg-info-soft text-info" />
            <Stat icon={CheckIcon} value={stats.ready} label="พร้อมเข้าพัก" tint="border-ok/20 bg-ok-soft text-ok" />
            <Stat icon={BrushIcon} value={stats.pending} label="รอทำความสะอาด" tint="border-warn/20 bg-warn-soft text-warn" />
            <Stat icon={BanIcon} value={stats.off} label="ปิดปรับปรุง" tint="border-past-ink/20 bg-past text-past-ink" />
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div role="group" aria-label="กรองตามประเภทห้อง" className="flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={type === 'all'} onClick={() => setType('all')} className={type === 'all' ? 'chip chip-on' : 'chip'}>
                ทุกประเภท
              </button>
              {types.map(([code, name]) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={type === code}
                  onClick={() => setType(code)}
                  className={type === code ? 'chip chip-on' : 'chip'}
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="ml-auto text-[11px] text-ink-mute">เปลี่ยนสถานะได้ตามลำดับ ยังไม่สะอาด → กำลังทำ → พร้อมเข้าพัก</p>
          </div>

          <div className="grid items-start gap-3 lg:grid-cols-3">
            {COLUMNS.map(({ status, icon, tint }) => (
              <Column
                key={status}
                status={status}
                icon={icon}
                tint={tint}
                rooms={shown.filter((r) => r.housekeepingStatus === status)}
                onDone={done}
                onError={failed}
              />
            ))}
          </div>

          {outOfService.length > 0 && (
            <section aria-labelledby="hk-oos" className="card mt-3 border-dashed p-3">
              <h2 id="hk-oos" className="mb-1 flex flex-wrap items-center gap-2 text-sm font-semibold">
                <BanIcon size={15} className="text-past-ink" />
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

          <section aria-labelledby="hk-tips" className="mt-3 rounded-card border border-info/20 bg-info-soft p-4">
            <h2 id="hk-tips" className="text-[13px] font-semibold text-info">
              คำแนะนำการใช้งาน
            </h2>
            <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-ink-soft">
              <li className="flex gap-2">
                <CheckIcon size={13} className="mt-0.5 shrink-0 text-info" />
                กด “เริ่มทำความสะอาด” แล้วจึง “ทำความสะอาดเสร็จ” เพื่อให้ห้องเป็นพร้อมเข้าพัก ระบบไม่อนุญาตให้ข้ามขั้น
              </li>
              <li className="flex gap-2">
                <CheckIcon size={13} className="mt-0.5 shrink-0 text-info" />
                แขกเช็คอินได้เมื่อห้องสะอาดและยังเปิดให้บริการ ถ้าทำไม่เสร็จให้กด “หยุดทำ” เพื่อให้ห้องกลับไปรอทำความสะอาด
              </li>
            </ul>
          </section>
        </>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-end sm:inset-x-auto sm:right-5 sm:bottom-5">
        {notice && (
          <p
            role="status"
            className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-lg border border-ok/25 bg-ok-soft px-3.5 py-2.5 text-[13px] font-medium text-ok shadow-lift"
          >
            <CheckIcon size={15} className="shrink-0" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice('')}
              aria-label="ปิดข้อความ"
              className="shrink-0 rounded p-0.5 text-ok/70 transition-colors hover:text-ok"
            >
              <XIcon size={13} />
            </button>
          </p>
        )}
      </div>
    </section>
  )
}
