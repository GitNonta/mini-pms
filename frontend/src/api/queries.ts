import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type {
  AccountingSummary,
  DataResponse,
  DueRow,
  HousekeepingRoom,
  MonthlyReport,
  PageMeta,
  Payment,
  ReportMode,
  Reservation,
  Room,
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

/** Reads every page: the contract caps pageSize at 500 and tells us how many pages exist. */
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
  reservations: (query: ReservationQuery) => ['reservations', query] as const,
  monthlyReport: (month: string, mode: ReportMode) => ['monthlyReport', month, mode] as const,
}

export function useRooms() {
  return useQuery({ queryKey: queryKeys.rooms, queryFn: fetchRooms })
}

/** The Housekeeping Board polls every 5 s so changes show within 10 s without a manual refresh (PRODUCT.md 2.2). */
export const HOUSEKEEPING_POLL_MS = 5000

export function useHousekeepingRooms() {
  return useQuery({
    queryKey: ['housekeeping'] as const,
    queryFn: async () => (await api.get<DataResponse<HousekeepingRoom[]>>('/housekeeping/rooms')).data,
    refetchInterval: HOUSEKEEPING_POLL_MS,
  })
}

/** The calendar polls so a hold that ran out leaves the grid without a manual refresh (ADR-020). */
export const HOLD_POLL_MS = 15_000

export function useReservations(query: ReservationQuery, refetchInterval?: number) {
  return useQuery({ queryKey: queryKeys.reservations(query), queryFn: () => fetchAllReservations(query), refetchInterval })
}

export function useMonthlyReport(month: string, mode: ReportMode) {
  return useQuery({ queryKey: queryKeys.monthlyReport(month, mode), queryFn: () => fetchMonthlyReport(month, mode) })
}

// Accounting (API_CONTRACT 4.14)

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
