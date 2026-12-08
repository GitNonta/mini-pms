import { useEffect, useState } from 'react'
import { useReservations } from '../../api/queries'
import type { HousekeepingRoom } from '../../api/types'
import { ClockIcon } from '../../components/icons'
import { ErrorState, LoadingState } from '../../components/states'
import { todayAtHotel } from '../../lib/date'
import { CHECKIN_MINUTES, CHECKOUT_MINUTES, formatClock, parseClock, planTurnover, type TurnoverState } from '../../lib/turnover'

const STORAGE_KEY = 'mini-pms.turnover.settings'

// เก็บเป็นข้อความเพื่อให้ลบแล้วพิมพ์ใหม่ได้ ค่าที่ใช้คำนวณเป็นจำนวนเต็มบวกเสมอ
interface Settings {
  staff: string
  minutes: string
  checkout: string
  checkin: string
}

const DEFAULTS: Settings = { staff: '2', minutes: '30', checkout: formatClock(CHECKOUT_MINUTES), checkin: formatClock(CHECKIN_MINUTES) }

function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Record<keyof Settings, unknown>>
    return {
      staff: Number(raw.staff) >= 1 ? String(raw.staff) : DEFAULTS.staff,
      minutes: Number(raw.minutes) >= 1 ? String(raw.minutes) : DEFAULTS.minutes,
      checkout: typeof raw.checkout === 'string' && parseClock(raw.checkout) !== null ? raw.checkout : DEFAULTS.checkout,
      checkin: typeof raw.checkin === 'string' && parseClock(raw.checkin) !== null ? raw.checkin : DEFAULTS.checkin,
    }
  } catch {
    return DEFAULTS
  }
}

const positive = (value: string, fallback: number) => (Number(value) >= 1 ? Math.floor(Number(value)) : fallback)

const PILL: Record<TurnoverState, { label: string; cls: string }> = {
  LATE: { label: 'อาจไม่ทัน', cls: 'bg-danger-soft text-danger' },
  ON_TIME: { label: 'ทัน', cls: 'bg-ok-soft text-ok' },
  READY: { label: 'พร้อมแล้ว', cls: 'bg-ok-soft text-ok' },
}

/**
 * รอบห้องวันนี้: ห้องที่มีแขกเช็คอิน 14:00 แต่ยังไม่สะอาด เทียบกับกำลังแม่บ้าน
 * เวลามาตรฐาน: เช็คเอาท์ 12:00 เช็คอิน 14:00 (lib/turnover.ts)
 */
