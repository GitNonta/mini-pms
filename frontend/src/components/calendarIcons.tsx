/** Calendar mark with today's day number, drawn inline like the other icons. */
export function CalendarDayIcon({ day, size = 28 }: { day: number | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false">
      <rect x="3.5" y="5" width="21" height="19" rx="4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M9 2.8v4.4M19 2.8v4.4M3.5 10.5h21" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <text x="14" y="21" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor" fontFamily="inherit">
        {day}
      </text>
    </svg>
  )
}
