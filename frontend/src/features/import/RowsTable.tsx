import type { ImportRow } from '../../api/types'
import { RESULT_LABEL, rowReason } from './importLabels'

const PILL: Record<string, string> = {
  VALID: 'border-ok/25 bg-ok-soft text-ok',
  IMPORTED: 'border-ok/25 bg-ok-soft text-ok',
  INVALID: 'border-danger/25 bg-danger-soft text-danger',
  FAILED: 'border-danger/25 bg-danger-soft text-danger',
}

/** Every row, with result and reasons as text (never colour alone). */
export default function RowsTable({ rows, caption }: { rows: ImportRow[]; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="table-quiet">
        <caption className="border-b border-line bg-sheet px-3 py-2 text-left text-[11px] font-medium text-ink-soft">
          {caption}
        </caption>
        <thead>
          <tr>
            <th scope="col">แถว</th>
            <th scope="col">ผลลัพธ์</th>
            <th scope="col">เหตุผล</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = RESULT_LABEL[row.result] ?? { symbol: '?', text: row.result }
            const bad = row.result === 'INVALID' || row.result === 'FAILED'
            return (
              <tr key={row.rowNumber} className={bad ? 'bg-danger-soft/40' : 'bg-surface'}>
                <th scope="row" className="text-left font-normal text-ink-mute">
                  {row.rowNumber}
                </th>
                <td>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      PILL[row.result] ?? 'border-line bg-sheet text-ink-soft'
                    }`}
                  >
                    <span aria-hidden="true">{label.symbol}</span>
                    {label.text} ({row.result})
                  </span>
                </td>
                <td>
                  {row.errors.length === 0 && !row.message ? (
                    <span className="text-ink-mute">-</span>
                  ) : (
                    <ul className="space-y-1">
                      {row.errors.map((code) => (
                        <li key={code}>
                          {rowReason(code)}
                          {rowReason(code) !== code && <span className="text-[11px] text-ink-mute"> [{code}]</span>}
                        </li>
                      ))}
                      {row.message && <li className="text-[11px] text-ink-mute">รายละเอียดจากเซิร์ฟเวอร์: {row.message}</li>}
                    </ul>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
