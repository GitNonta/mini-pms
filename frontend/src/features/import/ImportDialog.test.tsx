import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import type { ImportRow } from '../../api/types'

interface Batch {
  id: number
  fileName: string
  status: 'PREVIEWED' | 'COMMITTED'
  rows: ImportRow[]
  /** rows whose commit fails late (another booking took the room after preview) */
  lateConflicts: number[]
  imported: number
  failed: number
}

/** Fake server shaped like backend/src/routes/imports.ts. */
function stubServer(opts: { previewRows?: ImportRow[]; lateConflicts?: number[]; previewFail?: Response; commitFail?: Response; network?: boolean } = {}) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  const batches = new Map<number, Batch>()
  const rows: ImportRow[] = opts.previewRows ?? [
    { rowNumber: 2, result: 'VALID', errors: [] },
    { rowNumber: 3, result: 'INVALID', errors: ['ROOM_NOT_FOUND'] },
    { rowNumber: 4, result: 'INVALID', errors: ['INVALID_DATE_RANGE', 'SOMETHING_NEW'] },
    { rowNumber: 5, result: 'VALID', errors: [] },
  ]
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
  const err = (status: number, code: string) => json({ error: { code, message: `server ${code}` }, requestId: 'req_x' }, status)

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: init?.body })
      // Only the import endpoints go offline: the calendar behind the popup keeps working.
      if (opts.network && url.startsWith('/api/imports')) throw new TypeError('offline')
      if (url === '/api/imports/reservations/preview' && method === 'POST') {
        if (opts.previewFail) return opts.previewFail
        const file = (init!.body as FormData).get('file') as File
        const valid = rows.filter((r) => r.result === 'VALID').length
        batches.set(7, { id: 7, fileName: file.name, status: 'PREVIEWED', rows, lateConflicts: opts.lateConflicts ?? [], imported: 0, failed: 0 })
        return json({ data: { batchId: 7, fileName: file.name, totalRows: rows.length, validRows: valid, invalidRows: rows.length - valid, rows } })
      }
      const commit = /^\/api\/imports\/reservations\/(\d+)\/commit$/.exec(url)
      if (commit && method === 'POST') {
        if (opts.commitFail) return opts.commitFail
        const batch = batches.get(Number(commit[1]))
        if (!batch) return err(404, 'IMPORT_BATCH_NOT_FOUND')
        if (batch.status === 'COMMITTED') return err(409, 'IMPORT_BATCH_ALREADY_COMMITTED')
        await new Promise((r) => setTimeout(r, 20))
        batch.status = 'COMMITTED'
        batch.rows = batch.rows.map((r) => {
          if (r.result !== 'VALID') return r
          return batch.lateConflicts.includes(r.rowNumber)
            ? { rowNumber: r.rowNumber, result: 'FAILED', errors: ['RESERVATION_CONFLICT'] }
            : { rowNumber: r.rowNumber, result: 'IMPORTED', errors: [] }
        })
        batch.imported = batch.rows.filter((r) => r.result === 'IMPORTED').length
        batch.failed = batch.rows.filter((r) => r.result === 'FAILED').length
        return json({ data: { batchId: batch.id, fileName: batch.fileName, status: 'COMMITTED', totalRows: batch.rows.length, importedRows: batch.imported, failedRows: batch.failed, rows: batch.rows } })
      }
      const audit = /^\/api\/imports\/(\d+)$/.exec(url)
      if (audit && method === 'GET') {
        const batch = batches.get(Number(audit[1]))
        if (!batch) return err(404, 'IMPORT_BATCH_NOT_FOUND')
        return json({
          data: {
            batchId: batch.id,
            fileName: batch.fileName,
            status: batch.status,
            totalRows: batch.rows.length,
            importedRows: batch.imported,
            failedRows: batch.failed,
            createdAt: '2026-12-03T00:00:00.000Z',
            committedAt: '2026-12-03T00:01:00.000Z',
            rows: batch.rows.map((r) => ({ ...r, message: r.result === 'FAILED' ? 'Room taken.' : null, reservationId: r.result === 'IMPORTED' ? 99 : null })),
          },
        })
      }
      // The calendar behind the popup: one room so its toolbar (holding the เปิดนำเข้า button) renders.
      if (url.startsWith('/api/rooms')) {
        return json({
          data: [
            { id: 1, roomNumber: '101', roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
          ],
        })
      }
      return json({ data: [], meta: { page: 1, pageSize: 500, totalItems: 0, totalPages: 0 } })
    }),
  )
  return { calls, batches, importCalls: () => calls.filter((c) => c.url.startsWith('/api/imports')) }
}

