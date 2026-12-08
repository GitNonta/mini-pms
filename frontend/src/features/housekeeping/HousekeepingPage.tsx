import { useState } from 'react'
import { HOUSEKEEPING_POLL_MS, useHousekeepingRooms, useReservations } from '../../api/queries'
import type { HousekeepingRoom, RoomTypeCode } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import {
  BanIcon,
  BedIcon,
  BrushIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  WarningIcon,
  XIcon,
} from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, formatDate, formatTimeAtHotel, todayAtHotel } from '../../lib/date'
import RoomMap from './RoomMap'
import RoomRow from './RoomRow'
import TurnoverBoard from './TurnoverBoard'

const NEEDS_WORK = (room: HousekeepingRoom) => room.operationalStatus === 'ACTIVE' && room.housekeepingStatus !== 'CLEAN'

/** วันจันทร์ของสัปดาห์ที่มี `day` */
function weekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() // 0 = วันอาทิตย์
  return addDays(day, -((weekday + 6) % 7))
}

/** "1 – 7 ธ.ค. 2569" และใส่ทั้งสองเดือนเมื่อสัปดาห์คาบเกี่ยว */
function rangeLabel(start: string, end: string): string {
  const [day1, month1] = formatDate(start).split(' ')
  const [, month2] = formatDate(end).split(' ')
  return month1 === month2 ? `${day1} – ${formatDate(end)}` : `${day1} ${month1} – ${formatDate(end)}`
}

const PERIODS = [
  { key: 'week', label: 'รายสัปดาห์' },
  { key: 'today', label: 'วันนี้' },
] as const

type Period = (typeof PERIODS)[number]['key']

function Stat({ icon: Icon, value, label, tint }: { icon: typeof BedIcon; value: number; label: string; tint: string }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={`grid size-12 shrink-0 place-items-center rounded-xl border ${tint}`}>
        <Icon size={22} />
      </span>
      <span className="min-w-0">
        <span className="block text-[28px] font-semibold leading-none tracking-tight tabular-nums">{value}</span>
        <span className="mt-1.5 block truncate text-[12.5px] text-ink-soft">{label}</span>
      </span>
    </div>
  )
}

