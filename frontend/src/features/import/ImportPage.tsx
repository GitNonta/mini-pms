import { useState } from 'react'
import type { ImportBatch, ImportCommit, ImportPreview } from '../../api/types'
import PageHeader from '../../components/PageHeader'
import { UploadIcon } from '../../components/icons'
import PreviewStep from './PreviewStep'
import ResultStep from './ResultStep'
import UploadStep from './UploadStep'

type Step =
  | { name: 'upload' }
  | { name: 'preview'; preview: ImportPreview }
  | { name: 'result'; result: ImportCommit | ImportBatch; alreadyCommitted: boolean }

export default function ImportPage() {
  const [step, setStep] = useState<Step>({ name: 'upload' })
  const [notice, setNotice] = useState('')
  const reset = () => {
    setStep({ name: 'upload' })
    setNotice('')
  }

  return (
    <section aria-labelledby="import-title">
      <PageHeader
        id="import-title"
        title="นำเข้าการจองจาก CSV"
        subtitle="อัปโหลด ตรวจสอบทุกแถว แล้วจึงยืนยันนำเข้า"
        icon={<UploadIcon size={20} />}
      />
      <p aria-live="polite" className="mb-3 min-h-5 text-sm font-medium text-ok">
        {notice}
      </p>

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
            setNotice(`นำเข้าเสร็จแล้ว สำเร็จ ${result.importedRows} แถว ไม่สำเร็จ ${result.failedRows} แถว`)
            setStep({ name: 'result', result, alreadyCommitted: false })
          }}
          onAlreadyCommitted={(result) => {
            setNotice('รอบนำเข้านี้ยืนยันไปแล้ว แสดงผลที่บันทึกไว้')
            setStep({ name: 'result', result, alreadyCommitted: true })
          }}
        />
      )}
      {step.name === 'result' && <ResultStep result={step.result} alreadyCommitted={step.alreadyCommitted} onReset={reset} />}
    </section>
  )
}
