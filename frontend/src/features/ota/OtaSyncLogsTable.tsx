/**
 * ตารางแสดงประวัติการซิงก์ OTA ล่าสุด 50 รายการ พร้อมปุ่มกรองตามช่องทาง (ทั้งหมด / Agoda / Booking.com)
 * แสดงสถานะ ทิศทางการซิงก์ รหัสอ้างอิง OTA และสรุปผลการทำงาน
 */
import type {
  OtaChannelCode,
  OtaSyncDirection,
  OtaSyncLog,
  OtaSyncStatus,
} from '../../api/types'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { SOURCE_LABEL } from '../../lib/labels'
import { formatDateTimeAtHotel } from './otaFormat'

const DIRECTION_LABEL: Record<OtaSyncDirection, string> = {
  INBOUND_BOOKING: 'รับจองเข้า',
  INBOUND_CANCEL: 'ยกเลิกจาก OTA',
  OUTBOUND_AVAILABILITY: 'ส่งห้องว่างออก',
}

const SYNC_STATUS_LABEL: Record<OtaSyncStatus, string> = {
  SUCCESS: 'สำเร็จ',
  CONFLICT: 'ชนกัน (Overbooking)',
  SKIPPED: 'ข้ามซ้ำ',
  FAILED: 'ล้มเหลว',
}

const SYNC_STATUS_BADGE: Record<OtaSyncStatus, string> = {
  SUCCESS: 'bg-ok-soft text-ok',
  CONFLICT: 'bg-danger-soft text-danger',
  SKIPPED: 'bg-info-soft text-info',
  FAILED: 'bg-danger-soft text-danger',
}

interface OtaSyncLogsTableProps {
  logs: OtaSyncLog[] | undefined
  isLoading: boolean
  isError: boolean
  error: unknown
  onRetry: () => void
  channelFilter: OtaChannelCode | undefined
  onChannelFilterChange: (channel: OtaChannelCode | undefined) => void
}

export default function OtaSyncLogsTable({
  logs,
  isLoading,
  isError,
  error,
  onRetry,
  channelFilter,
  onChannelFilterChange,
}: OtaSyncLogsTableProps) {
  return (
    <section aria-label="ประวัติการซิงก์ OTA" className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-ink">ประวัติการซิงก์ OTA</h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            บันทึกการรับจอง ยกเลิก และส่งห้องว่างล่าสุด 50 รายการ (ไม่เก็บข้อมูลลับหรือ API Key)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="กรองตามช่องทาง">
          <button
            type="button"
            onClick={() => onChannelFilterChange(undefined)}
            className={`chip ${channelFilter === undefined ? 'chip-on' : ''}`}
          >
            ทั้งหมด
          </button>
          <button
            type="button"
            onClick={() => onChannelFilterChange('AGODA')}
            className={`chip ${channelFilter === 'AGODA' ? 'chip-on' : ''}`}
          >
            Agoda
          </button>
          <button
            type="button"
            onClick={() => onChannelFilterChange('BOOKING_COM')}
            className={`chip ${channelFilter === 'BOOKING_COM' ? 'chip-on' : ''}`}
          >
            Booking.com
          </button>
        </div>
      </div>

      {isLoading ? (
        <LoadingState label="กำลังโหลดประวัติการซิงก์ OTA" />
      ) : isError ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : (logs ?? []).length === 0 ? (
        <EmptyState title="ยังไม่มีประวัติการซิงก์ OTA">
          กด “ซิงก์ห้องว่างตอนนี้” หรือลองส่งทดสอบ Webhook ด้านบนเพื่อดูบันทึกการทำงาน
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="table-quiet">
            <thead>
              <tr>
                <th scope="col">เวลา</th>
                <th scope="col">ช่องทาง</th>
                <th scope="col">ทิศทาง</th>
                <th scope="col">สถานะ</th>
                <th scope="col">รหัสอ้างอิง OTA</th>
                <th scope="col">รายละเอียด</th>
              </tr>
            </thead>
            <tbody>
              {(logs ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap text-xs text-ink-soft">
                    {formatDateTimeAtHotel(log.createdAt)}
                  </td>
                  <td className="whitespace-nowrap font-medium text-ink">
                    {SOURCE_LABEL[log.channelCode] ?? log.channelName ?? log.channelCode}
                  </td>
                  <td className="whitespace-nowrap text-xs text-ink-soft">
                    {DIRECTION_LABEL[log.direction] ?? log.direction}
                  </td>
                  <td className="whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        SYNC_STATUS_BADGE[log.status] ?? 'bg-canvas text-ink-soft'
                      }`}
                    >
                      {SYNC_STATUS_LABEL[log.status] ?? log.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap font-mono text-xs text-ink-soft">
                    {log.externalBookingId ?? '-'}
                  </td>
                  <td className="text-xs text-ink-soft">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
