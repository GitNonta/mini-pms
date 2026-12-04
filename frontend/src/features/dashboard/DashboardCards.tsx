import { Link } from 'react-router-dom'
import type { Reservation, Room } from '../../api/types'
import HousekeepingBadge from '../../components/HousekeepingBadge'
import {
  ArrowRightIcon,
  BedIcon,
  BrushIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  PlusIcon,
  RoomsIcon,
  UploadIcon,
} from '../../components/icons'
import type { DashboardForecastDay, DashboardRoomTypeSummary, DashboardSummary } from '../../lib/dashboard'
import { formatDate } from '../../lib/date'
import { formatTHB } from '../../lib/money'

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value))
}

function sharePct(part: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((part / total) * 1000) / 10
}

/** Short Thai day + month label (UTC-safe, ADR-003) for the 7-day forecast axis. */
function formatShortDay(date: string): string {
  const parts = formatDate(date).split(' ')
  return parts.length >= 2 ? `${parts[0]} ${parts[1]}` : date
}

export function KpiCardsRow({ summary }: { summary: DashboardSummary }) {
  const occupancyBarWidth = `${clampPct(summary.occupancyTonightPct)}%`

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">อัตราเข้าพักคืนนี้</p>
            <p className="mt-2 text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {summary.occupancyTonightPct}%
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/15 bg-brand-soft text-brand-dark">
            <BedIcon size={20} />
          </span>
        </div>
        <div className="mt-3">
          <p className="text-xs leading-relaxed text-ink-soft">
            เข้าพัก <span className="font-semibold tabular-nums text-ink">{summary.occupiedTonight}</span> / ว่าง{' '}
            <span className="font-semibold tabular-nums text-ink">{summary.availableTonight}</span> จาก{' '}
            <span className="tabular-nums">{summary.activeRooms}</span> ห้องพร้อมขาย
          </p>
          <div
            role="progressbar"
            aria-label="อัตราเข้าพักคืนนี้"
            aria-valuenow={summary.occupancyTonightPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-canvas"
          >
            <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: occupancyBarWidth }} />
          </div>
        </div>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">แขกมาถึงวันนี้</p>
            <p className="mt-2 text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {summary.arrivalsToday.length}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-info/15 bg-info-soft text-info">
            <CalendarIcon size={20} />
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
          <span>
            พร้อมเช็คอิน <span className="font-semibold tabular-nums text-ink">{summary.arrivalsReadyCount}</span>
          </span>
          {summary.arrivalsBlockedCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-warn/25 bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
              <span aria-hidden="true">●</span>
              รอทำความสะอาด/ไม่พร้อม {summary.arrivalsBlockedCount}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-ok/25 bg-ok-soft px-2 py-0.5 text-[11px] font-medium text-ok">
              <span aria-hidden="true">✓</span>
              ทุกห้องพร้อมแล้ว
            </span>
          )}
        </div>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">แขกออกวันนี้</p>
            <p className="mt-2 text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {summary.departuresToday.length}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-warn/15 bg-warn-soft text-warn">
            <ClockIcon size={20} />
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          รอเช็คเอาท์วันนี้ · กำลังเข้าพักทั้งหมด{' '}
          <span className="font-semibold tabular-nums text-ink">{summary.inHouseCount}</span> รายการ
        </p>
      </article>

      <article className="card flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-soft">ยอดจองเดือนนี้ ({summary.monthly.monthLabel})</p>
            <p className="mt-2 truncate text-[26px] font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[28px]">
              {formatTHB(summary.monthly.revenue)}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-ok/15 bg-ok-soft text-ok">
            <BuildingIcon size={20} />
          </span>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-soft">
          <span className="font-semibold tabular-nums text-ink">{summary.monthly.nightsSold}</span> คืน · Occupancy{' '}
          <span className="font-semibold tabular-nums text-ink">{summary.monthly.occupancyPct}%</span> · ตามการจอง (Booked)
        </p>
      </article>
    </div>
  )
}

