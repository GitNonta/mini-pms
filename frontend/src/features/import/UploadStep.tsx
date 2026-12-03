import { useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { usePreviewImport } from '../../api/imports'
import type { ImportPreview } from '../../api/types'
import { describeError } from '../../lib/errors'
import { checkFile } from './importLabels'

function uploadError(err: unknown): string {
  const base = describeError(err)
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
    const missing = Array.isArray(err.details.missing) ? ` (คอลัมน์ที่ขาด: ${err.details.missing.join(', ')})` : ''
    return `${base}${missing} — ${err.message}`
  }
  return base
}

export default function UploadStep({ onPreview }: { onPreview: (preview: ImportPreview) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const mutation = usePreviewImport()

  function choose(next: File | null) {
    setFile(next)
    mutation.reset()
    setProblem(next ? checkFile(next) : null)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!file) {
      setProblem('กรุณาเลือกไฟล์ .csv ก่อน')
      return
    }
    const issue = checkFile(file)
    setProblem(issue)
    if (issue) return
    mutation.mutate(file, { onSuccess: onPreview })
  }

  const message = problem ?? (mutation.error ? uploadError(mutation.error) : null)

  return (
    <section aria-labelledby="upload-title" className="card p-4 lg:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-dark">
          ขั้นที่ 1
        </span>
      </div>
      <h2 id="upload-title" className="mb-2 text-lg font-semibold tracking-tight">
        ขั้นที่ 1: เลือกไฟล์ CSV
      </h2>
      <div className="mb-4 space-y-1 text-[13px] leading-relaxed text-ink-soft">
        <p>
          คอลัมน์ที่ต้องมี:{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">roomNumber</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">guestName</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">checkIn</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">checkOut</code>
        </p>
        <p>
          คอลัมน์เสริม:{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">phone</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">email</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">guestCount</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">status</code>,{' '}
          <code className="rounded bg-canvas px-1 py-0.5 font-mono text-[11px] text-ink">notes</code>
        </p>
        <p className="text-ink-mute">ไฟล์ CSV แบบ UTF-8 ไม่เกิน 2 MB วันที่ต้องเป็นรูปแบบ YYYY-MM-DD</p>
      </div>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="import-file" className="mb-1.5 block text-[12.5px] font-medium text-ink-soft">
            ไฟล์ CSV
          </label>
          <input
            id="import-file"
            type="file"
            accept=".csv"
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
            aria-describedby={message ? 'import-file-error' : undefined}
            className="block w-full max-w-md cursor-pointer rounded-md border border-dashed border-line-strong bg-sheet p-2.5 text-[13px] text-ink-soft transition-colors file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:border-ink-mute/60"
          />
        </div>
        {message && (
          <p id="import-file-error" role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-sm text-danger">
            {message}
          </p>
        )}
        <button type="submit" disabled={mutation.isPending} className="btn btn-primary">
          {mutation.isPending ? 'กำลังตรวจสอบไฟล์…' : 'อัปโหลดและตรวจสอบ'}
        </button>
      </form>
    </section>
  )
}
