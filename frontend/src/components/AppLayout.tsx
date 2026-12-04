import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { formatDate, todayAtHotel } from '../lib/date'
import { CreateBookingProvider, useCreateBooking } from './CreateBooking'
import {
  BedIcon,
  BuildingIcon,
  CalendarIcon,
  ChevronDownIcon,
  DashboardIcon,
  HomeIcon,
  PanelIcon,
  PlusIcon,
  ReportIcon,
  RoomsIcon,
  SparkleIcon,
  UploadIcon,
  WalletIcon,
} from './icons'

const LINKS = [
  { to: '/dashboard', label: 'แดชบอร์ดรวม', short: 'แดชบอร์ด', end: false, Icon: DashboardIcon },
  { to: '/', label: 'ตารางห้อง', short: 'ตารางห้อง', end: true, Icon: RoomsIcon },
  { to: '/today', label: 'วันนี้ (Front Desk)', short: 'วันนี้', end: false, Icon: CalendarIcon },
  { to: '/housekeeping', label: 'แม่บ้าน', short: 'แม่บ้าน', end: false, Icon: SparkleIcon },
  { to: '/import', label: 'นำเข้า CSV', short: 'CSV', end: false, Icon: UploadIcon },
  { to: '/accounting', label: 'บัญชี (Accounting)', short: 'บัญชี', end: false, Icon: WalletIcon },
  { to: '/reports', label: 'รายงานรายเดือน', short: 'รายงาน', end: false, Icon: ReportIcon },
]

/** Breadcrumb tail for the top bar; the sidebar link keeps the full label. */
const PAGE_NAME: Record<string, string> = {
  '/dashboard': 'แดชบอร์ดรวม',
  '/': 'ตารางห้อง',
  '/today': 'วันนี้',
  '/housekeeping': 'งานแม่บ้าน',
  '/import': 'นำเข้า CSV',
  '/accounting': 'บัญชี (Accounting)',
  '/reports': 'รายงานรายเดือน',
}

/** The matrix is the width-hungry page, so it opens with the rail; every other page with the full sidebar. */
const defaultCollapsed = (pathname: string) => pathname === '/'

function Sidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      id="app-sidebar"
      className={`border-b border-line bg-sheet transition-[width] duration-200 lg:flex lg:h-full lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r ${
        collapsed ? 'lg:w-[76px]' : 'lg:w-63'
      }`}
    >
      <div className={`flex flex-wrap items-center gap-2.5 px-4 py-3.5 lg:px-5 lg:py-5 ${collapsed ? 'lg:justify-center lg:px-3' : ''}`}>
        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand text-white shadow-card">
          <BedIcon size={17} />
        </span>
        {!collapsed && (
          <>
            <span className="text-[15px] font-semibold tracking-tight">Mini PMS</span>
            <span className="rounded-full border border-line bg-surface px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-ink-mute">
              MVP
            </span>
          </>
        )}
      </div>

      {!collapsed && (
        <div className="hidden px-3 pb-1 lg:block">
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-left shadow-card"
            aria-label={`เวลาของโรงแรม ${formatDate(todayAtHotel())}`}
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-dark">
              <BuildingIcon size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold">โรงแรม · 30 ห้อง</span>
              <span className="block truncate text-[11px] text-ink-mute">Asia/Bangkok · {formatDate(todayAtHotel())}</span>
            </span>
            <ChevronDownIcon size={14} className="shrink-0 text-ink-mute" />
          </button>
        </div>
      )}

      <nav aria-label="เมนูหลัก" className="lg:mt-3 lg:flex-1">
        {!collapsed && <p className="section-label hidden px-5 pb-2 lg:block">ปฏิบัติการประจำวัน</p>}
        <ul
          className={`flex flex-wrap gap-1 px-3 pb-3 lg:flex-col lg:flex-nowrap lg:gap-0.5 lg:px-3 lg:pb-0 ${
            collapsed ? 'lg:items-center lg:px-2' : ''
          }`}
        >
          {LINKS.map(({ to, label, short, end, Icon }) => (
            <li key={to} className="shrink-0 lg:w-full">
              <NavLink
                to={to}
                end={end}
                aria-label={label}
                title={label}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                    collapsed ? 'lg:justify-center lg:px-0' : ''
                  } ${
                    isActive
                      ? 'bg-surface text-ink shadow-card ring-1 ring-line'
                      : 'text-ink-soft hover:bg-surface/70 hover:text-ink'
                  }`
                }
              >
                <Icon size={16} className="shrink-0" />
                <span className="whitespace-nowrap sm:hidden">{short}</span>
                <span className={`hidden whitespace-nowrap sm:inline ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {collapsed ? (
        <div className="hidden pb-4 lg:block">
          <div className="flex justify-center" title="Front Office">
            <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-dark">
              FO
            </span>
          </div>
        </div>
      ) : (
        <div className="hidden px-3 pb-3 lg:mt-auto lg:block">
          <div className="rounded-lg bg-canvas/80 p-3">
            <p className="text-[11px] font-semibold text-ink">โหมด MVP</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-mute">
              ยังไม่มีระบบเข้าสู่ระบบ — ใช้ภายในเครือข่ายที่เชื่อถือได้
            </p>
          </div>
          <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2">
            <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-dark">
              FO
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold">Front Office</span>
              <span className="block truncate text-[11px] text-ink-mute">พนักงานต้อนรับ</span>
            </span>
          </div>
        </div>
      )}
    </aside>
  )
}

