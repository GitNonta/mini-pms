import { NavLink, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { formatDate, todayAtHotel } from '../lib/date'
import { CreateBookingProvider, useCreateBooking } from './CreateBooking'
import { BedIcon, BuildingIcon, CalendarIcon, PlusIcon, RoomsIcon, SparkleIcon, UploadIcon } from './icons'

const LINKS = [
  { to: '/', label: 'ตารางห้อง', end: true, Icon: RoomsIcon },
  { to: '/today', label: 'วันนี้ (Front Desk)', end: false, Icon: CalendarIcon },
  { to: '/housekeeping', label: 'แม่บ้าน', end: false, Icon: SparkleIcon },
  { to: '/import', label: 'นำเข้า CSV', end: false, Icon: UploadIcon },
]

function Shell({ toast }: { toast: string }) {
  const openCreate = useCreateBooking()

  return (
    <div className="min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        ข้ามไปยังเนื้อหา
      </a>

      <aside className="sticky top-0 z-30 border-b border-line bg-surface lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 lg:px-3">
          <span className="grid size-7 place-items-center rounded-lg bg-brand text-white">
            <BedIcon size={16} />
          </span>
          <span className="text-sm font-semibold tracking-tight">Mini PMS</span>
          <span className="rounded-full border border-line px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-ink-mute">
            MVP
          </span>
          <button
            type="button"
            onClick={openCreate}
            className="btn btn-primary ml-auto px-2.5 py-1 text-xs lg:order-last lg:my-2 lg:w-full lg:justify-start lg:px-3 lg:py-2 lg:text-sm"
          >
            <PlusIcon size={15} />
            สร้างการจอง
          </button>
        </div>

        <div className="hidden px-3 lg:block">
          <div className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2">
            <BuildingIcon size={16} className="shrink-0 text-ink-mute" />
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium">เวลาของโรงแรม</span>
              <span className="block text-[11px] text-ink-mute">Asia/Bangkok · {formatDate(todayAtHotel())}</span>
            </span>
          </div>
        </div>

        <nav aria-label="เมนูหลัก" className="lg:mt-3">
          <ul className="flex flex-wrap gap-1 px-3 pb-2 lg:flex-col lg:flex-nowrap lg:px-2 lg:pb-3">
            {LINKS.map(({ to, label, end, Icon }) => (
              <li key={to} className="shrink-0 lg:w-full">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                      isActive ? 'bg-canvas text-ink ring-1 ring-line' : 'text-ink-soft hover:bg-canvas hover:text-ink'
                    }`
                  }
                >
                  <Icon size={17} className="shrink-0" />
                  <span className="whitespace-nowrap">{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="hidden px-3 pb-4 lg:mt-auto lg:block">
          <div className="rounded-card bg-canvas p-3">
            <p className="text-xs font-semibold">โหมด MVP</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
              ยังไม่มีระบบเข้าสู่ระบบ — ใช้งานภายในเครือข่ายที่เชื่อถือได้เท่านั้น
            </p>
          </div>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 hidden h-14 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur lg:flex lg:px-8">
          <p className="text-sm text-ink-soft">Mini PMS · โรงแรม</p>
          <div className="ml-auto flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-soft">
              <CalendarIcon size={14} />
              {formatDate(todayAtHotel())}
            </span>
            <span
              title="Front Office"
              className="grid size-8 place-items-center rounded-full bg-amber-200 text-[11px] font-semibold text-amber-900"
            >
              FO
            </span>
          </div>
        </header>

        <main id="main" className="px-4 py-6 lg:px-8 lg:py-7">
          <div aria-live="polite">
            {toast && (
              <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
                {toast}
              </p>
            )}
          </div>
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default function AppLayout() {
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <CreateBookingProvider onSaved={setToast}>
      <Shell toast={toast} />
    </CreateBookingProvider>
  )
}
