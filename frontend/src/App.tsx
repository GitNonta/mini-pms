import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import AccountingPage from './features/accounting/AccountingPage'
import DashboardPage from './features/dashboard/DashboardPage'
import HousekeepingPage from './features/housekeeping/HousekeepingPage'
import ImportPage from './features/import/ImportPage'
import MatrixPage from './features/matrix/MatrixPage'
import ReportsPage from './features/reports/ReportsPage'
import TodayPage from './features/today/TodayPage'
import Placeholder from './pages/Placeholder'

export function createQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
}

const defaultClient = createQueryClient()

export default function App({ queryClient = defaultClient }: { queryClient?: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<MatrixPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="today" element={<TodayPage />} />
          <Route path="housekeeping" element={<HousekeepingPage />} />
          <Route path="accounting" element={<AccountingPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="*" element={<Placeholder title="ไม่พบหน้านี้" />} />
        </Route>
      </Routes>
    </QueryClientProvider>
  )
}
