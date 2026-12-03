import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import HousekeepingPage from './features/housekeeping/HousekeepingPage'
import MatrixPage from './features/matrix/MatrixPage'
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
          <Route path="today" element={<TodayPage />} />
          <Route path="housekeeping" element={<HousekeepingPage />} />
          <Route path="import" element={<Placeholder title="นำเข้าการจองจาก CSV" />} />
          <Route path="*" element={<Placeholder title="ไม่พบหน้านี้" />} />
        </Route>
      </Routes>
    </QueryClientProvider>
  )
}