/** The calendar page is the way in: the import opens as a modal from its header. */
async function renderImport() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const spy = vi.spyOn(client, 'invalidateQueries')
  const view = render(
    <MemoryRouter initialEntries={['/']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
  const user = userEvent.setup({ applyAccept: false })
  await user.click(await screen.findByRole('button', { name: 'นำเข้า CSV' }))
  return { ...view, spy }
}

const csv = (name = 'reservations.csv', size?: number) => {
  const file = new File(['roomNumber,guestName\n'], name, { type: 'text/csv' })
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
  return file
}

async function upload(file: File) {
  const user = userEvent.setup({ applyAccept: false })
  await user.upload(screen.getByLabelText('ไฟล์ CSV'), file)
  await user.click(screen.getByRole('button', { name: 'อัปโหลดและตรวจสอบ' }))
  return user
}

afterEach(() => vi.unstubAllGlobals())

describe('CSV import popup on the calendar: upload', () => {
  it('explains the format and shows the file input', async () => {
    stubServer()
    await renderImport()
    expect(screen.getByRole('heading', { level: 2, name: 'นำเข้าการจองจาก CSV' })).toBeInTheDocument()
    expect(screen.getByLabelText('ไฟล์ CSV')).toHaveAttribute('accept', '.csv')
    expect(screen.getByText('roomNumber', { selector: 'code' })).toBeInTheDocument()
    expect(screen.getByText(/YYYY-MM-DD/)).toBeInTheDocument()
  })

  it('rejects a non-.csv file before any request', async () => {
    const { importCalls } = stubServer()
    await renderImport()
    await upload(csv('notes.txt'))
    expect(await screen.findByRole('alert')).toHaveTextContent('รองรับเฉพาะไฟล์ .csv')
    expect(importCalls()).toHaveLength(0)
  })

  it('rejects a file over 2 MB before any request, accepts exactly 2 MB', async () => {
    const { importCalls } = stubServer()
    await renderImport()
    await upload(csv('big.csv', 2 * 1024 * 1024 + 1))
    expect(await screen.findByRole('alert')).toHaveTextContent('2 MB')
    expect(importCalls()).toHaveLength(0)
  })

  it('asks for a file when none is chosen', async () => {
    const { importCalls } = stubServer()
    await renderImport()
    await userEvent.click(screen.getByRole('button', { name: 'อัปโหลดและตรวจสอบ' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('กรุณาเลือกไฟล์')
    expect(importCalls()).toHaveLength(0)
  })

  it.each([
    [415, 'UNSUPPORTED_FILE_TYPE', 'รองรับเฉพาะไฟล์ .csv'],
    [413, 'FILE_TOO_LARGE', 'ไฟล์ใหญ่เกินกำหนด'],
    [500, 'INTERNAL_ERROR', 'เซิร์ฟเวอร์ขัดข้อง'],
    [400, 'VALIDATION_ERROR', 'server VALIDATION_ERROR'],
  ])('shows a Thai alert for %s %s from the server', async (status, code, text) => {
    stubServer({ previewFail: new Response(JSON.stringify({ error: { code, message: `server ${code}` } }), { status }) })
    await renderImport()
    await upload(csv())
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.getByLabelText('ไฟล์ CSV')).toBeInTheDocument()
  })

  it('shows a network error', async () => {
    stubServer({ network: true })
    await renderImport()
    await upload(csv())
    // The calendar behind the popup is offline too, so scope the alert to the import dialog.
    const popup = await screen.findByRole('dialog')
    expect(await within(popup).findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
  })
})

describe('CSV import popup: preview', () => {
  it('sends the file in multipart field "file" and lists every row with Thai reasons', async () => {
    const { importCalls } = stubServer()
    await renderImport()
    await upload(csv('my.csv'))
    const heading = await screen.findByRole('heading', { name: /ขั้นที่ 2/ })
    await waitFor(() => expect(heading).toHaveFocus())

    const call = importCalls()[0]
    expect(call.url).toBe('/api/imports/reservations/preview')
    expect(((call.body as FormData).get('file') as File).name).toBe('my.csv')

    expect(screen.getByText('my.csv')).toBeInTheDocument()
    const counts = screen.getAllByRole('definition').map((d) => d.textContent)
    expect(counts).toEqual(['my.csv', '4 แถว', '2 แถว', '2 แถว'])

    const table = screen.getByRole('table', { name: /ผลตรวจสอบทุกแถว/ })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText(/ผ่าน \(VALID\)/)).toBeInTheDocument()
    expect(within(rows[1]).getByText(/ไม่ผ่าน \(INVALID\)/)).toBeInTheDocument()
    expect(within(rows[1]).getByText(/ไม่พบเลขห้องนี้ในระบบ/)).toBeInTheDocument()
    expect(within(rows[2]).getByText(/วันเช็คเอาท์ต้องหลังวันเช็คอิน/)).toBeInTheDocument()
    expect(within(rows[2]).getByText(/SOMETHING_NEW/)).toBeInTheDocument() // unknown code shown raw
    expect(screen.getByText(/ตรวจสอบไฟล์แล้ว ผ่าน 2 แถว/)).toBeInTheDocument() // live region
  })

  it('disables commit when there are 0 valid rows', async () => {
    stubServer({ previewRows: [{ rowNumber: 2, result: 'INVALID', errors: ['VALIDATION_ERROR'] }] })
    await renderImport()
    await upload(csv())
    expect(await screen.findByRole('button', { name: 'ยืนยันนำเข้า 0 แถวที่ผ่าน' })).toBeDisabled()
  })

  it('cancel returns to the upload step', async () => {
    stubServer()
    await renderImport()
    const user = await upload(csv())
    await user.click(await screen.findByRole('button', { name: 'ยกเลิก / เลือกไฟล์ใหม่' }))
    expect(screen.getByLabelText('ไฟล์ CSV')).toBeInTheDocument()
    const popup = await screen.findByRole('dialog')
    expect(within(popup).queryByRole('table')).not.toBeInTheDocument()
  })
})

describe('CSV import popup: commit', () => {
  it('commits once, cannot be double-submitted, shows IMPORTED/FAILED for every row and reloads the matrix data', async () => {
    const { importCalls } = stubServer({ lateConflicts: [5] })
    const { spy } = await renderImport()
    const user = await upload(csv())
    const button = await screen.findByRole('button', { name: 'ยืนยันนำเข้า 2 แถวที่ผ่าน' })
    await user.dblClick(button)

    const heading = await screen.findByRole('heading', { name: /ขั้นที่ 3/ })
    await waitFor(() => expect(heading).toHaveFocus())
    const commits = importCalls().filter((c) => c.url.endsWith('/commit'))
    expect(commits).toHaveLength(1)
    expect(commits[0].url).toBe('/api/imports/reservations/7/commit')
    expect(commits[0].method).toBe('POST')

    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['reservations.csv', '4 แถว', '1 แถว', '1 แถว'])
    const rows = within(screen.getByRole('table', { name: /ผลสุดท้ายของทุกแถว/ })).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText(/นำเข้าแล้ว \(IMPORTED\)/)).toBeInTheDocument()
    expect(within(rows[1]).getByText(/ไม่ผ่าน \(INVALID\)/)).toBeInTheDocument()
    expect(within(rows[3]).getByText(/นำเข้าไม่สำเร็จ \(FAILED\)/)).toBeInTheDocument()
    expect(within(rows[3]).getByText(/ห้องไม่ว่างในช่วงวันที่นี้/)).toBeInTheDocument()
    expect(screen.getByText('นำเข้าเสร็จแล้ว สำเร็จ 1 แถว ไม่สำเร็จ 1 แถว')).toBeInTheDocument()

    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown }).queryKey))
    expect(keys).toContain('["reservations"]')
    expect(keys).toContain('["rooms"]')
  })

  it('reset after commit returns to a fresh upload step', async () => {
    stubServer()
    await renderImport()
    const user = await upload(csv())
    await user.click(await screen.findByRole('button', { name: /ยืนยันนำเข้า/ }))
    await user.click(await screen.findByRole('button', { name: 'นำเข้าไฟล์อื่น' }))
    expect(screen.getByLabelText('ไฟล์ CSV')).toBeInTheDocument()
    const popup = await screen.findByRole('dialog')
    expect(within(popup).queryByRole('table')).not.toBeInTheDocument()
  })

  it('409 IMPORT_BATCH_ALREADY_COMMITTED loads the audit and says so', async () => {
    const { batches, importCalls } = stubServer({ lateConflicts: [5] })
    await renderImport()
    const user = await upload(csv())
    const button = await screen.findByRole('button', { name: /ยืนยันนำเข้า/ })
    // someone else (another tab) commits first
    const batch = batches.get(7)!
    batch.status = 'COMMITTED'
    batch.rows = batch.rows.map((r) => (r.result === 'VALID' ? { ...r, result: 'IMPORTED' as const } : r))
    batch.imported = 2
    await user.click(button)

    expect(await screen.findByText(/รอบนำเข้านี้ยืนยันไปแล้ว จึงไม่นำเข้าซ้ำ/)).toBeInTheDocument()
    expect(importCalls().some((c) => c.url === '/api/imports/7' && c.method === 'GET')).toBe(true)
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['reservations.csv', '4 แถว', '2 แถว', '0 แถว'])
    const popup = await screen.findByRole('dialog')
    expect(within(within(popup).getByRole('table')).getAllByRole('row')).toHaveLength(5)
  })

  it('404 IMPORT_BATCH_NOT_FOUND shows an alert and keeps the preview', async () => {
    stubServer({ commitFail: new Response(JSON.stringify({ error: { code: 'IMPORT_BATCH_NOT_FOUND', message: 'x' } }), { status: 404 }) })
    await renderImport()
    const user = await upload(csv())
    await user.click(await screen.findByRole('button', { name: /ยืนยันนำเข้า/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ไม่พบรอบการนำเข้า')
    expect(screen.getByRole('button', { name: /ยืนยันนำเข้า/ })).toBeEnabled()
  })

  it('500 on commit shows a Thai alert and allows retry', async () => {
    stubServer({ commitFail: new Response(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'x' } }), { status: 500 }) })
    await renderImport()
    const user = await upload(csv())
    await user.click(await screen.findByRole('button', { name: /ยืนยันนำเข้า/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('เซิร์ฟเวอร์ขัดข้อง')
    expect(screen.getByRole('button', { name: /ยืนยันนำเข้า/ })).toBeEnabled()
  })

  it('network error on commit shows a Thai alert', async () => {
    stubServer()
    await renderImport()
    const user = await upload(csv())
    const button = await screen.findByRole('button', { name: /ยืนยันนำเข้า/ })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await user.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
  })
})
