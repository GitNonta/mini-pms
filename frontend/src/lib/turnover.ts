import type { HousekeepingRoom, Reservation } from '../api/types'

// เวลามาตรฐานของโรงแรมไทย: เช็คเอาท์ 12:00 เช็คอิน 14:00 (นาทีนับจากเที่ยงคืนเวลาโรงแรม)
// ยังไม่มีในสัญญา API จึงเป็นค่าเริ่มต้นฝั่งหน้าจอ และผู้ใช้ปรับได้ในการ์ดรอบห้อง
export const CHECKOUT_MINUTES = 12 * 60
export const CHECKIN_MINUTES = 14 * 60

/** นาทีนับจากเที่ยงคืนตามเวลาโรงแรม (Asia/Bangkok) ไม่ขึ้นกับเขตเวลาเบราว์เซอร์ */
export function minutesAtHotel(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now)
  const hour = Number(parts.find((p) => p.type === 'hour')?.value) % 24
  return hour * 60 + Number(parts.find((p) => p.type === 'minute')?.value)
}

export function formatClock(minutes: number): string {
  const day = Math.floor(minutes / 1440)
  const m = minutes - day * 1440
  const text = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return day > 0 ? `${text} (+${day} วัน)` : text
}

/** "HH:MM" → นาทีนับจากเที่ยงคืน; null ถ้าไม่ใช่เวลาที่ถูกต้อง */
export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!m) return null
  const [h, min] = [Number(m[1]), Number(m[2])]
  return h < 24 && min < 60 ? h * 60 + min : null
}

export type TurnoverState = 'READY' | 'ON_TIME' | 'LATE'

export interface TurnoverRow {
  room: HousekeepingRoom
  /** แขกที่ออกวันนี้ (ถ้ามี) */
  departing: Reservation | null
  /** แขกที่รอเช็คอินวันนี้ */
  arriving: Reservation
  state: TurnoverState
  /** แม่บ้านกำลังทำห้องนี้อยู่ (สถานะ CLEANING) */
  inProgress: boolean
  /** เวลาที่คาดว่าห้องจะสะอาด (นาทีนับจากเที่ยงคืน) ว่างเมื่อห้องพร้อมแล้ว */
  readyAt: number | null
  /** นาทีที่เลยเวลาเช็คอิน */
  lateBy: number
}

export interface TurnoverPlan {
  rows: TurnoverRow[]
  toClean: number
  late: number
  finishAt: number | null
  /** จำนวนแม่บ้านขั้นต่ำที่ทำทันก่อนเวลาเช็คอิน (null ถ้าไม่มีงาน หรือเพิ่มคนแล้วก็ยังไม่ทัน) */
  staffNeeded: number | null
}

const ACTIVE_ARRIVAL = (r: Reservation) => r.status === 'CONFIRMED' || r.status === 'PENDING'
const MIN_REMAINING = 5

interface Task {
  room: HousekeepingRoom
  departing: Reservation | null
  arriving: Reservation
  /** เริ่มได้เร็วสุดเมื่อไร */
  start: number
  duration: number
  inProgress: boolean
}

/**
 * จัดคิวให้แม่บ้านที่ว่างก่อน: งานที่กำลังทำอยู่ถือว่าจับแม่บ้านไว้ก่อนจนเสร็จ
 * จากนั้นห้องที่เริ่มได้เร็วกว่าถูกส่งให้แม่บ้านคนที่ว่างเร็วสุด คืน finish ตามลำดับของ tasks
 */
function schedule(tasks: Task[], staff: number, now: number): number[] {
  const free = Array<number>(Math.max(1, staff)).fill(now)
  const finish = new Map<Task, number>()
  const order = [...tasks].sort(
    (a, b) => Number(b.inProgress) - Number(a.inProgress) || a.start - b.start || a.room.roomNumber.localeCompare(b.room.roomNumber),
  )
  for (const task of order) {
    let slot = 0
    for (let i = 1; i < free.length; i++) if (free[i] < free[slot]) slot = i
    const begin = Math.max(free[slot], task.inProgress ? now : task.start)
    free[slot] = begin + task.duration
    finish.set(task, free[slot])
  }
  return tasks.map((t) => finish.get(t)!)
}