export default function TurnoverBoard({ rooms }: { rooms: HousekeepingRoom[] }) {
  const today = todayAtHotel()
  const arrivals = useReservations({ checkInOn: today })
  const departures = useReservations({ checkOutOn: today })
  const [settings, setSettings] = useState(loadSettings)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // เก็บค่าไม่ได้ก็ใช้ต่อในหน้านี้ได้
    }
  }

  const error = arrivals.error ?? departures.error
  const checkout = parseClock(settings.checkout) ?? CHECKOUT_MINUTES
  const checkin = parseClock(settings.checkin) ?? CHECKIN_MINUTES
  const timesInvalid = checkin <= checkout
  const plan =
    arrivals.data && departures.data && !timesInvalid
      ? planTurnover({
          rooms,
          arrivals: arrivals.data,
          departures: departures.data,
          nowAt: now,
          staff: positive(settings.staff, 2),
          minutesPerRoom: positive(settings.minutes, 30),
          checkoutMinutes: checkout,
          checkinMinutes: checkin,
        })
      : null

  return (
    <section aria-labelledby="hk-turnover" className="card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <ClockIcon size={16} className="shrink-0 text-brand-dark" />
        <h2 id="hk-turnover" className="text-sm font-semibold">
          รอบห้องวันนี้
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-3 text-[12px] text-ink-soft">
          <label className="flex items-center gap-1.5">
            เช็คเอาท์
            <input
              type="time"
              value={settings.checkout}
              onChange={(e) => update({ checkout: e.target.value })}
              aria-label="เวลาเช็คเอาท์มาตรฐาน"
              className="field h-8 w-24 py-0 text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5">
            เช็คอิน
            <input
              type="time"
              value={settings.checkin}
              onChange={(e) => update({ checkin: e.target.value })}
              aria-label="เวลาเช็คอินมาตรฐาน"
              className="field h-8 w-24 py-0 text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5">
            แม่บ้าน
            <input
              type="number"
              min={1}
              max={30}
              value={settings.staff}
              onChange={(e) => update({ staff: e.target.value })}
              aria-label="จำนวนแม่บ้าน"
              className="field h-8 w-16 py-0 text-xs"
            />
            คน
          </label>
          <label className="flex items-center gap-1.5">
            ห้องละ
            <input
              type="number"
              min={5}
              max={240}
              step={5}
              value={settings.minutes}
              onChange={(e) => update({ minutes: e.target.value })}
              aria-label="นาทีต่อห้อง"
              className="field h-8 w-16 py-0 text-xs"
            />
            นาที
          </label>
        </div>
      </div>

      {timesInvalid ? (
        <p role="alert" className="px-4 py-6 text-center text-[13px] font-medium text-danger">
          เวลาเช็คอินต้องหลังเวลาเช็คเอาท์ กรุณาตรวจสอบเวลาด้านบน
        </p>
      ) : error ? (
        <ErrorState error={error} onRetry={() => void Promise.all([arrivals.refetch(), departures.refetch()])} />
      ) : !plan ? (
        <LoadingState label="กำลังคำนวณรอบห้อง" />
      ) : plan.rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-ink-mute">วันนี้ไม่มีแขกเช็คอินที่ต้องเตรียมห้อง</p>
      ) : (
        <>
          <p
            role={plan.late > 0 ? 'alert' : 'status'}
            className={`border-b border-line px-4 py-2.5 text-[13px] font-medium ${plan.late > 0 ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok'}`}
          >
            {plan.toClean === 0
              ? 'ห้องของแขกที่เข้าวันนี้พร้อมทุกห้อง'
              : plan.late > 0
                ? `ต้องทำอีก ${plan.toClean} ห้อง คาดเสร็จ ${formatClock(plan.finishAt ?? 0)} อาจไม่ทัน ${plan.late} ห้อง` +
                  (plan.staffNeeded
                    ? ` · ใช้แม่บ้าน ${plan.staffNeeded} คนจะทัน ${formatClock(checkin)}`
                    : ` · เพิ่มแม่บ้านก็ยังไม่ทัน ${formatClock(checkin)}`)
                : `ต้องทำอีก ${plan.toClean} ห้อง คาดเสร็จ ${formatClock(plan.finishAt ?? 0)} ทันเวลาเช็คอิน`}
          </p>
          <div role="region" aria-label="ตารางรอบห้องวันนี้" tabIndex={0} className="max-h-96 overflow-auto focus-visible:outline-2 focus-visible:outline-brand">
            <table className="table-quiet w-full">
              <caption className="sr-only">ห้องที่มีแขกเช็คอินวันนี้และกำหนดเวลาทำความสะอาด</caption>
              <thead>
                <tr>
                  <th scope="col">ห้อง</th>
                  <th scope="col">แขกออก</th>
                  <th scope="col">แขกเข้า</th>
                  <th scope="col">คาดว่าสะอาด</th>
                  <th scope="col">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.map((row) => (
                  <tr key={row.room.id}>
                    <th scope="row" className="font-medium tabular-nums">
                      {row.room.roomNumber}
                    </th>
                    <td className="max-w-36 truncate text-[13px]">{row.departing ? `${row.departing.guestName} · ${formatClock(checkout)}` : '—'}</td>
                    <td className="max-w-36 truncate text-[13px]">{`${row.arriving.guestName} · ${formatClock(checkin)}`}</td>
                    <td className="whitespace-nowrap tabular-nums text-[13px]">
                      {row.readyAt === null ? '—' : formatClock(row.readyAt)}
                      {row.lateBy > 0 && <span className="ml-1 text-[11px] text-danger">(เลย {row.lateBy} นาที)</span>}
                    </td>
                    <td>
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${PILL[row.state].cls}`}>{PILL[row.state].label}</span>
                      {row.inProgress && <span className="ml-1.5 text-[11px] text-info">กำลังทำอยู่</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2 text-[11px] text-ink-mute">
            คำนวณจากเวลามาตรฐานและค่าที่ตั้งไว้ด้านบน (แขกทุกรายถือว่าเข้าตามเวลามาตรฐาน) ห้องที่แม่บ้านกำลังทำนับเวลาที่เหลือจากเวลาที่เริ่ม เป็นการประมาณ
          </p>
        </>
      )}
    </section>
  )
}
