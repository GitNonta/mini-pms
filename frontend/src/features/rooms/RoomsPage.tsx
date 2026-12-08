import { useMemo, useState } from 'react'
import { useRoomTypes, useRooms } from '../../api/queries'
import type { Room, RoomType } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import { BedIcon, PencilIcon, UsersIcon } from '../../components/icons'
import { EmptyState, ErrorState, LoadingState } from '../../components/states'
import { formatTHB } from '../../lib/money'
import { OPERATIONAL_LABEL } from '../../lib/labels'
import EditRoomDialog from './EditRoomDialog'
import EditRoomTypeDialog from './EditRoomTypeDialog'

type DialogState = { room: Room; roomType: null } | { room: null; roomType: RoomType } | null

function RoomRow({ room, onEdit }: { room: Room; onEdit: (room: Room) => void }) {
  return (
    <tr className={room.isActive ? '' : 'opacity-55'}>
      <td className="border-b border-line/70 px-3 py-2 align-middle">
        <span className="text-[13px] font-semibold text-ink">{room.roomNumber}</span>
        {!room.isActive && <span className="ml-2 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-mute">ปิดใช้งาน</span>}
      </td>
      <td className="border-b border-line/70 px-3 py-2 align-middle text-[12.5px] text-ink-soft">{room.roomType.name}</td>
      <td className="border-b border-line/70 px-3 py-2 align-middle text-[12.5px] tabular-nums text-ink-mute">{formatTHB(room.basePrice)}/คืน</td>
      <td className="border-b border-line/70 px-3 py-2 align-middle">
        <span className="inline-flex items-center gap-1 text-[12.5px] text-ink-soft">
          <UsersIcon size={13} className="text-ink-mute" />
          {room.maxGuests} คน/ห้อง
        </span>
      </td>
      <td className="border-b border-line/70 px-3 py-2 align-middle text-[12.5px]">
        {room.operationalStatus === 'OUT_OF_SERVICE' ? (
          <span className="font-medium text-danger">{OPERATIONAL_LABEL.OUT_OF_SERVICE}</span>
        ) : (
          <span className="text-ink-soft">{OPERATIONAL_LABEL.ACTIVE}</span>
        )}
      </td>
      <td className="border-b border-line/70 px-3 py-2 text-right align-middle">
        <button type="button" onClick={() => onEdit(room)} className="btn btn-quiet h-8 px-2.5 text-xs" aria-label={`แก้ไขห้อง ${room.roomNumber}`}>
          <PencilIcon size={13} />
          แก้ไข
        </button>
      </td>
    </tr>
  )
}

export default function RoomsPage() {
  const rooms = useRooms()
  const roomTypes = useRoomTypes()
  const [editing, setEditing] = useState<DialogState>(null)
  const [notice, setNotice] = useState('')

  const error = rooms.error ?? roomTypes.error
  const loading = !rooms.data || !roomTypes.data

  const grouped = useMemo(() => {
    const list = rooms.data ?? []
    const byType = new Map<string, Room[]>()
    for (const room of list) {
      const group = byType.get(room.roomType.code) ?? []
      group.push(room)
      byType.set(room.roomType.code, group)
    }
    return [...byType.entries()]
  }, [rooms.data])

  if (error) {
    return (
      <section aria-labelledby="rooms-title">
        <PageHeader id="rooms-title" title="จัดการห้องพัก" icon={<BedIcon size={20} />} />
        <div className="card">
          <ErrorState error={error} onRetry={() => { void rooms.refetch(); void roomTypes.refetch() }} />
        </div>
      </section>
    )
  }

  if (loading) {
    return (
      <section aria-labelledby="rooms-title">
        <PageHeader id="rooms-title" title="จัดการห้องพัก" icon={<BedIcon size={20} />} />
        <div className="card">
          <LoadingState label="กำลังโหลดรายการห้อง" />
        </div>
      </section>
    )
  }

  const roomList = rooms.data ?? []
  const typeList = roomTypes.data ?? []

  return (
    <section aria-labelledby="rooms-title">
      <PageHeader
        id="rooms-title"
        title="จัดการห้องพัก"
        subtitle="แก้ไขชื่อห้อง ประเภทห้อง จำนวนแขกที่รองรับ ราคา และสถานะการใช้งาน"
        icon={<BedIcon size={20} />}
      />

      <p aria-live="polite" className={notice ? 'mb-3 min-h-5 text-sm font-medium text-ok' : 'sr-only'}>
        {notice}
      </p>

      {roomList.length === 0 ? (
        <div className="card">
          <EmptyState title="ยังไม่มีข้อมูลห้อง">ตรวจสอบว่า seed ห้องพักในฐานข้อมูลแล้ว</EmptyState>
        </div>
      ) : (
        <>
          {/* ประเภทห้อง: แก้ชื่อ ราคาต่อคืน และจำนวนแขกเริ่มต้นของทั้งประเภท */}
          <div className="mb-4">
            <h2 className="section-label mb-2">ประเภทห้อง ({typeList.length} ประเภท)</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {typeList.map((type) => (
                <div key={type.id} className="card flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold">{type.name}</p>
                    <p className="mt-0.5 text-[12px] text-ink-soft tabular-nums">
                      {formatTHB(type.basePrice)}/คืน · รองรับ {type.maxGuests} คน/ห้อง · รหัส {type.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing({ room: null, roomType: type })}
                    className="btn btn-quiet h-8 shrink-0 px-2.5 text-xs"
                    aria-label={`แก้ไขประเภทห้อง ${type.name}`}
                  >
                    <PencilIcon size={13} />
                    แก้ไข
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* รายการห้องแยกตามประเภท */}
          {grouped.map(([code, list]) => (
            <div key={code} className="card mb-4 overflow-hidden p-0">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">รายการห้องประเภท {list[0]?.roomType.name ?? code}</caption>
                <thead>
                  <tr className="bg-canvas text-left">
                    <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-mute">ห้อง</th>
                    <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-mute">ประเภท</th>
                    <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-mute">ราคา/คืน</th>
                    <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-mute">รองรับ</th>
                    <th scope="col" className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-mute">สถานะ</th>
                    <th scope="col" className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-ink-mute">
                      <span className="sr-only">จัดการ</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((room) => (
                    <RoomRow key={room.id} room={room} onEdit={(r) => setEditing({ room: r, roomType: null })} />
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
            การเปลี่ยนราคาหรือประเภทห้องมีผลกับการจองใหม่ การจองที่บันทึกไว้ยังใช้ราคาเดิมจนกว่าจะมีการแก้ไขการจองนั้น
            ห้องที่ปิดซ่อมหรือปิดใช้งานจะไม่ถูกจองใหม่ แต่การจองเดิมยังอยู่ครบ
          </p>
        </>
      )}

      {editing && editing.room && roomTypes.data && (
        <EditRoomDialog
          key={`room-${editing.room.id}`}
          room={editing.room}
          roomTypes={roomTypes.data}
          onClose={() => setEditing(null)}
          onSaved={setNotice}
        />
      )}
      {editing && editing.roomType && (
        <EditRoomTypeDialog
          key={`type-${editing.roomType.id}`}
          roomType={editing.roomType}
          onClose={() => setEditing(null)}
          onSaved={setNotice}
        />
      )}
    </section>
  )
}
