import type { ImportRow } from '../../api/types'
import { RESULT_LABEL, rowReason } from './importLabels'

/** Every row, with result and reasons as text (never colour alone). */
export default function RowsTable({ rows, caption }: { rows: ImportRow[]; caption: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="mb-2 text-left font-medium">{caption}</caption>
        <thead>
          <tr className="bg-slate-100 text-left">
            <th scope="col" className="border border-slate-300 px-2 py-1.5">
              แถว
            </th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5">
              ผลลัพธ์
            </th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5">
              เหตุผล
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = RESULT_LABEL[row.result] ?? { symbol: '?', text: row.result }
            const bad = row.result === 'INVALID' || row.result === 'FAILED'
            return (
              <tr key={row.rowNumber} className={bad ? 'bg-red-50' : 'bg-white'}>
                <th scope="row" className="border border-slate-300 px-2 py-1.5 text-left font-normal">
                  {row.rowNumber}
                </th>
                <td className="border border-slate-300 px-2 py-1.5 font-medium">
                  <span aria-hidden="true">{label.symbol} </span>
                  {label.text} ({row.result})
                </td>
                <td className="border border-slate-300 px-2 py-1.5">
                  {row.errors.length === 0 && !row.message ? (
                    <span className="text-slate-500">-</span>
                  ) : (
                    <ul className="space-y-1">
                      {row.errors.map((code) => (
                        <li key={code}>
                          {rowReason(code)}
                          {rowReason(code) !== code && <span className="text-xs text-slate-500"> [{code}]</span>}
                        </li>
                      ))}
                      {row.message && <li className="text-xs text-slate-600">รายละเอียดจากเซิร์ฟเวอร์: {row.message}</li>}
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
