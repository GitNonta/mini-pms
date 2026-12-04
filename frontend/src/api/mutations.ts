import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReservationPayload } from '../lib/reservationForm'
import { isStaleReservationError } from '../lib/errors'
import { api } from './client'
import type { DataResponse, HousekeepingStatus, Reservation, ReservationStatus, Room } from './types'

/**
 * After any write, the matrix and room lists must be reloaded from the server.
 *
 * Deliberately not awaited: React Query only runs the callbacks passed to `mutate()` while the component that
 * called it is still mounted, and on /today that component is the row the reload removes. Awaiting the reload
 * here meant the row could unmount first, so `onSuccess` never ran and the "เช็คเอาท์… สำเร็จ" notice silently
 * disappeared — intermittent, depending on how fast the reload came back.
 */
function useRefresh() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: ['reservations'] })
    void client.invalidateQueries({ queryKey: ['rooms'] })
  }
}

export function useCreateReservation() {
  const refresh = useRefresh()
  return useMutation({
    // PENDING asks for a 15-minute hold; the server stamps holdExpiresAt (API_CONTRACT 4.7).
    mutationFn: async (payload: ReservationPayload & { status?: 'PENDING' | 'CONFIRMED' }) =>
      (await api.post<DataResponse<Reservation>>('/reservations', payload)).data,
    onSuccess: refresh,
  })
}

export function useUpdateReservation() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: ReservationPayload }) =>
      (await api.patch<DataResponse<Reservation>>(`/reservations/${id}`, payload)).data,
    onSuccess: refresh,
  })
}

/** Always reloads afterwards, success or not: a rejected transition usually means someone else changed the room first. */
export function useSetHousekeeping() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: HousekeepingStatus }) =>
      (await api.patch<DataResponse<Room>>(`/rooms/${id}/housekeeping`, { status })).data,
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: ['housekeeping'] }), client.invalidateQueries({ queryKey: ['rooms'] })]),
  })
}

export function useSetReservationStatus() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: ReservationStatus }) =>
      (await api.patch<DataResponse<Reservation>>(`/reservations/${id}/status`, { status })).data,
    onSuccess: refresh,
    // Someone else changed or removed the booking: the screen is stale, so reload it (not awaited, as above).
    onError: (err) => {
      if (isStaleReservationError(err)) refresh()
    },
  })
}
