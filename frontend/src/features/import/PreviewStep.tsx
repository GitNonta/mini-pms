import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import { fetchImportBatch, useCommitImport } from '../../api/imports'
import type { ImportBatch, ImportCommit, ImportPreview } from '../../api/types'
import { describeError } from '../../lib/errors'
import RowsTable from './RowsTable'

interface Props {
  preview: ImportPreview
  onCommitted: (result: ImportCommit) => void
  /** The batch was already committed: show its stored audit instead. */
  onAlreadyCommitted: (batch: ImportBatch) => void
  onReset: () => void
}

export default function PreviewStep({ preview, onCommitted, onAlreadyCommitted, onReset }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const busy = useRef(false)
  const [error, setError] = useState<unknown>(null)
  const mutation = useCommitImport()
  useEffect(() => heading.current?.focus(), [])

  async function commit() {
    if (busy.current) return // never submit twice
    busy.current = true
    setError(null)
    try {
      onCommitted(await mutation.mutateAsync(preview.batchId))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'IMPORT_BATCH_ALREADY_COMMITTED') {
        try {
          onAlreadyCommitted(await fetchImportBatch(preview.batchId))
        } catch (auditErr) {
          setError(auditErr)
        }
      } else {
        setError(err)
      }
    } finally {
      busy.current = false
    }
  }

  const noRows = preview.validRows === 0
  const notFound = error instanceof ApiError && error.code === 'IMPORT_BATCH_NOT_FOUND'

  return (
    <section aria-labelledby="preview-title">
      <h2 id="preview-title" ref={heading} tabIndex={-1} className="mb-2 text-lg font-semibold">
        ขั้นที่ 2: ตรวจสอบก่อนนำเข้า
      </h2>
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-slate-600">ไฟล์</dt>
        <dd className="font-medium">{preview.fileName}</dd>
        <dt className="text-slate-600">ทั้งหมด</dt>
        <dd>{preview.totalRows} แถว</dd>
        <dt className="text-slate-600">ผ่าน (VALID)</dt>
        <dd>{preview.validRows} แถว</dd>
        <dt className="text-slate-600">ไม่ผ่าน (INVALID)</dt>
        <dd>{preview.invalidRows} แถว</dd>
      </dl>
      <p className="mb-3 text-sm text-slate-700">แถวที่ไม่ผ่านจะไม่ถูกนำเข้า ระบบตรวจห้องว่างอีกครั้งตอนยืนยัน</p>

      <RowsTable rows={preview.rows} caption={`ผลตรวจสอบทุกแถวของไฟล์ ${preview.fileName}`} />

      {error != null && (
        <p role="alert" className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {describeError(error)}
          {notFound && ' กรุณาเลือกไฟล์ใหม่'}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void commit()}
          disabled={noRows || mutation.isPending}
          className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {mutation.isPending ? 'กำลังนำเข้า…' : `ยืนยันนำเข้า ${preview.validRows} แถวที่ผ่าน`}
        </button>
        <button type="button" onClick={onReset} className="rounded border border-slate-400 px-4 py-2 text-sm font-medium hover:bg-slate-100">
          ยกเลิก / เลือกไฟล์ใหม่
        </button>
      </div>
      {noRows && <p className="mt-2 text-sm text-slate-600">ไม่มีแถวที่ผ่าน จึงยืนยันนำเข้าไม่ได้</p>}
    </section>
  )
}
