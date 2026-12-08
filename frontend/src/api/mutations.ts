import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ReservationPayload } from '../lib/reservationForm'
import { isStaleReservationError } from '../lib/errors'
import { api } from './client'
import type { DataResponse, HousekeepingStatus, Payment, PaymentMethod, Reservation, ReservationStatus, Room, RoomType } from './types'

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
    // การถือห้องเปลี่ยนห้องว่างทันที หน้าจองฝั่งแขกจึงต้องเห็นผลด้วย
    void client.invalidateQueries({ queryKey: ['available-rooms'] })
  }
}

export function useCreateReservation() {
  const refresh = useRefresh()
  return useMutation({
    // PENDING คือการขอถือห้องไว้ 15 นาที เซิร์ฟเวอร์จะประทับ holdExpiresAt (API_CONTRACT 4.7)
    mutationFn: async (
      payload: ReservationPayload & { status?: 'PENDING' | 'CONFIRMED'; source?: 'MANUAL' | 'WALK_IN' | 'DIRECT'; holdId?: number },
    ) => (await api.post<DataResponse<Reservation>>('/reservations', payload)).data,
    onSuccess: refresh,
  })
}

export function useUpdateReservation() {
  const refresh = useRefresh()
  return useMutation({
    // PATCH บางส่วนตามสัญญา 4.8: ทุกฟิลด์เลือกได้ (เช่น ย้ายห้องส่งแค่ { roomId })
    mutationFn: async ({ id, payload }: { id: number; payload: Partial<ReservationPayload> }) =>
      (await api.patch<DataResponse<Reservation>>(`/reservations/${id}`, payload)).data,
    onSuccess: refresh,
  })
}

/** บันทึกการชำระเงิน (API_CONTRACT 4.14) amount เป็นสตริงทศนิยม เช่น "5400.00" ห้ามส่ง float */
export function useCreatePayment() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { reservationId: number; amount: string; method: PaymentMethod }) =>
      (await api.post<DataResponse<Payment>>('/payments', input)).data,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['reservations'] })
      void client.invalidateQueries({ queryKey: ['payments'] })
    },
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

/** payload ของ PATCH /api/rooms/:id — ส่งเฉพาะฟิลด์ที่แก้ (เซิร์ฟเวอร์อัปเดตบางส่วน) */
export interface RoomUpdatePayload {
  roomNumber?: string
  roomTypeId?: number
  maxGuests?: number
  isActive?: boolean
  operationalStatus?: 'ACTIVE' | 'OUT_OF_SERVICE'
}

/** บันทึกการแก้ไขห้อง: เลขห้อง ประเภทห้อง จำนวนแขกสูงสุด และสถานะการใช้งาน */
export function useUpdateRoom() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: RoomUpdatePayload }) =>
      (await api.patch<DataResponse<Room>>(`/rooms/${id}`, payload)).data,
    // เลขห้องเปลี่ยนได้ ปฏิทิน/แม่บ้าน/หน้าจองต้องเห็นชื่อใหม่ทันที
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['rooms'] }),
        client.invalidateQueries({ queryKey: ['housekeeping'] }),
        client.invalidateQueries({ queryKey: ['available-rooms'] }),
      ]),
  })
}

/** payload ของ PATCH /api/room-types/:id — ชื่อประเภท ราคาพื้นฐาน และจำนวนแขกเริ่มต้น */
export interface RoomTypeUpdatePayload {
  name?: string
  basePrice?: string
  maxGuests?: number
}

/** บันทึกการแก้ไขประเภทห้อง: ชื่อประเภท ราคาต่อคืน และจำนวนแขกสูงสุดเริ่มต้น */
export function useUpdateRoomType() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: RoomTypeUpdatePayload }) =>
      (await api.patch<DataResponse<RoomType>>(`/room-types/${id}`, payload)).data,
    onSettled: () =>
      Promise.all([client.invalidateQueries({ queryKey: ['room-types'] }), client.invalidateQueries({ queryKey: ['rooms'] })]),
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
