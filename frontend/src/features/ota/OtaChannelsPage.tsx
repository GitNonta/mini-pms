import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api } from '../../api/client'
import { queryKeys, useOtaChannels, useOtaSyncLogs, useRooms } from '../../api/queries'
import type {
  DataResponse,
  OtaChannel,
  OtaChannelCode,
  OtaRoomMapping,
  OtaSyncDirection,
  OtaSyncResult,
  OtaSyncStatus,
  OtaWebhookResult,
  RoomTypeCode,
} from '../../api/types'
import {
  CheckIcon,
  DownloadIcon,
  GlobeIcon,
  PlayIcon,
  RefreshIcon,
  WarningIcon,
} from '../../components/icons'
import PageHeader from '../../components/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { addDays, todayAtHotel } from '../../lib/date'
import { describeError, isApiError } from '../../lib/errors'
import { SOURCE_LABEL } from '../../lib/labels'

const CHANNEL_META: Record<
  OtaChannelCode,
  {
    displayName: string
    apiKeyEnv: string
    webhookSecretEnv: string
    propertyHint: string
  }
> = {
  AGODA: {
    displayName: 'Agoda',
    apiKeyEnv: 'AGODA_API_KEY',
    webhookSecretEnv: 'AGODA_WEBHOOK_SECRET',
    propertyHint: 'เช่น AGD-990012',
  },
  BOOKING_COM: {
    displayName: 'Booking.com',
    apiKeyEnv: 'BOOKING_COM_API_KEY',
    webhookSecretEnv: 'BOOKING_COM_WEBHOOK_SECRET',
    propertyHint: 'เช่น BDC-448210',
  },
}

const DEFAULT_ROOM_TYPES: ReadonlyArray<{ id: number; code: RoomTypeCode; name: string }> = [
  { id: 1, code: 'STANDARD', name: 'Standard' },
  { id: 2, code: 'DELUXE', name: 'Deluxe' },
  { id: 3, code: 'SUITE', name: 'Suite' },
]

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

const LAST_SYNC_LABEL: Record<string, string> = {
  NEVER: 'ยังไม่เคยซิงก์',
  SUCCESS: 'สำเร็จ',
  PARTIAL: 'สำเร็จบางส่วน',
  FAILED: 'ล้มเหลว',
}

