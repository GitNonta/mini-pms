import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MonthlyReport } from '../../api/types'
import {
  buildMonthlyReportCsv,
  currentMonthAtHotel,
  downloadMonthlyReportCsv,
  formatMonthTitle,
  isValidMonth,
  shiftMonth,
} from './reportCsv'

const sampleReport = (overrides: Partial<MonthlyReport> = {}): MonthlyReport => ({
  month: '2026-12',
  monthStart: '2026-12-01',
  nextMonthStart: '2027-01-01',
  daysInMonth: 31,
  mode: 'BOOKED',
  summary: {
    sellableRooms: 30,
    capacityRoomNights: 930,
    roomNightsSold: 120,
    occupancyPct: 12.9,
    revenue: '216000.00',
    adr: '1800.00',
    revpar: '232.26',
    reservationCount: 42,
    cancelledCount: 3,
  },
  byRoomType: [
    {
      code: 'STANDARD',
      name: 'Standard',
      basePrice: '1200.00',
      sellableRooms: 15,
      capacityRoomNights: 465,
      roomNightsSold: 30,
      occupancyPct: 6.45,
      revenue: '36000.00',
      adr: '1200.00',
    },
    {
      code: 'DELUXE',
      name: 'Deluxe, "Garden"\nWing',
      basePrice: '1800.00',
      sellableRooms: 15,
      capacityRoomNights: 465,
      roomNightsSold: 90,
      occupancyPct: 19.35,
      revenue: '180000.00',
      adr: '2000.00',
    },
  ],
  daily: [
    {
      date: '2026-12-01',
      occupiedRooms: 4,
      sellableRooms: 30,
      occupancyPct: 13.33,
      revenue: '7200.00',
      arrivals: 2,
      departures: 1,
    },
    {
      date: '2026-12-02',
      occupiedRooms: 5,
      sellableRooms: 30,
      occupancyPct: 16.67,
      revenue: '9000.00',
      arrivals: 1,
      departures: 0,
    },
  ],
  ...overrides,
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reportCsv helpers', () => {
  it('computes currentMonthAtHotel in Asia/Bangkok timezone', () => {
    // 2026-11-30T20:00:00Z คือ 2026-12-01 03:00 ที่กรุงเทพฯ (+07:00) แล้ว
    expect(currentMonthAtHotel(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12')
    expect(currentMonthAtHotel(new Date('2026-11-30T16:30:00Z'))).toBe('2026-11')
  })

  it('validates YYYY-MM month strings strictly', () => {
    expect(isValidMonth('2026-01')).toBe(true)
    expect(isValidMonth('2026-12')).toBe(true)
    expect(isValidMonth('2026-00')).toBe(false)
    expect(isValidMonth('2026-13')).toBe(false)
    expect(isValidMonth('2026-1')).toBe(false)
    expect(isValidMonth('2026-12-01')).toBe(false)
    expect(isValidMonth('')).toBe(false)
  })

  it('shifts months across year boundaries and multi-month jumps in UTC', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-12', -1)).toBe('2026-11')
    expect(shiftMonth('2026-03', 14)).toBe('2027-05')
    expect(shiftMonth('2026-03', -15)).toBe('2024-12')
    expect(shiftMonth('2026-08', 0)).toBe('2026-08')
    expect(() => shiftMonth('bad', 1)).toThrow(/Invalid month/)
  })

  it('formats Thai long month and Buddhist year in UTC', () => {
    const title = formatMonthTitle('2026-12')
    expect(title).toContain('ธันวาคม')
    expect(title).toContain('2569')
    expect(formatMonthTitle('not-a-month')).toBe('not-a-month')
  })

  it('builds CSV with UTF-8 BOM, summary metadata, room types, daily rows, and quote escaping', () => {
    const csv = buildMonthlyReportCsv(sampleReport())

    expect(csv.startsWith('\uFEFF')).toBe(true)
    const body = csv.slice(1)
    const lines = body.split('\n')

    expect(lines).toContain('เดือน,2026-12')
    expect(lines).toContain('โหมดรายงาน,BOOKED (ตามการจองทั้งหมดที่ไม่ยกเลิก)')
    expect(lines).toContain('ห้องพร้อมขาย,30')
    expect(lines).toContain('คืนห้องพร้อมขายทั้งหมด,930')
    expect(lines).toContain('คืนห้องที่ขายได้,120')
    expect(lines).toContain('อัตราการเข้าพัก (%),12.90')
    expect(lines).toContain('รายได้ค่าห้องรวม (THB),216000.00')
    expect(lines).toContain('ราคาเฉลี่ยต่อคืน ADR (THB),1800.00')
    expect(lines).toContain('RevPAR (THB),232.26')
    expect(lines).toContain('จำนวนการจอง,42')
    expect(lines).toContain('การจองที่ยกเลิก,3')

    // หัวข้อของแต่ละส่วน
    expect(lines).toContain('สรุปแยกตามประเภทห้อง')
    expect(lines).toContain(
      'รหัสประเภท,ชื่อประเภท,ราคาตั้งต้น,ห้องพร้อมขาย,คืนห้องทั้งหมด,คืนที่ขายได้,อัตราการเข้าพัก (%),ADR (THB),รายได้รวม (THB)',
    )
    expect(lines).toContain('STANDARD,Standard,1200.00,15,465,30,6.45,1200.00,36000.00')

    // คอมมา, อัญประกาศคู่ และการขึ้นบรรทัดใหม่ภายในชื่อ Deluxe
    expect(body).toContain('DELUXE,"Deluxe, ""Garden""\nWing",1800.00,15,465,90,19.35,2000.00,180000.00')

    // ส่วนรายวัน
    expect(lines).toContain('รายละเอียดรายวัน')
    expect(lines).toContain(
      'วันที่,ห้องที่มีผู้เข้าพัก,ห้องพร้อมขาย,อัตราการเข้าพัก (%),แขกเช็คอิน,แขกเช็คเอาท์,รายได้รายวัน (THB)',
    )
    expect(lines).toContain('2026-12-01,4,30,13.33,2,1,7200.00')
    expect(lines).toContain('2026-12-02,5,30,16.67,1,0,9000.00')
    expect(lines).not.toContain('สรุปแยกตามช่องทางการจอง')
  })

  it('appends channel breakdown section to CSV when report.bySource is provided', () => {
    const csv = buildMonthlyReportCsv(
      sampleReport({
        bySource: [
          {
            source: 'DIRECT',
            reservationCount: 10,
            roomNightsSold: 30,
            revenue: '54000.00',
            adr: '1800.00',
            revenueSharePct: 25,
          },
          {
            source: 'AGODA',
            reservationCount: 20,
            roomNightsSold: 60,
            revenue: '108000.00',
            adr: '1800.00',
            revenueSharePct: 50,
          },
          {
            source: 'WALK_IN',
            reservationCount: 12,
            roomNightsSold: 30,
            revenue: '54000.00',
            adr: '1800.00',
            revenueSharePct: 25,
          },
        ],
      }),
    )

    const lines = csv.slice(1).split('\n')
    expect(lines).toContain('สรุปแยกตามช่องทางการจอง')
    expect(lines).toContain(
      'ช่องทาง,รหัสช่องทาง,จำนวนการจอง,คืนที่ขายได้,ADR (THB),รายได้รวม (THB),สัดส่วน (%)',
    )
    expect(lines).toContain('หน้าเว็บโรงแรม,DIRECT,10,30,1800.00,54000.00,25.00')
    expect(lines).toContain('Agoda,AGODA,20,60,1800.00,108000.00,50.00')
    expect(lines).toContain('วอล์กอิน (Walk-in),WALK_IN,12,30,1800.00,54000.00,25.00')
  })

  it('downloads the CSV with mode-specific filename and revokes the object URL', () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:report-test')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadMonthlyReportCsv(sampleReport({ mode: 'STAYED' }))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blobArg = createObjectURL.mock.calls[0][0] as Blob
    expect(blobArg).toBeInstanceOf(Blob)
    expect(blobArg.type).toBe('text/csv;charset=utf-8')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report-test')
  })
})