export function HousekeepingReadinessCard({ summary }: { summary: DashboardSummary }) {
  const { housekeeping, totalRooms } = summary
  const items = [
    {
      key: 'clean',
      label: 'สะอาดพร้อมรับแขก (CLEAN)',
      symbol: '✓',
      count: housekeeping.clean,
      pct: sharePct(housekeeping.clean, totalRooms),
      barClass: 'bg-ok',
      tileClass: 'border-ok/20 bg-ok-soft/45',
      badgeClass: 'text-ok',
    },
    {
      key: 'cleaning',
      label: 'กำลังทำความสะอาด (CLEANING)',
      symbol: '◐',
      count: housekeeping.cleaning,
      pct: sharePct(housekeeping.cleaning, totalRooms),
      barClass: 'bg-info',
      tileClass: 'border-info/20 bg-info-soft/45',
      badgeClass: 'text-info',
    },
    {
      key: 'dirty',
      label: 'รอทำความสะอาด (DIRTY)',
      symbol: '●',
      count: housekeeping.dirty,
      pct: sharePct(housekeeping.dirty, totalRooms),
      barClass: 'bg-warn',
      tileClass: 'border-warn/20 bg-warn-soft/45',
      badgeClass: 'text-warn',
    },
    {
      key: 'outOfService',
      label: 'ปิดซ่อม (OUT_OF_SERVICE)',
      symbol: '×',
      count: housekeeping.outOfService,
      pct: sharePct(housekeeping.outOfService, totalRooms),
      barClass: 'bg-danger',
      tileClass: 'border-danger/20 bg-danger-soft/45',
      badgeClass: 'text-danger',
    },
  ] as const

  const barAriaLabel = `สถานะความพร้อมห้องพักจากทั้งหมด ${totalRooms} ห้อง: สะอาด ${housekeeping.clean} ห้อง, กำลังทำความสะอาด ${housekeeping.cleaning} ห้อง, รอทำความสะอาด ${housekeeping.dirty} ห้อง, ปิดซ่อม ${housekeeping.outOfService} ห้อง`

  return (
    <section aria-labelledby="dash-housekeeping-title" className="card flex flex-col p-5 lg:col-span-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="dash-housekeeping-title" className="text-sm font-semibold text-ink">
            สถานะความพร้อมห้องพัก
          </h2>
          <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-soft">
            {totalRooms} ห้อง
          </span>
        </div>
        <Link
          to="/housekeeping"
          className="inline-flex items-center gap-1 text-xs font-medium text-brand transition-colors hover:text-brand-dark"
        >
          ไปหน้าแม่บ้าน
          <ArrowRightIcon size={14} />
        </Link>
      </div>

      <div
        role="img"
        aria-label={barAriaLabel}
        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-canvas"
      >
        {items.map((item) =>
          item.count > 0 ? (
            <span
              key={item.key}
              className={`${item.barClass} h-full transition-[width] duration-300`}
              style={{ width: `${clampPct(item.pct)}%` }}
            />
          ) : null,
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {items.map((item) => (
          <div key={item.key} className={`min-w-0 rounded-lg border p-3 ${item.tileClass}`}>
            <div className="flex items-center justify-between gap-1">
              <span aria-hidden="true" className={`text-xs font-semibold leading-none ${item.badgeClass}`}>
                {item.symbol}
              </span>
              <span className="text-[11px] font-medium tabular-nums text-ink-soft">{item.pct}%</span>
            </div>
            <p className="mt-2 text-xl font-semibold leading-none tabular-nums text-ink">{item.count}</p>
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-soft">{item.label}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function OccupancyForecastCard({ forecast }: { forecast: DashboardForecastDay[] }) {
  return (
    <section aria-labelledby="dash-forecast-title" className="card flex flex-col p-5 lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="dash-forecast-title" className="text-sm font-semibold text-ink">
            แนวโน้มการเข้าพัก 7 วันข้างหน้า
          </h2>
          <p className="mt-0.5 text-[11.5px] text-ink-mute">แสดงจำนวนห้องที่เข้าพักเทียบห้องพร้อมขาย และแขกเข้า (+)/ออก (-)</p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-xs font-medium text-brand transition-colors hover:text-brand-dark"
        >
          เปิดตารางห้อง
          <ArrowRightIcon size={14} />
        </Link>
      </div>

      <div className="mt-4 overflow-x-auto pb-1">
        <ol
          aria-label="แนวโน้มการเข้าพักรายวัน 7 วันข้างหน้า"
          className="grid min-w-[300px] grid-cols-7 gap-1.5 sm:gap-2.5"
        >
          {forecast.map((day, index) => {
            const isToday = index === 0
            const barHeight = day.occupied > 0 ? `${Math.max(12, clampPct(day.pct))}%` : '0%'
            const label = isToday ? 'วันนี้' : formatShortDay(day.date)
            return (
              <li key={day.date} className="flex min-w-0 flex-col items-center text-center">
                <span className="text-[11px] font-medium tabular-nums text-ink-soft">{day.pct}%</span>
                <div
                  title={`${formatDate(day.date)}: เข้าพัก ${day.occupied}/${day.sellable} ห้อง (${day.pct}%)`}
                  className="mt-1.5 flex h-28 w-full items-end justify-center rounded-md border border-line/80 bg-sheet p-1"
                >
                  <div
                    className={`w-full max-w-8 rounded-t-sm transition-[height] duration-300 ${isToday ? 'bg-brand' : 'bg-brand/70'}`}
                    style={{ height: barHeight }}
                  />
                </div>
                <span className={`mt-2 truncate text-[11px] ${isToday ? 'font-semibold text-brand-dark' : 'font-medium text-ink'}`}>
                  {label}
                </span>
                <span className="mt-0.5 text-[11px] font-semibold tabular-nums text-ink">
                  {day.occupied}/{day.sellable}
                </span>
                <span className="mt-0.5 text-[10px] tabular-nums text-ink-mute">
                  +{day.arrivals} / -{day.departures}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

export function RoomTypeBreakdownCard({ byRoomType }: { byRoomType: DashboardRoomTypeSummary[] }) {
  return (
    <section aria-labelledby="dash-room-types-title" className="card flex flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="dash-room-types-title" className="text-sm font-semibold text-ink">
          ภาพรวมแยกตามประเภทห้อง (คืนนี้)
        </h2>
      </div>

      {byRoomType.length === 0 ? (
        <p className="mt-4 text-xs text-ink-mute">ยังไม่มีประเภทห้องที่เปิดใช้งาน</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {byRoomType.map((roomType) => {
            const availablePct = roomType.sellable > 0 ? clampPct((roomType.availableTonight / roomType.sellable) * 100) : 0
            return (
              <li key={roomType.code} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{roomType.name}</span>
                  <span className="text-xs font-medium tabular-nums text-ink-mute">{formatTHB(roomType.basePrice)}/คืน</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs tabular-nums text-ink-soft">
                    ว่าง <span className="font-semibold text-ink">{roomType.availableTonight}</span>/{roomType.sellable} ห้อง
                  </span>
                  {roomType.needsCleaning > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warn/25 bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
                      <span aria-hidden="true">●</span>
                      รอทำความสะอาด {roomType.needsCleaning}
                    </span>
                  )}
                </div>
                <div
                  role="progressbar"
                  aria-label={`ห้องว่างคืนนี้ประเภท ${roomType.name}`}
                  aria-valuenow={roomType.availableTonight}
                  aria-valuemin={0}
                  aria-valuemax={roomType.sellable}
                  className="h-2 w-full overflow-hidden rounded-full bg-canvas"
                >
                  <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${availablePct}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function ArrivalsPreviewCard({
  arrivals,
  roomsById,
}: {
  arrivals: Reservation[]
  roomsById: Map<number, Room>
}) {
  const preview = arrivals.slice(0, 5)

  return (
    <section aria-labelledby="dash-arrivals-title" className="card flex flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="dash-arrivals-title" className="text-sm font-semibold text-ink">
          แขกที่มาถึงวันนี้
        </h2>
        <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-soft">
          {arrivals.length} รายการ
        </span>
      </div>

      {arrivals.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line-strong bg-sheet px-3.5 py-6 text-center text-xs text-ink-soft">
          ไม่มีแขกที่รอเช็คอินวันนี้
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {preview.map((r) => {
            const room = roomsById.get(r.room.id)
            return (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-1 last:pb-1">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{r.guestName}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-ink-soft">
                    ห้อง {r.room.roomNumber} · {r.nights} คืน · {formatTHB(r.totalAmount)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  {room && <HousekeepingBadge status={room.housekeepingStatus} />}
                  {room?.operationalStatus === 'OUT_OF_SERVICE' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-danger/25 bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">
                      <span aria-hidden="true">×</span>
                      ปิดซ่อม
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {arrivals.length > preview.length && (
        <p className="mt-2 text-[11.5px] text-ink-mute">
          แสดง {preview.length} จากทั้งหมด {arrivals.length} รายการ
        </p>
      )}

      <Link
        to="/today"
        className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-medium text-brand transition-colors hover:text-brand-dark"
      >
        จัดการเช็คอินทั้งหมด
        <ArrowRightIcon size={14} />
      </Link>
    </section>
  )
}

export function AttentionAndActionsCard({
  roomsNeedingCleaning,
  onCreateBooking,
}: {
  roomsNeedingCleaning: Room[]
  onCreateBooking: () => void
}) {
  const preview = roomsNeedingCleaning.slice(0, 5)

  return (
    <section aria-labelledby="dash-attention-title" className="card flex flex-col p-5 md:col-span-2 xl:col-span-1">
      <div className="flex items-center justify-between gap-2">
        <h2 id="dash-attention-title" className="text-sm font-semibold text-ink">
          ห้องที่ต้องดูแล & ทางลัดทำงาน
        </h2>
        {roomsNeedingCleaning.length > 0 && (
          <span className="rounded-full border border-warn/25 bg-warn-soft px-2 py-0.5 text-[11px] font-medium tabular-nums text-warn">
            {roomsNeedingCleaning.length} ห้อง
          </span>
        )}
      </div>

      {roomsNeedingCleaning.length === 0 ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-ok/20 bg-ok-soft/60 px-3 py-2.5 text-xs font-medium text-ok">
          <CheckIcon size={15} className="shrink-0" />
          <span>ทุกห้องที่เปิดขายสะอาดพร้อมใช้งาน</span>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {preview.map((room) => (
            <li key={room.id} className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-1">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">ห้อง {room.roomNumber}</p>
                <p className="text-xs text-ink-mute">{room.roomType.name}</p>
              </div>
              <HousekeepingBadge status={room.housekeepingStatus} />
            </li>
          ))}
        </ul>
      )}

      {roomsNeedingCleaning.length > preview.length && (
        <p className="mt-2 text-[11.5px] text-ink-mute">
          และอีก {roomsNeedingCleaning.length - preview.length} ห้องในหน้าแม่บ้าน
        </p>
      )}

      <div className="mt-auto border-t border-line pt-4">
        <p className="section-label">ทางลัดทำงาน</p>
        <div className="mt-2.5 space-y-2">
          <button type="button" onClick={onCreateBooking} className="btn btn-primary w-full">
            <PlusIcon size={15} />
            สร้างการจองใหม่
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/" className="btn btn-quiet justify-start px-2.5 text-xs">
              <RoomsIcon size={14} className="shrink-0" />
              <span className="truncate">ตารางห้องว่าง</span>
            </Link>
            <Link to="/today" className="btn btn-quiet justify-start px-2.5 text-xs">
              <CalendarIcon size={14} className="shrink-0" />
              <span className="truncate">Front Desk วันนี้</span>
            </Link>
            <Link to="/housekeeping" className="btn btn-quiet justify-start px-2.5 text-xs">
              <BrushIcon size={14} className="shrink-0" />
              <span className="truncate">งานแม่บ้าน</span>
            </Link>
            <Link to="/import" className="btn btn-quiet justify-start px-2.5 text-xs">
              <UploadIcon size={14} className="shrink-0" />
              <span className="truncate">นำเข้า CSV</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
