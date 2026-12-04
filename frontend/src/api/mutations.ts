import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReservationPayload } from '../lib/reservationForm'
import { isStaleReservationError } from '../lib/errors'
import { api } from './client'
import type { DataResponse, HousekeepingStatus, Reservation, ReservationStatus, Room } from './types'

/**
 * หลังการเขียนข้อมูลทุกครั้ง เมทริกซ์และรายการห้องต้องโหลดใหม่จากเซิร์ฟเวอร์
 *
 * จงใจไม่ await: React Query เรียก callback ที่ส่งให้ `mutate()` เฉพาะตอนคอมโพเนนต์ที่เรียกยัง mount อยู่
 * และบน /today คอมโพเนนต์นั้นคือแถวที่การโหลดใหม่ลบออกไป การ await การโหลดใหม่
 * ตรงนี้ทำให้แถวอาจ unmount ก่อน `onSuccess` จึงไม่ทำงาน และข้อความ "เช็คเอาท์… สำเร็จ" หายเงียบ ๆ
 * เป็นครั้งคราว ขึ้นกับว่าการโหลดใหม่ตอบกลับมาเร็วแค่ไหน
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
    // PENDING คือการขอถือห้องไว้ 15 นาที เซิร์ฟเวอร์จะประทับ holdExpiresAt (API_CONTRACT 4.7)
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

/** โหลดใหม่ทุกครั้งหลังจบงาน ไม่ว่าสำเร็จหรือไม่: การเปลี่ยนสถานะที่ถูกปฏิเสธมักแปลว่ามีคนอื่นเปลี่ยนห้องไปก่อน */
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
    // มีคนอื่นเปลี่ยนหรือลบการจองนี้ไปแล้ว หน้าจอจึงล้าสมัย ต้องโหลดใหม่ (ไม่ await เช่นเดียวกับข้างบน)
    onError: (err) => {
      if (isStaleReservationError(err)) refresh()
    },
  })
}
