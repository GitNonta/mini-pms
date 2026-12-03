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
    <section aria-labelledby="upload-title">
      <h2 id="upload-title" className="mb-2 text-lg font-semibold">
        ขั้นที่ 1: เลือกไฟล์ CSV
      </h2>
      <div className="mb-4 space-y-1 text-sm text-slate-700">
        <p>
          คอลัมน์ที่ต้องมี: <code>roomNumber</code>, <code>guestName</code>, <code>checkIn</code>, <code>checkOut</code>
        </p>
        <p>
          คอลัมน์เสริม: <code>phone</code>, <code>email</code>, <code>guestCount</code>, <code>status</code>, <code>notes</code>
        </p>
        <p>ไฟล์ CSV แบบ UTF-8 ไม่เกิน 2 MB วันที่ต้องเป็นรูปแบบ YYYY-MM-DD</p>
      </div>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="import-file" className="block text-sm font-medium">
            ไฟล์ CSV
          </label>
          <input
            id="import-file"
            type="file"
            accept=".csv"
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
            aria-describedby={message ? 'import-file-error' : undefined}
            className="mt-1 block w-full max-w-md rounded border border-slate-400 bg-white p-2 text-sm"
          />
        </div>
        {message && (
          <p id="import-file-error" role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            {message}
          </p>
        )}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {mutation.isPending ? 'กำลังตรวจสอบไฟล์…' : 'อัปโหลดและตรวจสอบ'}
        </button>
      </form>
    </section>
  )
}
