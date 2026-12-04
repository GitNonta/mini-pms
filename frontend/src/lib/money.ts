/** ประมาณการเพื่อแสดงผล (ราคาต่อคืน x จำนวนคืน) ด้วยหน่วยสตางค์เต็ม ไม่ส่งกลับไป API (ADR-004) */
export function multiplyDecimal(amount: string, times: number): string | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount)
  if (!m || !Number.isInteger(times) || times < 0) return null
  const cents = (BigInt(m[1] + (m[2] ?? '').padEnd(2, '0')) * BigInt(times)).toString().padStart(3, '0')
  return `${cents.slice(0, -2)}.${cents.slice(-2)}`
}

/**
 * จัดรูปแบบสตริงทศนิยมจาก API (เช่น "5400.00") เพื่อแสดงผลด้วยการจัดการสตริงเท่านั้น
 * จึงไม่มีการคำนวณจุดลอยตัว คืนค่าเดิมถ้าไม่ใช่สตริงทศนิยม
 */
export function formatTHB(amount: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount)
  if (!m) return amount
  const [, sign, whole, frac = ''] = m
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${sign}฿${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`
}
