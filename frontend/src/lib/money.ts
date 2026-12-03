/**
 * Formats a decimal string from the API (e.g. "5400.00") for display using string operations only,
 * so no floating-point arithmetic is involved (ADR-004). Returns the input unchanged if it is not a decimal string.
 */
export function formatTHB(amount: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount)
  if (!m) return amount
  const [, sign, whole, frac = ''] = m
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${sign}฿${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`
}
