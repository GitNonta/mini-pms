import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type {
  AccountingSummary,
  AvailableRoom,
  DataResponse,
  DueRow,
  HousekeepingRoom,
  MonthlyReport,
  OtaChannel,
  OtaChannelCode,
  OtaSyncLog,
  PageMeta,
  Payment,
  ReportMode,
  Reservation,
  Room,
  RoomType,
} from './types'

interface Page<T> extends DataResponse<T[]> {
  meta: PageMeta
}

export interface ReservationQuery {
  from?: string
  to?: string
  roomId?: number
  status?: string
  checkInOn?: string
  checkOutOn?: string
}

const PAGE_SIZE = 500

/** อ่านทุกหน้า: สัญญากำหนด pageSize ไม่เกิน 500 และบอกจำนวนหน้าทั้งหมดไว้ */
export async function fetchAllReservations(query: ReservationQuery): Promise<Reservation[]> {
  const all: Reservation[] = []
  for (let page = 1; ; page += 1) {
    const res = await api.get<Page<Reservation>>('/reservations', { ...query, page, pageSize: PAGE_SIZE })
    all.push(...res.data)
    if (page >= res.meta.totalPages) return all
  }
}

export async function fetchRooms(): Promise<Room[]> {
  return (await api.get<DataResponse<Room[]>>('/rooms')).data
}

export async function fetchMonthlyReport(month: string, mode: ReportMode): Promise<MonthlyReport> {
  return (await api.get<DataResponse<MonthlyReport>>('/reports/monthly', { month, mode })).data
}

export const queryKeys = {
  rooms: ['rooms'] as const,
  roomTypes: ['room-types'] as const,
  reservations: (query: ReservationQuery) => ['reservations', query] as const,
  monthlyReport: (month: string, mode: ReportMode) => ['monthlyReport', month, mode] as const,
  otaChannels: ['ota', 'channels'] as const,
  otaLogs: (channel?: OtaChannelCode) => ['ota', 'logs', channel ?? 'ALL'] as const,
}

export function useRooms() {
  return useQuery({ queryKey: queryKeys.rooms, queryFn: fetchRooms })
}

/** ประเภทห้องทั้งหมด (หน้าจัดการห้อง + ตรวจจำนวนแขกสูงสุดของประเภท) */
export async function fetchRoomTypes(): Promise<RoomType[]> {
  return (await api.get<DataResponse<RoomType[]>>('/room-types')).data
}

export function useRoomTypes() {
  return useQuery({ queryKey: queryKeys.roomTypes, queryFn: fetchRoomTypes })
}

/** หน้าจองตรงฝั่งแขก: อ่านห้องว่างเท่านั้น ไม่มีการสร้างการจอง (P3.1) */
export function useAvailableRooms(checkIn: string, checkOut: string, enabled: boolean) {
  return useQuery({
    queryKey: ['available-rooms', checkIn, checkOut] as const,
    queryFn: async () =>
      (await api.get<DataResponse<AvailableRoom[]>>('/rooms/available', { checkIn, checkOut })).data,
    enabled: enabled && !!checkIn && !!checkOut,
  })
}

/** บอร์ดแม่บ้าน poll ทุก 5 วินาที การเปลี่ยนแปลงจึงแสดงภายใน 10 วินาทีโดยไม่ต้องรีเฟรชเอง (PRODUCT.md 2.2) */
export const HOUSEKEEPING_POLL_MS = 5000

export function useHousekeepingRooms() {
  return useQuery({
    queryKey: ['housekeeping'] as const,
    queryFn: async () => (await api.get<DataResponse<HousekeepingRoom[]>>('/housekeeping/rooms')).data,
    refetchInterval: HOUSEKEEPING_POLL_MS,
  })
}

/** ปฏิทิน poll เพื่อให้การถือห้องที่หมดอายุหลุดออกจากตารางเองโดยไม่ต้องรีเฟรช (ADR-020) */
export const HOLD_POLL_MS = 15_000

export function useReservations(query: ReservationQuery, refetchInterval?: number) {
  return useQuery({ queryKey: queryKeys.reservations(query), queryFn: () => fetchAllReservations(query), refetchInterval })
}

export function useMonthlyReport(month: string, mode: ReportMode) {
  return useQuery({ queryKey: queryKeys.monthlyReport(month, mode), queryFn: () => fetchMonthlyReport(month, mode) })
}

// บัญชี (API_CONTRACT 4.14)

export interface PaymentsQuery {
  from?: string
  to?: string
  reservationId?: number
  page?: number
  pageSize?: number
  [key: string]: string | number | undefined
}

export async function fetchPayments(query: PaymentsQuery): Promise<Page<Payment>> {
  return api.get<Page<Payment>>('/payments', query)
}

export const accountingKeys = {
  summary: (from: string, to: string) => ['accounting-summary', from, to] as const,
  due: (date: string) => ['accounting-due', date] as const,
  payments: (query: PaymentsQuery) => ['payments', query] as const,
}

export function useAccountingSummary(from: string, to: string) {
  return useQuery({
    queryKey: accountingKeys.summary(from, to),
    queryFn: async () => (await api.get<DataResponse<AccountingSummary>>('/accounting/summary', { from, to })).data,
  })
}

export function useAccountingDue(date: string) {
  return useQuery({
    queryKey: accountingKeys.due(date),
    queryFn: async () => (await api.get<DataResponse<DueRow[]>>('/accounting/due', { date })).data,
  })
}

export function usePayments(query: PaymentsQuery) {
  return useQuery({ queryKey: accountingKeys.payments(query), queryFn: () => fetchPayments(query) })
}

// ช่องทาง OTA (API_CONTRACT 4.15)
export function useOtaChannels() {
  return useQuery({
    queryKey: queryKeys.otaChannels,
    queryFn: async () => (await api.get<DataResponse<OtaChannel[]>>('/ota/channels')).data,
  })
}

export function useOtaSyncLogs(channel?: OtaChannelCode) {
  return useQuery({
    queryKey: queryKeys.otaLogs(channel),
    queryFn: async () => (await api.get<DataResponse<OtaSyncLog[]>>('/ota/logs', { channel, limit: 50 })).data,
  })
}
