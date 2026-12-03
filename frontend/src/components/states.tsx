import type { ReactNode } from 'react'
import { describeError } from '../lib/errors'

export function LoadingState({ label = 'กำลังโหลด' }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" className="flex items-center gap-3 px-4 py-6 text-sm text-ink-soft">
      <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-line-strong border-t-ink-soft" />
      <span>{label}…</span>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="px-4 py-10 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children && <p className="mt-1 text-xs text-ink-soft">{children}</p>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="m-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
      <p className="text-sm font-medium">โหลดข้อมูลไม่สำเร็จ</p>
      <p className="mt-1 text-xs">{describeError(error)}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs font-medium hover:bg-red-100"
        >
          ลองใหม่
        </button>
      )}
    </div>
  )
}
