import { Icon as IconifyIcon } from '@iconify/react'

/**
 * ไอคอนโหลดตามต้องการจาก Iconify Public API (https://api.iconify.design)
 * ซึ่งให้ชุดไอคอนโอเพนซอร์สฟรี เช่น Lucide — ไม่มีการฝัง SVG ไว้ในบันเดิล
 * ข้อกำหนดของ API สาธารณะจำกัดทราฟฟิก แอป production จึงควร bundle หรือ self-host
 * และให้โมดูลนี้เป็นจุดสลับเดียว
 */
export const ICONIFY_COLLECTION = 'lucide'

export interface IconProps {
  size?: number
  className?: string
  /** ความหนาเส้น (stroke) ที่ส่งต่อไปยัง SVG ที่โหลดมา */
  strokeWidth?: number | string
}

/** ชื่อไอคอน Lucide ที่ Iconify Public API ให้บริการ สำหรับ export เดิมแต่ละตัว */
const ICON_NAMES = {
  rooms: 'layout-grid',
  calendar: 'calendar',
  sparkle: 'sparkles',
  upload: 'upload',
  play: 'play',
  warning: 'triangle-alert',
  x: 'x',
  plus: 'plus',
  search: 'search',
  chevronDown: 'chevron-down',
  panel: 'panel-left',
  home: 'house',
  chevronLeft: 'chevron-left',
  chevronRight: 'chevron-right',
  check: 'check',
  clock: 'clock',
  ban: 'ban',
  brush: 'brush',
  building: 'building-2',
  bed: 'bed-double',
  wallet: 'wallet',
  dashboard: 'gauge',
  refresh: 'refresh-cw',
  arrowRight: 'arrow-right',
  sun: 'sun',
  bell: 'bell',
  report: 'file-chart-column',
  download: 'download',
  globe: 'globe',
  pencil: 'pencil',
  users: 'users',
  settings: 'settings-2',
} as const

export type IconName = (typeof ICON_NAMES)[keyof typeof ICON_NAMES]

export function makeIcon(name: IconName) {
  return function PublicApiIcon({ size = 16, ...rest }: IconProps) {
    return (
      <IconifyIcon
        icon={`${ICONIFY_COLLECTION}:${name}`}
        width={size}
        height={size}
        aria-hidden="true"
        focusable="false"
        {...rest}
      />
    )
  }
}

export const RoomsIcon = makeIcon(ICON_NAMES.rooms)
export const CalendarIcon = makeIcon(ICON_NAMES.calendar)
export const SparkleIcon = makeIcon(ICON_NAMES.sparkle)
export const UploadIcon = makeIcon(ICON_NAMES.upload)
export const PlayIcon = makeIcon(ICON_NAMES.play)
export const WarningIcon = makeIcon(ICON_NAMES.warning)
export const XIcon = makeIcon(ICON_NAMES.x)
export const PlusIcon = makeIcon(ICON_NAMES.plus)
export const SearchIcon = makeIcon(ICON_NAMES.search)
export const ChevronDownIcon = makeIcon(ICON_NAMES.chevronDown)
export const PanelIcon = makeIcon(ICON_NAMES.panel)
export const HomeIcon = makeIcon(ICON_NAMES.home)
export const ChevronLeftIcon = makeIcon(ICON_NAMES.chevronLeft)
export const ChevronRightIcon = makeIcon(ICON_NAMES.chevronRight)
export const CheckIcon = makeIcon(ICON_NAMES.check)
export const ClockIcon = makeIcon(ICON_NAMES.clock)
export const BanIcon = makeIcon(ICON_NAMES.ban)
export const BrushIcon = makeIcon(ICON_NAMES.brush)
export const BuildingIcon = makeIcon(ICON_NAMES.building)
export const BedIcon = makeIcon(ICON_NAMES.bed)
export const WalletIcon = makeIcon(ICON_NAMES.wallet)
export const DashboardIcon = makeIcon(ICON_NAMES.dashboard)
export const RefreshIcon = makeIcon(ICON_NAMES.refresh)
export const ArrowRightIcon = makeIcon(ICON_NAMES.arrowRight)
export const SunIcon = makeIcon(ICON_NAMES.sun)
export const BellIcon = makeIcon(ICON_NAMES.bell)
export const ReportIcon = makeIcon(ICON_NAMES.report)
export const DownloadIcon = makeIcon(ICON_NAMES.download)
export const GlobeIcon = makeIcon(ICON_NAMES.globe)
export const PencilIcon = makeIcon(ICON_NAMES.pencil)
export const UsersIcon = makeIcon(ICON_NAMES.users)
export const SettingsIcon = makeIcon(ICON_NAMES.settings)
