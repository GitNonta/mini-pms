/** Display-only estimate (price per night x nights) using integer cents; never sent back to the API (ADR-004). */
export function multiplyDecimal(amount: string, times: number): string | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount)
  if (!m || !Number.isInteger(times) || times < 0) return null
  const cents = (BigInt(m[1] + (m[2] ?? '').padEnd(2, '0')) * BigInt(times)).toString().padStart(3, '0')
  return `${cents.slice(0, -2)}.${cents.slice(-2)}`
}

/**
 * Formats a decimal string from the API (e.g. "5400.00") for display using string operations only,
 * so no floating-point arithmetic is involved. Returns the input unchanged if it is not a decimal string.
 */
export function formatTHB(amount: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount)
  if (!m) return amount
  const [, sign, whole, frac = ''] = m
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${sign}฿${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`
}
