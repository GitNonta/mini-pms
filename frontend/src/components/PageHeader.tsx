import type { ReactNode } from 'react'

interface Props {
  title: string
  id?: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** The page's own mark, drawn in the dark rounded tile beside the title. */
  icon?: ReactNode
}

/** Page title block: the page mark, title, one supporting line, and the page's own controls on the right. */
export default function PageHeader({ title, id, subtitle, actions, icon }: Props) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && <span className="tile">{icon}</span>}
        <div className="min-w-0 pt-0.5">
          <h1 id={id} className="text-[23px] font-semibold leading-tight tracking-[-0.01em]">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-[13px] leading-snug text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