function formatDateTimeAtHotel(iso: string | null): string {
  if (!iso) return 'ยังไม่เคยซิงก์'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function buildInitialMappings(roomMappings: OtaRoomMapping[]): Record<number, string> {
  const map: Record<number, string> = { 1: '', 2: '', 3: '' }
  for (const m of roomMappings) {
    map[m.roomTypeId] = m.externalRoomTypeId
  }
  return map
}

function defaultExternalBookingId(): string {
  const stamp = todayAtHotel().replaceAll('-', '')
  return `OTA-TEST-${stamp}-01`
}

interface ChannelCardProps {
  channel: OtaChannel
}

function OtaChannelCard({ channel }: ChannelCardProps) {
  const queryClient = useQueryClient()
  const meta = CHANNEL_META[channel.code]
  const displayName = channel.name || meta.displayName

  const [enabled, setEnabled] = useState(channel.enabled)
  const [propertyId, setPropertyId] = useState(channel.propertyId ?? '')
  const [mappings, setMappings] = useState<Record<number, string>>(() =>
    buildInitialMappings(channel.roomMappings),
  )
  const [saveMessage, setSaveMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [syncMessage, setSyncMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const saveMutation = useMutation({
    mutationFn: async () => {
      const roomMappings = DEFAULT_ROOM_TYPES.map((rt) => ({
        roomTypeId: rt.id,
        externalRoomTypeId: (mappings[rt.id] ?? '').trim(),
        externalRatePlanId: null as string | null,
      })).filter((m) => m.externalRoomTypeId.length > 0)

      const res = await api.patch<DataResponse<OtaChannel>>(`/ota/channels/${channel.code}`, {
        enabled,
        propertyId: propertyId.trim() || null,
        roomMappings,
      })
      return res.data
    },
    onSuccess: (updated) => {
      setEnabled(updated.enabled)
      setPropertyId(updated.propertyId ?? '')
      setMappings(buildInitialMappings(updated.roomMappings))
      setSaveMessage({ tone: 'ok', text: `บันทึกการตั้งค่า ${displayName} เรียบร้อยแล้ว` })
      void queryClient.invalidateQueries({ queryKey: queryKeys.otaChannels })
    },
    onError: (err) => {
      setSaveMessage({ tone: 'error', text: describeError(err) })
    },
  })

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<DataResponse<OtaSyncResult>>(`/ota/channels/${channel.code}/sync`)
      return res.data
    },
    onSuccess: (result) => {
      const modeText = result.mode === 'LIVE' ? 'โหมดเชื่อมต่อจริง · LIVE' : 'โหมดจำลอง · SIMULATED'
      setSyncMessage({
        tone: 'ok',
        text: `ซิงก์ห้องว่างสำเร็จ (${modeText}) — ${result.summary}`,
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.otaChannels })
      void queryClient.invalidateQueries({ queryKey: ['ota', 'logs'] })
    },
    onError: (err) => {
      setSyncMessage({ tone: 'error', text: describeError(err) })
    },
  })

  function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaveMessage(null)
    saveMutation.mutate()
  }

  return (
    <section
      aria-label={`ช่องทาง ${displayName}`}
      className="card flex flex-col justify-between p-5"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-ink">{displayName}</h2>
            <p className="mt-0.5 text-xs text-ink-mute">
              รหัสช่องทาง: <code className="font-mono text-ink-soft">{channel.code}</code>
            </p>
          </div>
          {channel.apiKeyConfigured ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ok">
              <CheckIcon size={13} />
              พร้อมเชื่อมจริง (มี API Key)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
              <WarningIcon size={13} />
              รอตั้งค่า API Key (โหมดเตรียมพร้อม)
            </span>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-line bg-sheet px-3 py-2.5 text-xs">
          <div>
            <dt className="text-ink-mute">การจองจากช่องทางนี้</dt>
            <dd className="mt-0.5 font-semibold text-ink">{channel.reservationCount} รายการ</dd>
          </div>
          <div>
            <dt className="text-ink-mute">ซิงก์ล่าสุด</dt>
            <dd className="mt-0.5 font-medium text-ink">{formatDateTimeAtHotel(channel.lastSyncAt)}</dd>
          </div>
          <div>
            <dt className="text-ink-mute">สถานะล่าสุด</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {channel.lastSyncStatus
                ? LAST_SYNC_LABEL[channel.lastSyncStatus] ?? channel.lastSyncStatus
                : 'ยังไม่เคยซิงก์'}
            </dd>
          </div>
        </dl>

        <div className="mt-3 rounded-lg bg-canvas/60 px-3 py-2 text-[11px] text-ink-soft">
          <span className="font-semibold text-ink">ตัวแปรสภาพแวดล้อม (Env):</span>{' '}
          <code className="font-mono">{meta.apiKeyEnv}</code>
          {' · '}
          <code className="font-mono">{meta.webhookSecretEnv}</code>
          <span className="ml-1.5 text-ink-mute">
            ({channel.webhookSecretConfigured ? 'ตั้งค่า Webhook Secret แล้ว' : 'ยังไม่ตั้งค่า Webhook Secret'})
          </span>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="size-4 rounded border-line-strong accent-brand"
            />
            เปิดใช้งานช่องทาง {displayName}
          </label>

          <div>
            <label htmlFor={`property-${channel.code}`} className="mb-1 block text-xs font-medium text-ink-soft">
              Property ID ({displayName})
            </label>
            <input
              id={`property-${channel.code}`}
              type="text"
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              placeholder={meta.propertyHint}
              className="field"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-soft">
              จับคู่ประเภทห้องพัก (Room Type Mapping → External Room Type ID)
            </p>
            <div className="space-y-2">
              {DEFAULT_ROOM_TYPES.map((rt) => (
                <div key={rt.id} className="grid grid-cols-[100px_1fr] items-center gap-2">
                  <label
                    htmlFor={`map-${channel.code}-${rt.code}`}
                    className="text-xs font-medium text-ink"
                  >
                    {rt.name}
                  </label>
                  <input
                    id={`map-${channel.code}-${rt.code}`}
                    type="text"
                    value={mappings[rt.id] ?? ''}
                    onChange={(e) =>
                      setMappings((prev) => ({
                        ...prev,
                        [rt.id]: e.target.value,
                      }))
                    }
                    placeholder={`รหัสห้อง ${rt.name} บน ${displayName}`}
                    className="field py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {saveMessage && (
            <p
              role={saveMessage.tone === 'error' ? 'alert' : 'status'}
              className={`rounded-md px-3 py-2 text-xs font-medium ${
                saveMessage.tone === 'ok'
                  ? 'border border-brand/20 bg-brand-soft text-brand-dark'
                  : 'border border-danger/25 bg-danger-soft text-danger'
              }`}
            >
              {saveMessage.text}
            </p>
          )}

          {syncMessage && (
            <p
              role={syncMessage.tone === 'error' ? 'alert' : 'status'}
              className={`rounded-md px-3 py-2 text-xs font-medium ${
                syncMessage.tone === 'ok'
                  ? 'border border-info/20 bg-info-soft text-info'
                  : 'border border-danger/25 bg-danger-soft text-danger'
              }`}
            >
              {syncMessage.text}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="btn btn-primary"
            >
              {saveMutation.isPending ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSyncMessage(null)
                syncMutation.mutate()
              }}
              disabled={syncMutation.isPending}
              className="btn btn-quiet"
            >
              <RefreshIcon size={14} className={syncMutation.isPending ? 'animate-spin' : ''} />
              {syncMutation.isPending ? 'กำลังซิงก์…' : 'ซิงก์ห้องว่างตอนนี้'}
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

export default function OtaChannelsPage() {
  const queryClient = useQueryClient()
  const channelsQuery = useOtaChannels()
  const roomsQuery = useRooms()
  const [logChannelFilter, setLogChannelFilter] = useState<OtaChannelCode | undefined>(undefined)
  const logsQuery = useOtaSyncLogs(logChannelFilter)

  // iCal Export state
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null)
  const [copyStatus, setCopyStatus] = useState<string | null>(null)
  const effectiveRoomId = selectedRoomId ?? roomsQuery.data?.[0]?.id ?? null
  const icalPath = effectiveRoomId ? `/api/ota/ical/${effectiveRoomId}.ics` : ''
  const icalUrl = effectiveRoomId ? `${window.location.origin}${icalPath}` : ''

  // Webhook Simulator state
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

  function handleWebhookSubmit(e: FormEvent) {
    e.preventDefault()
    setSimFeedback(null)
    webhookMutation.mutate()
  }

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
        {/* iCal Export Card */}
        <section
          aria-label="ส่งออกปฏิทิน iCal"
          className="card p-5"
        >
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
                disabled={roomsQuery.isLoading || !roomsQuery.data?.length}
                className="field"
              >
                {roomsQuery.isLoading && <option value="">กำลังโหลดรายชื่อห้อง…</option>}
                {!roomsQuery.isLoading && !(roomsQuery.data?.length) && (
                  <option value="">ไม่พบรายการห้องพัก</option>
                )}
                {(roomsQuery.data ?? []).map((room) => (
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

        {/* OTA Webhook Simulator Card */}
        <section
          aria-label="จำลองรับจองหรือยกเลิกจาก OTA"
          className="card p-5"
        >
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
      </div>

      {/* Sync Logs Table Card */}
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
              onClick={() => setLogChannelFilter(undefined)}
              className={`chip ${logChannelFilter === undefined ? 'chip-on' : ''}`}
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setLogChannelFilter('AGODA')}
              className={`chip ${logChannelFilter === 'AGODA' ? 'chip-on' : ''}`}
            >
              Agoda
            </button>
            <button
              type="button"
              onClick={() => setLogChannelFilter('BOOKING_COM')}
              className={`chip ${logChannelFilter === 'BOOKING_COM' ? 'chip-on' : ''}`}
            >
              Booking.com
            </button>
          </div>
        </div>

        {logsQuery.isLoading ? (
          <LoadingState label="กำลังโหลดประวัติการซิงก์ OTA" />
        ) : logsQuery.isError ? (
          <ErrorState error={logsQuery.error} onRetry={() => void logsQuery.refetch()} />
        ) : (logsQuery.data ?? []).length === 0 ? (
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
                {(logsQuery.data ?? []).map((log) => (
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
    </div>
  )
}
