import type { ReactNode } from 'react'
import { describeError } from '../lib/errors'

export function LoadingState({ label = 'กำลังโหลด' }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" className="flex items-center gap-3 p-6 text-slate-600">
      <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" />
      <span>{label}…</span>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="p-8 text-center">
      <p className="font-medium text-slate-900">{title}</p>
      {children && <p className="mt-1 text-sm text-slate-600">{children}</p>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="m-4 rounded border border-red-300 bg-red-50 p-4 text-red-900">
      <p className="font-medium">โหลดข้อมูลไม่สำเร็จ</p>
      <p className="mt-1 text-sm">{describeError(error)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded border border-red-400 px-3 py-1.5 text-sm font-medium hover:bg-red-100"
        >
          ลองใหม่
        </button>
      )}
    </div>
  )
}
