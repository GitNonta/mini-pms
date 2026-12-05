/**
 * ยูทิลิตี้จัดรูปแบบวันที่และเวลาตามเขตเวลาของโรงแรม (Asia/Bangkok)
 * ใช้ร่วมกันระหว่างการ์ดช่องทาง OTA และตารางประวัติการซิงก์
 */
export function formatDateTimeAtHotel(iso: string | null): string {
  if (!iso) return 'ยังไม่เคยซิงก์'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}
