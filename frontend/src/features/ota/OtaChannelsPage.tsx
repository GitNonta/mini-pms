/**
 * หน้าจัดการช่องทาง OTA (Agoda / Booking.com)
 * ประสานงานการดึงข้อมูลช่องทาง รายชื่อห้อง และประวัติการซิงก์ แล้วประกอบการ์ดย่อยแต่ละส่วนเข้าด้วยกัน
 */
import { useState } from 'react'
import { useOtaChannels, useOtaSyncLogs, useRooms } from '../../api/queries'
import type { OtaChannelCode } from '../../api/types'
import { GlobeIcon, RefreshIcon } from '../../components/icons'
import PageHeader from '../../components/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import OtaChannelCard from './OtaChannelCard'
import OtaIcalExportCard from './OtaIcalExportCard'
import OtaSyncLogsTable from './OtaSyncLogsTable'
import OtaWebhookSimulator from './OtaWebhookSimulator'

export default function OtaChannelsPage() {
  const channelsQuery = useOtaChannels()
  const roomsQuery = useRooms()
  const [logChannelFilter, setLogChannelFilter] = useState<OtaChannelCode | undefined>(undefined)
  const logsQuery = useOtaSyncLogs(logChannelFilter)

  function handleRefreshAll() {
    void channelsQuery.refetch()
    void logsQuery.refetch()
  }

  const liveCount = (channelsQuery.data ?? []).filter((c) => c.apiKeyConfigured).length
  const totalChannels = (channelsQuery.data ?? []).length

  return (
    <div className="space-y-6">
      <PageHeader
        id="ota-title"
        title="ช่องทาง OTA (Agoda / Booking.com)"
        icon={<GlobeIcon size={20} />}
        subtitle={
          totalChannels > 0
            ? `พร้อมเชื่อมต่อจริง ${liveCount}/${totalChannels} ช่องทาง · ตั้งค่าการจับคู่ห้อง ส่งออก iCal (.ics) และทดสอบรับจองจาก OTA`
            : 'ตั้งค่าการจับคู่ห้อง ส่งออกปฏิทิน iCal (.ics) และทดสอบรับจองจาก Agoda / Booking.com'
        }
        actions={
          <button type="button" onClick={handleRefreshAll} className="btn btn-quiet">
            <RefreshIcon size={14} />
            รีเฟรชข้อมูล
          </button>
        }
      />

      {/* Readiness Guide Banner */}
      <div
        role="note"
        className="rounded-card border border-brand/25 bg-brand-soft/60 px-4 py-3.5 text-sm text-ink"
      >
        <p className="font-semibold text-brand-dark">
          แนวทางเปิดใช้งานเชื่อมต่อจริง (Live Mode Readiness)
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-soft">
          เมื่อโรงแรมได้รับ Partner API Key จาก Agoda หรือ Booking.com แล้ว เพียงเพิ่ม{' '}
          <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">
            AGODA_API_KEY
          </code>{' '}
          /{' '}
          <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">
            BOOKING_COM_API_KEY
          </code>{' '}
          (และ Webhook Secret) ลงใน{' '}
          <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">
            backend/.env
          </code>{' '}
          ระบบจะสลับ Adapter เป็นโหมดเชื่อมต่อจริงโดยอัตโนมัติโดยไม่ต้องแก้โค้ด ระหว่างนี้โรงแรมสามารถตั้งค่าจับคู่ประเภทห้องพัก
          ส่งออกลิงก์ปฏิทิน iCal (.ics) และทดสอบรับจองผ่าน Webhook Simulator ได้ทันที
        </p>
      </div>

      {/* 2 Channel Cards */}
      {channelsQuery.isLoading ? (
        <div className="card">
          <LoadingState label="กำลังโหลดข้อมูลช่องทาง OTA" />
        </div>
      ) : channelsQuery.isError ? (
        <div className="card">
          <ErrorState error={channelsQuery.error} onRetry={() => void channelsQuery.refetch()} />
        </div>
      ) : (channelsQuery.data ?? []).length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลช่องทาง OTA">
            ตรวจสอบว่าฐานข้อมูลได้รับการ seed ช่องทาง AGODA และ BOOKING_COM แล้ว
          </EmptyState>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(channelsQuery.data ?? []).map((channel) => (
            <OtaChannelCard key={channel.code} channel={channel} />
          ))}
        </div>
      )}

      {/* iCal Export & Webhook Simulator */}
      <div className="grid gap-4 lg:grid-cols-2">
        <OtaIcalExportCard rooms={roomsQuery.data} isLoading={roomsQuery.isLoading} />
        <OtaWebhookSimulator />
      </div>

      {/* Sync Logs Table Card */}
      <OtaSyncLogsTable
        logs={logsQuery.data}
        isLoading={logsQuery.isLoading}
        isError={logsQuery.isError}
        error={logsQuery.error}
        onRetry={() => void logsQuery.refetch()}
        channelFilter={logChannelFilter}
        onChannelFilterChange={setLogChannelFilter}
      />
    </div>
  )
}
