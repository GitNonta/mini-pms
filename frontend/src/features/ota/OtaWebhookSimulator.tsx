/**
 * แผงจำลองรับ Webhook จาก Agoda และ Booking.com สำหรับทดสอบสร้าง/ยกเลิกการจอง
 * ครอบคลุมการแสดงผลเมื่อกันรายการซ้ำ (Deduplicated) และป้องกันการจองซ้อน (Overbooking 409)
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api } from '../../api/client'
import { queryKeys } from '../../api/queries'
import type {
  DataResponse,
  OtaChannelCode,
  OtaWebhookResult,
  RoomTypeCode,
} from '../../api/types'
import { PlayIcon } from '../../components/icons'
import { addDays, todayAtHotel } from '../../lib/date'
import { describeError, isApiError } from '../../lib/errors'
import { SOURCE_LABEL } from '../../lib/labels'

function defaultExternalBookingId(): string {
  const stamp = todayAtHotel().replaceAll('-', '')
  return `OTA-TEST-${stamp}-01`
}

export default function OtaWebhookSimulator() {
  const queryClient = useQueryClient()

  const [simChannel, setSimChannel] = useState<OtaChannelCode>('AGODA')
  const [simEvent, setSimEvent] = useState<'BOOKING_CREATED' | 'BOOKING_CANCELLED'>('BOOKING_CREATED')
  const [simRoomType, setSimRoomType] = useState<RoomTypeCode>('STANDARD')
  const [simCheckIn, setSimCheckIn] = useState(() => todayAtHotel())
  const [simCheckOut, setSimCheckOut] = useState(() => addDays(todayAtHotel(), 1))
  const [simGuestName, setSimGuestName] = useState('สมชาย ทดสอบ OTA')
  const [simExternalId, setSimExternalId] = useState(() => defaultExternalBookingId())
  const [simFeedback, setSimFeedback] = useState<{ tone: 'ok' | 'info' | 'error'; text: string } | null>(null)

  const webhookMutation = useMutation({
    mutationFn: async () => {
      const body =
        simEvent === 'BOOKING_CREATED'
          ? {
              event: 'BOOKING_CREATED',
              externalBookingId: simExternalId.trim(),
              roomTypeCode: simRoomType,
              checkIn: simCheckIn,
              checkOut: simCheckOut,
              guestName: simGuestName.trim(),
              guestCount: 2,
            }
          : {
              event: 'BOOKING_CANCELLED',
              externalBookingId: simExternalId.trim(),
            }
      const res = await api.post<DataResponse<OtaWebhookResult>>(
        `/ota/channels/${simChannel}/webhook`,
        body,
      )
      return res.data
    },
    onSuccess: (result) => {
      if (result.deduplicated) {
        const code = result.reservation?.reservationCode
        setSimFeedback({
          tone: 'info',
          text: code
            ? `ข้ามรายการซ้ำ (Deduplicated): พบการจองรหัส ${code} สำหรับรหัส OTA นี้อยู่แล้ว`
            : 'ข้ามรายการซ้ำ (Deduplicated): รายการนี้ถูกบันทึกไปแล้ว',
        })
      } else if (simEvent === 'BOOKING_CANCELLED') {
        const code = result.reservation?.reservationCode
        setSimFeedback({
          tone: 'ok',
          text: code
            ? `รับการยกเลิกจาก ${SOURCE_LABEL[simChannel]} สำเร็จ (รหัสการจอง ${code})`
            : `รับการยกเลิกจาก ${SOURCE_LABEL[simChannel]} สำเร็จ`,
        })
      } else {
        const code = result.reservation?.reservationCode
        setSimFeedback({
          tone: 'ok',
          text: code
            ? `รับการจองจาก ${SOURCE_LABEL[simChannel]} สำเร็จ — รหัสการจองใหม่: ${code}`
            : `รับการจองจาก ${SOURCE_LABEL[simChannel]} สำเร็จ`,
        })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.otaChannels })
      void queryClient.invalidateQueries({ queryKey: ['ota', 'logs'] })
      void queryClient.invalidateQueries({ queryKey: ['reservations'] })
    },
    onError: (err) => {
      if (isApiError(err, 'RESERVATION_CONFLICT')) {
        setSimFeedback({
          tone: 'error',
          text: 'ป้องกันการจองซ้อน (Overbooking 409): ไม่มีห้องว่างในประเภทห้องและช่วงวันที่เลือก ระบบปฏิเสธการจองและบันทึกลงประวัติซิงก์แล้ว',
        })
      } else {
        setSimFeedback({ tone: 'error', text: describeError(err) })
      }
      void queryClient.invalidateQueries({ queryKey: ['ota', 'logs'] })
    },
  })

  function handleWebhookSubmit(e: FormEvent) {
    e.preventDefault()
    setSimFeedback(null)
    webhookMutation.mutate()
  }

  return (
    <section aria-label="จำลองรับจองหรือยกเลิกจาก OTA" className="card p-5">
      <h2 className="text-base font-semibold text-ink">จำลองรับจอง/ยกเลิกจาก OTA</h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-soft">
        ทดสอบรับ Webhook จาก Agoda หรือ Booking.com พร้อมตรวจสอบการกันซ้ำ (Idempotency) และการกันจองซ้อน (Overbooking 409)
      </p>

      <form onSubmit={handleWebhookSubmit} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sim-channel" className="mb-1 block text-xs font-medium text-ink-soft">
              ช่องทาง OTA
            </label>
            <select
              id="sim-channel"
              value={simChannel}
              onChange={(e) => setSimChannel(e.target.value as OtaChannelCode)}
              className="field"
            >
              <option value="AGODA">Agoda</option>
              <option value="BOOKING_COM">Booking.com</option>
            </select>
          </div>
          <div>
            <label htmlFor="sim-event" className="mb-1 block text-xs font-medium text-ink-soft">
              ประเภทเหตุการณ์
            </label>
            <select
              id="sim-event"
              value={simEvent}
              onChange={(e) =>
                setSimEvent(e.target.value as 'BOOKING_CREATED' | 'BOOKING_CANCELLED')
              }
              className="field"
            >
              <option value="BOOKING_CREATED">จองเข้ามาใหม่</option>
              <option value="BOOKING_CANCELLED">ยกเลิกการจอง</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="sim-external-id" className="mb-1 block text-xs font-medium text-ink-soft">
            รหัสการจองจาก OTA (External Booking ID)
          </label>
          <input
            id="sim-external-id"
            type="text"
            required
            value={simExternalId}
            onChange={(e) => setSimExternalId(e.target.value)}
            className="field font-mono text-xs"
          />
        </div>

        {simEvent === 'BOOKING_CREATED' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sim-room-type" className="mb-1 block text-xs font-medium text-ink-soft">
                  ประเภทห้องพัก
                </label>
                <select
                  id="sim-room-type"
                  value={simRoomType}
                  onChange={(e) => setSimRoomType(e.target.value as RoomTypeCode)}
                  className="field"
                >
                  <option value="STANDARD">Standard</option>
                  <option value="DELUXE">Deluxe</option>
                  <option value="SUITE">Suite</option>
                </select>
              </div>
              <div>
                <label htmlFor="sim-guest-name" className="mb-1 block text-xs font-medium text-ink-soft">
                  ชื่อผู้เข้าพัก
                </label>
                <input
                  id="sim-guest-name"
                  type="text"
                  required
                  value={simGuestName}
                  onChange={(e) => setSimGuestName(e.target.value)}
                  className="field"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sim-checkin" className="mb-1 block text-xs font-medium text-ink-soft">
                  วันเช็คอิน
                </label>
                <input
                  id="sim-checkin"
                  type="date"
                  required
                  value={simCheckIn}
                  onChange={(e) => setSimCheckIn(e.target.value)}
                  className="field"
                />
              </div>
              <div>
                <label htmlFor="sim-checkout" className="mb-1 block text-xs font-medium text-ink-soft">
                  วันเช็คเอาท์
                </label>
                <input
                  id="sim-checkout"
                  type="date"
                  required
                  value={simCheckOut}
                  onChange={(e) => setSimCheckOut(e.target.value)}
                  className="field"
                />
              </div>
            </div>
          </>
        )}

        {simFeedback && (
          <p
            role={simFeedback.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-md px-3 py-2 text-xs font-medium ${
              simFeedback.tone === 'ok'
                ? 'border border-brand/20 bg-brand-soft text-brand-dark'
                : simFeedback.tone === 'info'
                  ? 'border border-info/20 bg-info-soft text-info'
                  : 'border border-danger/25 bg-danger-soft text-danger'
            }`}
          >
            {simFeedback.text}
          </p>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={webhookMutation.isPending}
            className="btn btn-primary"
          >
            <PlayIcon size={14} />
            {webhookMutation.isPending ? 'กำลังส่ง Webhook…' : 'ส่งทดสอบ Webhook'}
          </button>
        </div>
      </form>
    </section>
  )
}
