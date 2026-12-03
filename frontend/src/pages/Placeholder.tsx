import PageHeader from '../components/PageHeader'
import { EmptyState } from '../components/states'

// Replaced slice by slice (matrix, reservations, today, housekeeping, import).
export default function Placeholder({ title }: { title: string }) {
  return (
    <section aria-labelledby="page-title">
      <PageHeader id="page-title" title={title} />
      <div className="card">
        <EmptyState title="กำลังพัฒนา">หน้านี้จะเปิดใช้งานใน slice ถัดไป</EmptyState>
      </div>
    </section>
  )
}
