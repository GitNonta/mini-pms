import { Icon as IconifyIcon } from '@iconify/react'

/**
 * Icons load on demand from the public Iconify API (https://api.iconify.design),
 * which serves free, open-source icon sets such as Lucide — no SVG is bundled.
 * The public API terms limit production traffic, so production apps should
 * bundle or self-host; keep this module as the single swap point.
 */
export const ICONIFY_COLLECTION = 'lucide'

export interface IconProps {
  size?: number
  className?: string
  /** Stroke width override passed through to the loaded SVG. */
  strokeWidth?: number | string
}

/** Lucide icon names served by the public Iconify API for each legacy export. */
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
