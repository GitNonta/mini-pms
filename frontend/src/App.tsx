import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Route, Routes } from 'react-router-dom'
import { bindQueryClient } from './api/client'
import AppLayout from './components/AppLayout'
import AccountingPage from './features/accounting/AccountingPage'
import DashboardPage from './features/dashboard/DashboardPage'
import BookingSearchPage from './features/direct-booking/BookingSearchPage'
import HousekeepingPage from './features/housekeeping/HousekeepingPage'
import MatrixPage from './features/matrix/MatrixPage'
import OtaChannelsPage from './features/ota/OtaChannelsPage'
import ReportsPage from './features/reports/ReportsPage'
import RoomsPage from './features/rooms/RoomsPage'
import TodayPage from './features/today/TodayPage'
import Placeholder from './pages/Placeholder'

export function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
}

const defaultClient = createQueryClient()

export default function App({ queryClient = defaultClient }: { queryClient?: QueryClient }) {
  // ผูก client เข้ากับ api module เพื่อให้การจับ/ปล่อย hold สั่งโหลดห้องว่างใหม่ข้ามหน้าจอได้
  bindQueryClient(queryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        {/* หน้าจองตรงฝั่งแขกไม่ใช้เปลือกแอปหลังบ้าน (P3.1) */}
        <Route path="book" element={<BookingSearchPage />} />
        <Route element={<AppLayout />}>
          <Route index element={<MatrixPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="today" element={<TodayPage />} />
          <Route path="housekeeping" element={<HousekeepingPage />} />
          <Route path="rooms" element={<RoomsPage />} />
          <Route path="accounting" element={<AccountingPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="channels" element={<OtaChannelsPage />} />
          <Route path="*" element={<Placeholder title="ไม่พบหน้านี้" />} />
        </Route>
      </Routes>
    </QueryClientProvider>
  )
}
