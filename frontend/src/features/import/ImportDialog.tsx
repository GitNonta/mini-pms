import { useEffect, useRef, useState } from 'react'
import type { ImportBatch, ImportCommit, ImportPreview } from '../../api/types'
import { XIcon } from '../../components/icons'
import PreviewStep from './PreviewStep'
import ResultStep from './ResultStep'
import UploadStep from './UploadStep'

type Step =
  | { name: 'upload' }
  | { name: 'preview'; preview: ImportPreview }
  | { name: 'result'; result: ImportCommit | ImportBatch; alreadyCommitted: boolean }

/**
 * The CSV import, opened from the calendar as a modal. Same three steps as before, so every row is
 * checked before anything is written; closing the dialog leaves the calendar untouched.
 */
export default function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (message: string) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<Step>({ name: 'upload' })
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    // Below lg the page itself scrolls; lock it so the popup body is the only scroller.
    const previous = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = previous
    }
  }, [])

  const reset = () => {
    setStep({ name: 'upload' })
    setNotice('')
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="import-title"
      className="m-auto w-[min(60rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-lift backdrop:bg-ink/30"
    >
      <div className="relative flex max-h-[calc(100dvh-3rem)] flex-col">
        <div className="flex items-start gap-3 px-5 pt-5 sm:px-6">
          <div className="min-w-0 flex-1 pr-10">
            <p className="section-label">การจอง</p>
            <h2 id="import-title" className="mt-1 text-xl font-semibold tracking-tight">
              นำเข้าการจองจาก CSV
            </h2>
            <p className="mt-1 text-[13px] leading-snug text-ink-soft">อัปโหลด ตรวจสอบทุกแถว แล้วจึงยืนยันนำเข้า</p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="ปิดหน้าต่าง"
            title="ปิด"
            className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-danger transition-colors hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger sm:right-3 sm:top-3"
          >
            <XIcon size={30} strokeWidth={2.6} />
          </button>
        </div>

        <p aria-live="polite" className={notice ? 'px-5 pt-3 text-sm font-medium text-ok sm:px-6' : 'sr-only'}>
          {notice}
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3 sm:px-6">
          {step.name === 'upload' && (
            <UploadStep
              onPreview={(preview) => {
                setNotice(`ตรวจสอบไฟล์แล้ว ผ่าน ${preview.validRows} แถว ไม่ผ่าน ${preview.invalidRows} แถว จากทั้งหมด ${preview.totalRows} แถว`)
                setStep({ name: 'preview', preview })
              }}
            />
          )}
          {step.name === 'preview' && (
            <PreviewStep
              preview={step.preview}
              onReset={reset}
              onCommitted={(result) => {
                // ResultStep already states the outcome; the calendar behind the popup gets the toast.
                setNotice('')
                onImported(`นำเข้าเสร็จแล้ว สำเร็จ ${result.importedRows} แถว ไม่สำเร็จ ${result.failedRows} แถว`)
                setStep({ name: 'result', result, alreadyCommitted: false })
              }}
              onAlreadyCommitted={(result) => {
                setNotice('รอบนำเข้านี้ยืนยันไปแล้ว แสดงผลที่บันทึกไว้')
                setStep({ name: 'result', result, alreadyCommitted: true })
              }}
            />
          )}
          {step.name === 'result' && <ResultStep result={step.result} alreadyCommitted={step.alreadyCommitted} onReset={reset} />}
        </div>
      </div>
    </dialog>
  )
}
