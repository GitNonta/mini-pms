import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useReservations, useRooms } from '../../api/queries'
import type { Reservation, Room } from '../../api/types'
import { useCreateBooking } from '../../components/CreateBooking'
import {
  BedIcon,
  BellIcon,
  BrushIcon,
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  DashboardIcon,
  PlusIcon,
  SearchIcon,
  SparkleIcon,
  SunIcon,
  WarningIcon,
} from '../../components/icons'
import { ErrorState, LoadingState } from '../../components/states'
import { addDays, formatDate, formatTimeAtHotel, todayAtHotel } from '../../lib/date'
import FrontDeskRow from './FrontDeskRow'

/** Day and month as 24/12, the way the front desk writes a check-in date on paper. */
function shortDM(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: '2-digit' }).format(new Date(`${date}T00:00:00Z`))
}

/** Reference palette: this page uses the calm blue accents of the front-desk mockup, not the app's green. */
const BLUE = { text: 'text-[#1d4ed8]', soft: 'bg-[#eff4ff]', border: 'border-[#dbe6fe]' }

function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(new Date()))
  if (hour < 12) return 'สวัสดีตอนเช้า!'
  if (hour < 17) return 'สวัสดีตอนบ่าย!'
  return 'สวัสดีตอนเย็น!'
}

interface KpiProps {
  icon: ReactNode
  tone: string
  value: number
  unit: string
  detail?: string
}

function Kpi({ icon, tone, value, unit, detail }: KpiProps) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[11.5px] leading-tight text-ink-mute">{unit}</p>
        <p className="mt-0.5 flex items-baseline gap-1">
          <span className="text-[22px] font-bold leading-none tabular-nums">{value}</span>
          <span className="text-[12px] text-ink-soft">ห้อง</span>
        </p>
        {detail && <p className="mt-0.5 text-[11px] text-ink-mute">{detail}</p>}
      </div>
    </div>
  )
}

const CHIP: Record<'free' | 'booked' | 'left' | 'closed', string> = {
  free: 'bg-[#e9f7ee] text-[#15803d] border-[#c8ecd4]',
  booked: BLUE.soft + ' ' + BLUE.text + ' ' + BLUE.border,
  left: 'bg-warn-soft text-warn border-warn/25',
  closed: 'bg-canvas text-ink-soft border-line',
}

function StatusChip({ kind }: { kind: 'free' | 'booked' | 'left' | 'closed' }) {
  const label = kind === 'free' ? 'ว่าง' : kind === 'booked' ? 'จอง' : kind === 'left' ? 'เช็คเอาท์แล้ว' : 'ปิดปรับปรุง'
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${CHIP[kind]}`}>{label}</span>
}

function roomState(room: Room, hasBooking: boolean): 'free' | 'booked' | 'left' | 'closed' {
  if (room.operationalStatus === 'OUT_OF_SERVICE') return 'closed'
  if (room.housekeepingStatus === 'DIRTY' || room.housekeepingStatus === 'CLEANING') return 'left'
  if (hasBooking) return 'booked'
  return 'free'
}

function QuickTile({ to, onClick, icon, label, tone }: { to?: string; onClick?: () => void; icon: ReactNode; label: string; tone: string }) {
  const body = (
    <>
      <span className={`grid size-10 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <span className="mt-2 block text-center text-[12px] font-medium leading-snug text-ink">{label}</span>
    </>
  )
  const className = 'flex flex-col items-center rounded-xl border border-line bg-surface px-2 py-3 transition-colors hover:bg-sheet'
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  )
}

interface Alert {
  tone: string
  text: string
  time: string
}

