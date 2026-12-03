import type { ReactNode } from 'react'
import { describeError } from '../lib/errors'

export function LoadingState({ label = 'กำลังโหลด' }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" className="flex items-center gap-3 px-4 py-7 text-sm text-ink-soft">
      <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
      <span>{label}…</span>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="px-4 py-12 text-center">
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-full border border-dashed border-line-strong text-ink-mute"
      >
        ○
      </span>
      <p className="text-sm font-medium text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-ink-soft">{children}</p>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="m-3 rounded-lg border border-danger/25 bg-danger-soft p-4 text-danger">
      <p className="text-sm font-semibold">โหลดข้อมูลไม่สำเร็จ</p>
      <p className="mt-1 text-xs leading-relaxed">{describeError(error)}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-quiet mt-3 h-8 text-xs">
          ลองใหม่
        </button>
      )}
    </div>
  )
}
