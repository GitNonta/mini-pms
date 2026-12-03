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
    <section aria-labelledby="result-title">
      <h2 id="result-title" ref={heading} tabIndex={-1} className="mb-2 text-lg font-semibold">
        ขั้นที่ 3: ผลการนำเข้า
      </h2>
      {alreadyCommitted && (
        <p className="mb-3 rounded border border-slate-300 bg-slate-50 p-3 text-sm">
          รอบนำเข้านี้ยืนยันไปแล้ว จึงไม่นำเข้าซ้ำ ด้านล่างคือผลที่บันทึกไว้
        </p>
      )}
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-slate-600">ไฟล์</dt>
        <dd className="font-medium">{result.fileName}</dd>
        <dt className="text-slate-600">ทั้งหมด</dt>
        <dd>{result.totalRows} แถว</dd>
        <dt className="text-slate-600">นำเข้าแล้ว (IMPORTED)</dt>
        <dd>{result.importedRows} แถว</dd>
        <dt className="text-slate-600">ไม่สำเร็จ (FAILED)</dt>
        <dd>{result.failedRows} แถว</dd>
      </dl>
      <RowsTable rows={result.rows} caption={`ผลสุดท้ายของทุกแถวในไฟล์ ${result.fileName}`} />
      <button type="button" onClick={onReset} className="mt-4 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white">
        นำเข้าไฟล์อื่น
      </button>
    </section>
  )
}