/**
 * แผนทำความสะอาดห้องที่มีแขกเช็คอินวันนี้ เทียบกับเวลาเช็คอินมาตรฐาน
 * - ห้องที่แขกเดิมยังไม่เช็คเอาท์ เริ่มก่อนเวลาเช็คเอาท์ไม่ได้
 * - ห้อง CLEANING นับเวลาที่เหลือจากเวลาที่เริ่มทำ (statusChangedAt) อย่างน้อย 5 นาที
 */
export function planTurnover(opts: {
  rooms: HousekeepingRoom[]
  arrivals: Reservation[]
  departures: Reservation[]
  nowAt: Date
  staff: number
  minutesPerRoom: number
  checkoutMinutes?: number
  checkinMinutes?: number
}): TurnoverPlan {
  const staff = Math.max(1, Math.floor(opts.staff))
  const minutes = Math.max(1, Math.floor(opts.minutesPerRoom))
  const checkout = opts.checkoutMinutes ?? CHECKOUT_MINUTES
  const checkin = opts.checkinMinutes ?? CHECKIN_MINUTES
  const now = minutesAtHotel(opts.nowAt)
  const roomById = new Map(opts.rooms.map((r) => [r.id, r]))
  const departingByRoom = new Map(opts.departures.filter((r) => r.status !== 'CANCELLED').map((r) => [r.room.id, r]))

  const tasks: Task[] = []
  const ready: TurnoverRow[] = []
  for (const arriving of opts.arrivals.filter(ACTIVE_ARRIVAL)) {
    const room = roomById.get(arriving.room.id)
    if (!room || room.operationalStatus !== 'ACTIVE') continue
    const departing = departingByRoom.get(room.id) ?? null
    const stillInHouse = departing?.status === 'CHECKED_IN'
    if (room.housekeepingStatus === 'CLEAN' && !stillInHouse) {
      ready.push({ room, departing, arriving, state: 'READY', inProgress: false, readyAt: null, lateBy: 0 })
      continue
    }
    const inProgress = room.housekeepingStatus === 'CLEANING' && !stillInHouse
    let duration = minutes
    if (inProgress && room.statusChangedAt) {
      const elapsed = Math.floor((opts.nowAt.getTime() - Date.parse(room.statusChangedAt)) / 60_000)
      duration = Math.min(minutes, Math.max(MIN_REMAINING, minutes - Math.max(0, elapsed)))
    }
    tasks.push({ room, departing, arriving, start: stillInHouse ? Math.max(now, checkout) : now, duration, inProgress })
  }

  const finishes = schedule(tasks, staff, now)
  const rows: TurnoverRow[] = tasks.map((t, i) => {
    const lateBy = Math.max(0, finishes[i] - checkin)
    return { room: t.room, departing: t.departing, arriving: t.arriving, state: lateBy > 0 ? 'LATE' : 'ON_TIME', inProgress: t.inProgress, readyAt: finishes[i], lateBy }
  })

  let staffNeeded: number | null = null
  for (let s = 1; s <= tasks.length; s++) {
    if (schedule(tasks, s, now).every((f) => f <= checkin)) {
      staffNeeded = s
      break
    }
  }

  return {
    rows: [...rows, ...ready].sort((a, b) => Number(b.state === 'LATE') - Number(a.state === 'LATE') || a.room.roomNumber.localeCompare(b.room.roomNumber)),
    toClean: tasks.length,
    late: rows.filter((r) => r.state === 'LATE').length,
    finishAt: finishes.length ? Math.max(...finishes) : null,
    staffNeeded,
  }
}
