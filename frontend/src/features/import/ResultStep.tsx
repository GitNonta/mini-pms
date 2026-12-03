import { useEffect, useRef } from 'react'
import type { ImportBatch, ImportCommit } from '../../api/types'
import RowsTable from './RowsTable'

interface Props {
  result: ImportCommit | ImportBatch
  alreadyCommitted: boolean
  onReset: () => void
}

export default function ResultStep({ result, alreadyCommitted, onReset }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])

  return (
    <section aria-labelledby="result-title" className="card p-4 lg:p-5">
      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
        ขั้นที่ 3
      </span>
      <h2 id="result-title" ref={heading} tabIndex={-1} className="mb-3 mt-2 text-lg font-semibold tracking-tight">
        ขั้นที่ 3: ผลการนำเข้า
      </h2>
      {alreadyCommitted && (
        <p className="mb-3 rounded-lg border border-line bg-sheet p-3 text-sm text-ink-soft">
          รอบนำเข้านี้ยืนยันไปแล้ว จึงไม่นำเข้าซ้ำ ด้านล่างคือผลที่บันทึกไว้
        </p>
      )}
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg border border-line bg-sheet p-3.5 text-[13px]">
        <dt className="text-ink-mute">ไฟล์</dt>
        <dd className="font-medium">{result.fileName}</dd>
        <dt className="text-ink-mute">ทั้งหมด</dt>
        <dd>{result.totalRows} แถว</dd>
        <dt className="text-ink-mute">นำเข้าแล้ว (IMPORTED)</dt>
        <dd className="font-medium text-ok">{result.importedRows} แถว</dd>
        <dt className="text-ink-mute">ไม่สำเร็จ (FAILED)</dt>
        <dd className="font-medium text-danger">{result.failedRows} แถว</dd>
      </dl>
      <RowsTable rows={result.rows} caption={`ผลสุดท้ายของทุกแถวในไฟล์ ${result.fileName}`} />
      <button type="button" onClick={onReset} className="btn btn-primary mt-4">
        นำเข้าไฟล์อื่น
      </button>
    </section>
  )
}