export default function TodayPage() {
  const [day, setDay] = useState(() => todayAtHotel())
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [tab, setTab] = useState<'in' | 'out'>('in')
  const openCreate = useCreateBooking()

  const rooms = useRooms()
  const arrivals = useReservations({ checkInOn: day, status: 'CONFIRMED' })
  const departures = useReservations({ checkOutOn: day, status: 'CHECKED_IN' })
  const staying = useReservations({ status: 'CHECKED_IN' })
  // Departures of the viewed day have their own tab, so only guests staying beyond it are listed here.
  const inHouse = useMemo(() => (staying.data ?? []).filter((r) => r.checkOut > day), [staying.data, day])
  // A stale row unmounts right after its PATCH, so its message has to live on the page, not in the row.
  const done = (message: string) => {
    setProblem('')
    setNotice(message)
  }
  const overnight = useReservations({ from: day, to: addDays(day, 1) })

  const activeRooms = (rooms.data ?? []).filter((r) => r.isActive)
  const bookingsToday = (overnight.data ?? []).filter((r) => r.status !== 'CANCELLED')
  const byRoom = new Map<number, Reservation>()
  for (const r of bookingsToday) byRoom.set(r.room.id, r)

  const available = activeRooms.filter((r) => r.operationalStatus === 'ACTIVE' && r.housekeepingStatus === 'CLEAN').length
  const bookedRooms = activeRooms.filter((r) => byRoom.has(r.id)).length
  const total = activeRooms.length
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0)
  const arrivalCount = arrivals.data?.length ?? 0
  const departureCount = departures.data?.length ?? 0

  // The room list is the page's backbone; a failed booking lookup must not blank the whole shift view.
  const loadError = rooms.error

  const alerts: Alert[] = []
  for (const room of activeRooms) {
    if (alerts.length >= 2) break
    if (room.operationalStatus === 'OUT_OF_SERVICE') continue
    if (room.housekeepingStatus === 'DIRTY' || room.housekeepingStatus === 'CLEANING') {
      const stay = byRoom.get(room.id)
      alerts.push({
        tone: 'bg-warn',
        text: `ห้อง ${room.roomNumber} เช็คเอาท์แล้ว รอทำความสะอาด`,
        time: stay?.checkoutAt ? `${formatTimeAtHotel(stay.checkoutAt)}` : 'วันนี้',
      })
    }
  }
  if (arrivalCount > 0) {
    alerts.push({ tone: 'bg-[#2563eb]', text: `มีการจองรอเช็คอินวันนี้ ${arrivalCount} รายการ`, time: 'วันนี้' })
  }
  for (const room of activeRooms) {
    if (alerts.length >= 3) break
    if (room.operationalStatus === 'OUT_OF_SERVICE') {
      alerts.push({ tone: 'bg-ink-mute', text: `ห้อง ${room.roomNumber} ปิดปรับปรุง`, time: '—' })
    }
  }

  return (
    <section aria-labelledby="today-title" className="flex flex-col gap-3 lg:h-[calc(100dvh-8.75rem)] lg:min-h-0">
      {/* Greeting and shift chrome */}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-warn/20 bg-warn-soft text-warn">
          <SunIcon size={28} />
        </span>
        <div className="min-w-0">
          <h1 id="today-title" className="text-[22px] font-bold leading-tight tracking-tight">
            {greeting()}
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-soft">พร้อมให้บริการแขกของโรงแรม</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="relative flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-medium text-ink shadow-card">
            <CalendarIcon size={15} className="text-ink-mute" />
            <span className="whitespace-nowrap">{formatDate(day)}</span>
            <span className="whitespace-nowrap text-ink-soft">({day === todayAtHotel() ? 'วันนี้' : 'วันที่เลือก'})</span>
            <ChevronDownIcon size={14} className="text-ink-mute" />
            <label htmlFor="today-date" className="sr-only">
              ดูวันที่
            </label>
            <input
              id="today-date"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer border-0 p-0 opacity-0"
            />
          </div>
          <button
            type="button"
            aria-label={`การแจ้งเตือน ${alerts.length} รายการ`}
            className="relative grid size-9 place-items-center rounded-lg border border-line bg-surface text-ink-soft shadow-card hover:text-ink"
          >
            <BellIcon size={17} />
            {alerts.length > 0 && <span aria-hidden="true" className="absolute right-2 top-2 size-1.5 rounded-full bg-danger" />}
          </button>
          <span className="flex items-center gap-2 rounded-lg border border-line bg-surface py-1 pl-1 pr-2.5 shadow-card">
            <span className="grid size-8 place-items-center rounded-full bg-[#2563eb] text-[11px] font-semibold text-white">FO</span>
            <span className="hidden leading-tight sm:block">
              <span className="block text-[12px] font-semibold">Front Office</span>
              <span className="block text-[10.5px] text-ink-mute">Front Desk</span>
            </span>
          </span>
        </div>
      </div>

      <p aria-live="polite" className={notice ? 'text-sm font-medium text-ok' : 'sr-only'}>
        {notice}
      </p>
      {problem && (
        <p role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm font-medium text-danger">
          {problem} รายการถูกโหลดใหม่จากเซิร์ฟเวอร์แล้ว
        </p>
      )}

      {loadError ? (
        <div className="card">
          <ErrorState error={loadError} onRetry={() => { void rooms.refetch(); void overnight.refetch() }} />
        </div>
      ) : (
        <>
          <div className="grid shrink-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={<BedIcon size={20} />} tone="bg-[#e8efff] text-[#2563eb]" value={total} unit="ห้องทั้งหมด" />
            <Kpi icon={<CheckIcon size={20} />} tone="bg-[#e9f7ee] text-[#15803d]" value={available} unit="ห้องว่าง" detail={`(${pct(available)}%)`} />
            <Kpi icon={<CalendarIcon size={20} />} tone="bg-[#e8efff] text-[#2563eb]" value={bookedRooms} unit="มีการจองวันนี้" detail={`(${pct(bookedRooms)}%)`} />
            <Kpi icon={<WarningIcon size={20} />} tone="bg-warn-soft text-warn" value={departureCount} unit="เช็คเอาท์วันนี้" />
          </div>

          <div className="grid gap-3 xl:grid-cols-2 lg:min-h-0 lg:flex-1">
            {/* Room timetable for the day */}
            <section aria-labelledby="rooms-today-title" className="card flex min-h-0 flex-col overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <CalendarIcon size={16} className={BLUE.text} />
                <h2 id="rooms-today-title" className="text-[14px] font-semibold">
                  ตารางห้องพักวันนี้
                </h2>
              </div>
              {rooms.isPending ? (
                <LoadingState label="กำลังโหลดตารางห้องพัก" />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="ตารางห้องพักวันนี้ เลื่อนดูได้"
                  className="min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <table className="w-full border-collapse text-[12.5px]">
                    <caption className="sr-only">ห้องพักและแขกของแต่ละห้องในวันนี้</caption>
                    <thead className="sticky top-0 z-10 bg-sheet text-[11px] text-ink-mute">
                      <tr>
                        <th scope="col" className="border-b border-line px-3 py-2 text-left font-medium">ห้อง</th>
                        <th scope="col" className="border-b border-line px-3 py-2 text-left font-medium">
                          เช้า <span className="font-normal">(06-12)</span>
                        </th>
                        <th scope="col" className="border-b border-line px-3 py-2 text-left font-medium">
                          บ่าย <span className="font-normal">(18-24)</span>
                        </th>
                        <th scope="col" className="border-b border-line px-3 py-2 text-center font-medium">สถานะ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeRooms.map((room) => {
                        const stay = byRoom.get(room.id)
                        const kind = roomState(room, Boolean(stay))
                        const arriving = stay?.checkIn === day
                        return (
                          <tr key={room.id} className="odd:bg-white even:bg-[#fbfcff]">
                            <th scope="row" className="border-b border-line/70 px-3 py-2 text-left font-semibold">{room.roomNumber}</th>
                            <td className="border-b border-line/70 px-3 py-1.5">
                              {stay ? (
                                <span className={`inline-flex max-w-full items-center gap-1 rounded-md px-2 py-1 text-[11.5px] ${BLUE.soft} ${BLUE.text}`}>
                                  <span className="truncate">{stay.guestName}</span>
                                  {arriving && (
                                    <span className="whitespace-nowrap text-[10.5px] text-ink-soft">(Check-in: {shortDM(stay.checkIn)})</span>
                                  )}
                                </span>
                              ) : (
                                <span className="block text-center text-[11.5px] text-ink-mute">ว่าง</span>
                              )}
                            </td>
                            <td className="border-b border-line/70 px-3 py-1.5">
                              {kind === 'left' ? (
                                <span className="inline-flex rounded-md bg-warn-soft px-2 py-1 text-[11.5px] text-warn">เตรียมทำความสะอาด</span>
                              ) : (
                                <span className="block text-center text-[11.5px] text-ink-mute">ว่าง</span>
                              )}
                            </td>
                            <td className="border-b border-line/70 px-3 py-1.5 text-center">
                              <StatusChip kind={kind} />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-[11px] text-ink-soft">
                {[
                  ['bg-[#2563eb]', 'มีการจอง'],
                  ['bg-[#22c55e]', 'ว่าง'],
                  ['bg-warn', 'เช็คเอาท์แล้ว'],
                  ['bg-ink-mute', 'ปิดปรับปรุง'],
                ].map(([dot, label]) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
                    {label}
                  </span>
                ))}
              </div>
            </section>

            {/* Check-in / check-out list with tabs */}
            <section aria-labelledby="desk-title" className="card flex min-h-0 flex-col overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <ClockIcon size={16} className={BLUE.text} />
                <h2 id="desk-title" className="text-[14px] font-semibold">
                  รายการเช็คอิน / เช็คเอาท์ วันนี้
                </h2>
                <Link to="/" className={`ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium ${BLUE.text} hover:underline`}>
                  ดูทั้งหมด
                  <span aria-hidden="true">→</span>
                </Link>
              </div>

              <div role="tablist" aria-label="ประเภทรายการ" className="flex gap-1.5 px-4 pt-3">
                {([
                  ['in', `เช็คอินวันนี้ (${arrivalCount})`],
                  ['out', `เช็คเอาท์วันนี้ (${departureCount})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    role="tab"
                    type="button"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      tab === key ? `${BLUE.soft} ${BLUE.text}` : 'text-ink-soft hover:bg-sheet'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-2 grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_auto] gap-2 border-y border-line/70 bg-sheet px-3 py-1.5 text-[10.5px] text-ink-mute">
                <span>เวลา</span>
                <span>ชื่อแขก</span>
                <span className="text-center">ห้อง</span>
                <span className="text-right">การดำเนินการ</span>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {tab === 'in' ? (
                  arrivals.error ? (
                    <ErrorState error={arrivals.error} onRetry={() => void arrivals.refetch()} />
                  ) : !arrivals.data ? (
                    <LoadingState label="กำลังโหลดรายการเช็คอิน" />
                  ) : arrivals.data.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[12.5px] text-ink-mute">ไม่มีแขกที่รอเช็คอินในวันนี้</p>
                  ) : (
                    <section aria-label="แขกที่มาถึง">
                      <ul>
                        {arrivals.data.map((r) => (
                          <FrontDeskRow key={r.id} reservation={r} room={(rooms.data ?? []).find((x) => x.id === r.room.id)} action="check-in" day={day} onDone={done} onStale={setProblem} />
                        ))}
                      </ul>
                    </section>
                  )
                ) : departures.error ? (
                  <ErrorState error={departures.error} onRetry={() => void departures.refetch()} />
                ) : !departures.data ? (
                  <LoadingState label="กำลังโหลดรายการเช็คเอาท์" />
                ) : departures.data.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[12.5px] text-ink-mute">ไม่มีแขกที่รอเช็คเอาท์ในวันนี้</p>
                ) : (
                  <section aria-label="แขกที่ออก">
                    <ul>
                      {departures.data.map((r) => (
                        <FrontDeskRow key={r.id} reservation={r} room={(rooms.data ?? []).find((x) => x.id === r.room.id)} action="check-out" day={day} onDone={done} onStale={setProblem} />
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </section>
          </div>

          <section aria-labelledby="inhouse-title" className="card shrink-0 overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <ClockIcon size={16} className={BLUE.text} />
              <h2 id="inhouse-title" className="text-[14px] font-semibold">
                แขกที่เข้าพักอยู่
              </h2>
              <span className="ml-auto text-[11.5px] text-ink-mute">{inHouse.length} รายการ</span>
            </div>
            {staying.error ? (
              <ErrorState error={staying.error} onRetry={() => void staying.refetch()} />
            ) : staying.isPending ? (
              <LoadingState label="กำลังโหลดแขกที่เข้าพักอยู่" />
            ) : inHouse.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-ink-mute">ไม่มีแขกที่เข้าพักอยู่ต่อหลังวันนี้</p>
            ) : (
              <ul>
                {inHouse.map((r) => (
                  <FrontDeskRow
                    key={r.id}
                    reservation={r}
                    room={(rooms.data ?? []).find((x) => x.id === r.room.id)}
                    action="in-house"
                    day={day}
                    onDone={done}
                    onStale={setProblem}
                  />
                ))}
              </ul>
            )}
          </section>

          <div className="grid shrink-0 gap-3 xl:grid-cols-2">
            {/* Quick menu */}
            <section aria-labelledby="quick-title" className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <SparkleIcon size={16} className={BLUE.text} />
                <span className="text-[13px] font-semibold" id="quick-title">เมนูด่วน</span>
              </div>
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
                <QuickTile onClick={openCreate} icon={<PlusIcon size={18} />} tone="bg-[#e8efff] text-[#2563eb]" label="จองห้องใหม่" />
                <QuickTile to="/" icon={<SearchIcon size={18} />} tone="bg-[#f3ecff] text-[#7c3aed]" label="ค้นหาห้องว่าง" />
                <QuickTile to="/housekeeping" icon={<BrushIcon size={18} />} tone="bg-[#e9f7ee] text-[#15803d]" label="แจ้งแม่บ้าน (ห้องเช็คเอาท์)" />
                <QuickTile to="/dashboard" icon={<DashboardIcon size={18} />} tone="bg-warn-soft text-warn" label="รายงานสรุป" />
              </div>
            </section>

            {/* Alerts */}
            <section aria-labelledby="alerts-title" className="card overflow-hidden">
              <div className="flex items-center gap-2 bg-warn-soft px-4 py-3">
                <WarningIcon size={16} className="text-warn" />
                <h2 id="alerts-title" className="text-[14px] font-semibold text-warn">
                  แจ้งเตือนสำคัญ
                </h2>
                <Link to="/housekeeping" className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-warn hover:underline">
                  ดูทั้งหมด
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
              {alerts.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12.5px] text-ink-mute">ไม่มีการแจ้งเตือน</p>
              ) : (
                <ul>
                  {alerts.map((a) => (
                    <li key={a.text} className="flex items-center gap-2.5 border-b border-line/70 px-4 py-2.5 text-[12.5px] last:border-b-0">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${a.tone}`} />
                      <span className="min-w-0 flex-1 truncate text-ink-soft">{a.text}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-ink-mute">{a.time}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  )
}
