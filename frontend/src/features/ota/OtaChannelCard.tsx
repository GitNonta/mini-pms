/**
 * การ์ดตั้งค่าช่องทาง OTA รายช่องทาง (Agoda / Booking.com)
 * รับผิดชอบการเปิด-ปิดช่องทาง กรอก Property ID จับคู่ประเภทห้องพัก และสั่งซิงก์ห้องว่างออก
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api } from '../../api/client'
import { queryKeys } from '../../api/queries'
import type {
  DataResponse,
  OtaChannel,
  OtaChannelCode,
  OtaRoomMapping,
  OtaSyncResult,
  RoomTypeCode,
} from '../../api/types'
import { CheckIcon, RefreshIcon, WarningIcon } from '../../components/icons'
import { describeError } from '../../lib/errors'
import { formatDateTimeAtHotel } from './otaFormat'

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

const LAST_SYNC_LABEL: Record<string, string> = {
  NEVER: 'ยังไม่เคยซิงก์',
  SUCCESS: 'สำเร็จ',
  PARTIAL: 'สำเร็จบางส่วน',
  FAILED: 'ล้มเหลว',
}

function buildInitialMappings(roomMappings: OtaRoomMapping[]): Record<number, string> {
  const map: Record<number, string> = { 1: '', 2: '', 3: '' }
  for (const m of roomMappings) {
    map[m.roomTypeId] = m.externalRoomTypeId
  }
  return map
}

interface OtaChannelCardProps {
  channel: OtaChannel
}

export default function OtaChannelCard({ channel }: OtaChannelCardProps) {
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
