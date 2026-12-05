/**
 * การ์ดส่งออกปฏิทิน iCal (.ics) สำหรับนำไปวางใน Extranet ของ Agoda / Booking.com
 * รับผิดชอบการเลือกห้องพัก แสดง URL ปฏิทิน คัดลอกลิงก์ และดาวน์โหลดไฟล์ .ics
 */
import { useState } from 'react'
import type { Room } from '../../api/types'
import { DownloadIcon } from '../../components/icons'

interface OtaIcalExportCardProps {
  rooms: Room[] | undefined
  isLoading: boolean
}

export default function OtaIcalExportCard({ rooms, isLoading }: OtaIcalExportCardProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null)
  const [copyStatus, setCopyStatus] = useState<string | null>(null)

  const effectiveRoomId = selectedRoomId ?? rooms?.[0]?.id ?? null
  const icalPath = effectiveRoomId ? `/api/ota/ical/${effectiveRoomId}.ics` : ''
  const icalUrl = effectiveRoomId ? `${window.location.origin}${icalPath}` : ''

  async function handleCopyIcalUrl() {
    if (!icalUrl) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(icalUrl)
        setCopyStatus('คัดลอกลิงก์ปฏิทิน iCal เรียบร้อยแล้ว')
      } else {
        setCopyStatus('เบราว์เซอร์ไม่รองรับการคัดลอกอัตโนมัติ กรุณาคัดลอก URL จากช่องด้านบนด้วยตนเอง')
      }
    } catch {
      setCopyStatus('คัดลอกอัตโนมัติไม่สำเร็จ กรุณาคัดลอก URL จากช่องด้านบนด้วยตนเอง')
    }
  }

  return (
    <section aria-label="ส่งออกปฏิทิน iCal" className="card p-5">
      <h2 className="text-base font-semibold text-ink">
        ส่งออกปฏิทิน iCal (.ics) ไปยัง Agoda / Booking.com Extranet
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-ink-soft">
        คัดลอกลิงก์ปฏิทินมาตรฐาน RFC 5545 ของแต่ละห้องไปวางในหน้า Extranet ของ OTA เพื่อบล็อกวันที่ถูกจองแล้วอัตโนมัติ
      </p>

      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="ical-room-select" className="mb-1 block text-xs font-medium text-ink-soft">
            เลือกห้องพัก
          </label>
          <select
            id="ical-room-select"
            value={effectiveRoomId ?? ''}
            onChange={(e) => {
              setSelectedRoomId(Number(e.target.value))
              setCopyStatus(null)
            }}
            disabled={isLoading || !rooms?.length}
            className="field"
          >
            {isLoading && <option value="">กำลังโหลดรายชื่อห้อง…</option>}
            {!isLoading && !rooms?.length && (
              <option value="">ไม่พบรายการห้องพัก</option>
            )}
            {(rooms ?? []).map((room) => (
              <option key={room.id} value={room.id}>
                ห้อง {room.roomNumber} ({room.roomType.name})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ical-feed-url" className="mb-1 block text-xs font-medium text-ink-soft">
            ลิงก์ปฏิทิน iCal (.ics)
          </label>
          <input
            id="ical-feed-url"
            type="text"
            readOnly
            value={icalUrl}
            placeholder="เลือกห้องพักเพื่อแสดงลิงก์ .ics"
            className="field bg-sheet font-mono text-xs"
          />
        </div>

        {copyStatus && (
          <p role="status" className="text-xs font-medium text-brand-dark">
            {copyStatus}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopyIcalUrl()}
            disabled={!icalUrl}
            className="btn btn-quiet"
          >
            คัดลอกลิงก์
          </button>
          {icalPath ? (
            <a
              href={icalPath}
              download={`room-${effectiveRoomId}.ics`}
              className="btn btn-primary"
            >
              <DownloadIcon size={14} />
              ดาวน์โหลด .ics
            </a>
          ) : (
            <button type="button" disabled className="btn btn-primary">
              <DownloadIcon size={14} />
              ดาวน์โหลด .ics
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
