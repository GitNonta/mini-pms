import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReservationPayload } from '../lib/reservationForm'
import { api } from './client'
import type { DataResponse, Reservation, ReservationStatus } from './types'

/** After any write, the matrix and room lists must be reloaded from the server. */
function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all([client.invalidateQueries({ queryKey: ['reservations'] }), client.invalidateQueries({ queryKey: ['rooms'] })])
}

export function useCreateReservation() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (payload: ReservationPayload) => (await api.post<DataResponse<Reservation>>('/reservations', payload)).data,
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

export function useSetReservationStatus() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ id, status }: { id: number; status: ReservationStatus }) =>
      (await api.patch<DataResponse<Reservation>>(`/reservations/${id}/status`, { status })).data,
    onSuccess: refresh,
  })
}
