import { EmptyState } from '../components/states'

// Replaced slice by slice (matrix, reservations, today, housekeeping, import).
export default function Placeholder({ title }: { title: string }) {
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="mb-4 text-xl font-semibold">
        {title}
      </h1>
      <EmptyState title="กำลังพัฒนา">หน้านี้จะเปิดใช้งานใน slice ถัดไป</EmptyState>
    </section>
  )
}
