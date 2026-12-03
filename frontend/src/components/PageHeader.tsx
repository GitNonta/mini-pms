import type { ReactNode } from 'react'

interface Props {
  title: string
  id?: string
  subtitle?: ReactNode
  actions?: ReactNode
}

/** Page title block: title, one supporting line, and the page's own controls on the right. */
export default function PageHeader({ title, id, subtitle, actions }: Props) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 id={id} className="text-[22px] font-semibold leading-tight tracking-tight">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