function Shell({ toast }: { toast: string }) {
  const openCreate = useCreateBooking()
  const { pathname } = useLocation()
  const page = PAGE_NAME[pathname] ?? 'ไม่พบหน้านี้'
  const [collapsed, setCollapsed] = useState(() => defaultCollapsed(pathname))
  // A new route resets the rail to that page's default; a manual toggle holds until the next route.
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setCollapsed(defaultCollapsed(pathname))
  }

  return (
    <div className="min-h-screen bg-canvas lg:h-screen lg:overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:shadow-lift"
      >
        ข้ามไปยังเนื้อหา
      </a>

      <div className="flex min-h-screen w-full flex-col bg-surface lg:h-full lg:min-h-0 lg:flex-row lg:overflow-hidden">
        <Sidebar collapsed={collapsed} />

        <div className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto lg:bg-sheet">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-sheet/90 px-4 backdrop-blur lg:h-16 lg:px-7">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              aria-controls="app-sidebar"
              aria-label={collapsed ? 'ขยายเมนูด้านข้าง' : 'ย่อเมนูด้านข้าง'}
              title={collapsed ? 'ขยายเมนูด้านข้าง' : 'ย่อเมนูด้านข้าง'}
              className="btn-icon hidden lg:inline-flex"
            >
              <PanelIcon size={16} />
            </button>

            <nav aria-label="เส้นทาง" className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <NavLink
                to="/"
                end
                className="flex items-center gap-1.5 rounded-md px-1 py-1 text-ink-mute transition-colors hover:text-ink"
              >
                <HomeIcon size={15} />
                <span className="hidden sm:inline">หน้าหลัก</span>
              </NavLink>
              <span aria-hidden="true" className="text-line-strong">
                /
              </span>
              <span className="truncate font-medium text-ink">{page}</span>
            </nav>

            <div className="ml-auto flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-soft sm:inline-flex">
                <CalendarIcon size={14} className="text-ink-mute" />
                {formatDate(todayAtHotel())}
              </span>
              <button type="button" onClick={openCreate} className="btn btn-primary h-8 px-2.5 text-xs lg:h-9 lg:px-3.5 lg:text-[13px]">
                <PlusIcon size={15} />
                สร้างการจอง
              </button>
            </div>
          </header>

          <main id="main" className="min-w-0 flex-1 px-4 py-6 lg:px-7 lg:py-7">
            <div aria-live="polite">
              {toast && (
                <p className="mb-4 flex items-start gap-2 rounded-lg border border-brand/20 bg-brand-soft px-3 py-2 text-sm font-medium text-brand-dark">
                  <span aria-hidden="true">✓</span>
                  {toast}
                </p>
              )}
            </div>
            <Outlet />
          </main>
        </div>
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
