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
    <section aria-labelledby="preview-title" className="card p-4 lg:p-5">
      <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
        ขั้นที่ 2
      </span>
      <h2 id="preview-title" ref={heading} tabIndex={-1} className="mb-3 mt-2 text-lg font-semibold tracking-tight">
        ขั้นที่ 2: ตรวจสอบก่อนนำเข้า
      </h2>

      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg border border-line bg-sheet p-3.5 text-[13px]">
        <dt className="text-ink-mute">ไฟล์</dt>
        <dd className="font-medium">{preview.fileName}</dd>
        <dt className="text-ink-mute">ทั้งหมด</dt>
        <dd>{preview.totalRows} แถว</dd>
        <dt className="text-ink-mute">ผ่าน (VALID)</dt>
        <dd className="font-medium text-ok">{preview.validRows} แถว</dd>
        <dt className="text-ink-mute">ไม่ผ่าน (INVALID)</dt>
        <dd className="font-medium text-danger">{preview.invalidRows} แถว</dd>
      </dl>
      <p className="mb-3 text-[13px] text-ink-soft">แถวที่ไม่ผ่านจะไม่ถูกนำเข้า ระบบตรวจห้องว่างอีกครั้งตอนยืนยัน</p>

      <RowsTable rows={preview.rows} caption={`ผลตรวจสอบทุกแถวของไฟล์ ${preview.fileName}`} />

      {error != null && (
        <p role="alert" className="mt-4 rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm text-danger">
          {describeError(error)}
          {notFound && ' กรุณาเลือกไฟล์ใหม่'}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => void commit()} disabled={noRows || mutation.isPending} className="btn btn-primary">
          {mutation.isPending ? 'กำลังนำเข้า…' : `ยืนยันนำเข้า ${preview.validRows} แถวที่ผ่าน`}
        </button>
        <button type="button" onClick={onReset} className="btn btn-quiet">
          ยกเลิก / เลือกไฟล์ใหม่
        </button>
      </div>
      {noRows && <p className="mt-2 text-[13px] text-ink-mute">ไม่มีแถวที่ผ่าน จึงยืนยันนำเข้าไม่ได้</p>}
    </section>
  )
}
