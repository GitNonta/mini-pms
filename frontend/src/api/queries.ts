import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { DataResponse, PageMeta, Reservation, Room } from './types'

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

export const queryKeys = {
  rooms: ['rooms'] as const,
  reservations: (query: ReservationQuery) => ['reservations', query] as const,
}

export function useRooms() {
  return useQuery({ queryKey: queryKeys.rooms, queryFn: fetchRooms })
}

export function useReservations(query: ReservationQuery) {
  return useQuery({ queryKey: queryKeys.reservations(query), queryFn: () => fetchAllReservations(query) })
}
