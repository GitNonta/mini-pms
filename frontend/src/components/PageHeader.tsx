import type { ReactNode } from 'react'

interface Props {
  title: string
  id?: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** เครื่องหมายประจำหน้าของหน้านั้น วาดในกล่องมุมมนข้างหัวข้อ */
  icon?: ReactNode
  /** `soft` ทำให้กล่องเป็นสีอ่อน (บอร์ดแม่บ้าน) ค่าเริ่มต้นคือกล่องเข้มแบบทั้งแอป */
  iconTone?: 'dark' | 'soft'
}

/** บล็อกหัวหน้า: เครื่องหมายประจำหน้า หัวข้อ บรรทัดอธิบายหนึ่งบรรทัด และตัวควบคุมของหน้าไว้ทางขวา */
export default function PageHeader({ title, id, subtitle, actions, icon, iconTone = 'dark' }: Props) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && <span className={iconTone === 'soft' ? 'grid size-14 shrink-0 place-items-center rounded-[16px] border border-info/15 bg-info-soft text-info' : 'tile'}>{icon}</span>}
        <div className="min-w-0 pt-0.5">
          <h1 id={id} className="text-[26px] font-semibold leading-tight tracking-[-0.015em]">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-[13px] leading-snug text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