export default function HousekeepingPage() {
  const query = useHousekeepingRooms()
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [type, setType] = useState<'all' | RoomTypeCode>('all')
  const [period, setPeriod] = useState<Period>('week')
  const [weekOffset, setWeekOffset] = useState(0)
  const [waitingOnly, setWaitingOnly] = useState(false)
  const rooms = query.data
  const done = (message: string) => {
    setProblem('')
    setNotice(message)
  }
  const failed = (message: string) => {
    setNotice('')
    setProblem(message)
  }

  const all = rooms ?? []
  const types = [...new Map(all.map((r) => [r.roomType.code, r.roomType.name])).entries()]
  const today = todayAtHotel()
  const start = addDays(weekStart(today), weekOffset * 7)
  const end = addDays(start, 6)

  // ช่วงเวลาคือสัปดาห์ของแม่บ้าน: การจองที่ออกภายในสัปดาห์นี้คือห้องที่
  // จะต้องทำความสะอาด ช่วงนี้จึงใช้ทำเครื่องหมายบนแผนที่แทนการซ่อนห้อง
  const departuresQuery = useReservations({ from: period === 'today' ? today : start, to: period === 'today' ? today : end })
  const departures = new Set(
    (departuresQuery.data ?? [])
      .filter((r) => r.status !== 'CANCELLED' && r.checkOut >= (period === 'today' ? today : start) && r.checkOut <= (period === 'today' ? today : end))
      .map((r) => r.room.id),
  )
  const byType = type === 'all' ? all : all.filter((r) => r.roomType.code === type)
  const work = byType.filter(NEEDS_WORK)
  const shown = waitingOnly ? work : byType
  const scope = waitingOnly
    ? 'เฉพาะห้องรอทำความสะอาด'
    : period === 'today'
      ? `แขกออกวันนี้ ${formatDate(today)} · ${departures.size} ห้อง`
      : `แขกออกช่วง ${rangeLabel(start, end)} · ${departures.size} ห้อง`

  const stats = {
    total: all.length,
    ready: all.filter((r) => r.operationalStatus === 'ACTIVE' && r.housekeepingStatus === 'CLEAN').length,
    pending: all.filter(NEEDS_WORK).length,
    off: all.filter((r) => r.operationalStatus === 'OUT_OF_SERVICE').length,
  }

  return (
    <section aria-labelledby="hk-title">
      <PageHeader
        id="hk-title"
        title="งานแม่บ้าน"
        icon={<BrushIcon size={26} />}
        iconTone="soft"
        subtitle={
          <>
            ตรวจสอบสถานะห้อง และยืนยันการทำความสะอาด · อัปเดตอัตโนมัติทุก {HOUSEKEEPING_POLL_MS / 1000} วินาที
            {query.dataUpdatedAt > 0 && <> · โหลดล่าสุด {formatTimeAtHotel(new Date(query.dataUpdatedAt).toISOString(), true)} น.</>}
          </>
        }
        actions={
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink shadow-card">
                <CalendarIcon size={15} className="shrink-0 text-ink-soft" />
                <span className="whitespace-nowrap tabular-nums">{rangeLabel(start, end)}</span>
                <ChevronDownIcon size={14} className="shrink-0 text-ink-mute" />
              </span>
              <button type="button" onClick={() => setWeekOffset((n) => n - 1)} aria-label="สัปดาห์ก่อนหน้า" className="btn-icon size-9">
                <ChevronLeftIcon size={15} />
              </button>
              <button type="button" onClick={() => setWeekOffset((n) => n + 1)} aria-label="สัปดาห์ถัดไป" className="btn-icon size-9">
                <ChevronRightIcon size={15} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PERIODS.map((p) => {
                const on = !waitingOnly && period === p.key
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setWaitingOnly(false)
                      setPeriod(p.key)
                    }}
                    className={`inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium transition-colors ${
                      on ? 'border-brand bg-brand text-white shadow-card hover:bg-brand-dark' : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    {p.label}
                  </button>
                )
              })}
              <button
                type="button"
                aria-pressed={waitingOnly}
                onClick={() => setWaitingOnly((v) => !v)}
                className={`inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium transition-colors ${
                  waitingOnly ? 'border-brand bg-brand text-white shadow-card hover:bg-brand-dark' : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink'
                }`}
              >
                เฉพาะห้องรอทำความสะอาด
              </button>
            </div>
          </div>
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

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3">
              <TurnoverBoard rooms={all} />

              <section aria-labelledby="hk-work" className="card min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                  <WarningIcon size={16} className="shrink-0 text-warn" />
                  <h2 id="hk-work" className="text-sm font-semibold">
                    ห้องที่ต้องทำความสะอาด
                  </h2>
                  <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                    ({work.length} ห้อง)
                  </span>
                  <label className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-mute">
                    <span className="sr-only">กรองตามประเภทห้อง</span>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as 'all' | RoomTypeCode)}
                      className="field h-8 w-auto cursor-pointer py-0 pr-7 text-xs"
                    >
                      <option value="all">ทุกประเภท</option>
                      {types.map(([code, name]) => (
                        <option key={code} value={code}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div
                  role="region"
                  aria-label="ตารางห้องที่ต้องทำความสะอาด"
                  tabIndex={0}
                  className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <table className="table-quiet hk-table w-full">
                    <caption className="sr-only">ห้องที่ต้องทำความสะอาด</caption>
                    <thead>
                      <tr>
                        <th scope="col">ห้อง</th>
                        <th scope="col">สถานะปัจจุบัน</th>
                        <th scope="col" className="hidden sm:table-cell">
                          เปลี่ยนสถานะเมื่อ
                        </th>
                        <th scope="col" className="whitespace-nowrap text-right">
                          การดำเนินการ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {work.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-10 text-center text-[13px] text-ink-mute">
                            ไม่มีห้องที่ต้องทำความสะอาดในประเภทนี้
                          </td>
                        </tr>
                      ) : (
                        work.map((room) => <RoomRow key={room.id} room={room} onDone={done} onError={failed} />)
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section aria-labelledby="hk-tips" className="rounded-card border border-info/20 bg-info-soft p-4">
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
                  <li className="flex gap-2">
                    <ClockIcon size={13} className="mt-0.5 shrink-0 text-info" />
                    แผงสถานะห้องด้านขวาแสดงห้องที่เปลี่ยนสถานะในช่วงที่เลือก และห้องที่ยังรอทำความสะอาดเสมอ
                  </li>
                </ul>
              </section>
            </div>

            <RoomMap rooms={shown} scope={scope} departures={departures} />
          </div>
        </>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-end sm:inset-x-auto sm:bottom-5 sm:right-5">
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
