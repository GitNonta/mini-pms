import { NavLink, Outlet } from 'react-router-dom'

const LINKS = [
  { to: '/', label: 'ตารางห้อง', end: true },
  { to: '/today', label: 'วันนี้ (Front Desk)', end: false },
  { to: '/housekeeping', label: 'แม่บ้าน', end: false },
  { to: '/import', label: 'นำเข้า CSV', end: false },
]

export default function AppLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        ข้ามไปยังเนื้อหา
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <p className="text-lg font-semibold">Mini PMS</p>
          <nav aria-label="เมนูหลัก">
            <ul className="flex flex-wrap gap-1">
              {LINKS.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    className={({ isActive }) =>
                      `block rounded px-3 py-2 text-sm font-medium ${
                        isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`
                    }
                  >
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
