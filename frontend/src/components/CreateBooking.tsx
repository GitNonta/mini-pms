import { createContext, useContext, useState, type ReactNode } from 'react'
import CreateReservationWizard from '../features/reservations/CreateReservationWizard'
import ReceiptDialog from '../features/accounting/ReceiptDialog'
import type { DueRow, Payment } from '../api/types'

const CreateBookingContext = createContext<(() => void) | null>(null)
const SaveReceiptContext = createContext<((receipt: { payment: Payment; due: DueRow | null }) => void) | null>(null)

/** ปุ่มบนไซด์บาร์และทุกหน้าเปิดไดอะล็อกสร้างการจองตัวเดียวกัน จึงมีฟอร์มเดียวและข้อความสำเร็จเดียว */
export function useCreateBooking(): () => void {
  const open = useContext(CreateBookingContext)
  if (!open) throw new Error('useCreateBooking must be called inside CreateBookingProvider')
  return open
}

/** ใบเสร็จต้องอยู่นอกต้นไม้ wizard — wizard ถูกถอดทันทีที่ onSaved ปิดตัวเอง ใบเสร็จที่ mount ข้างในจึงหายตามไปด้วย */
export function useSaveReceipt(): (receipt: { payment: Payment; due: DueRow | null }) => void {
  const save = useContext(SaveReceiptContext)
  if (!save) throw new Error('useSaveReceipt must be called inside CreateBookingProvider')
  return save
}

export function CreateBookingProvider({ children, onSaved }: { children: ReactNode; onSaved: (message: string) => void }) {
  const [open, setOpen] = useState(false)
  const [receipt, setReceipt] = useState<{ payment: Payment; due: DueRow | null } | null>(null)
  return (
    <CreateBookingContext.Provider value={() => setOpen(true)}>
      <SaveReceiptContext.Provider value={setReceipt}>
        {children}
        {open && (
          <CreateDialog
            onClose={() => setOpen(false)}
            onSaved={(message) => {
              setOpen(false)
              onSaved(message)
            }}
          />
        )}
        {receipt && (
          <ReceiptDialog payment={receipt.payment} due={receipt.due} onClose={() => setReceipt(null)} />
        )}
      </SaveReceiptContext.Provider>
    </CreateBookingContext.Provider>
  )
}

/** mount เฉพาะตอนเปิดไดอะล็อก หน้าที่ไม่เคยสร้างการจองจึงไม่ต้องดึงรายการห้อง */
function CreateDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  return <CreateReservationWizard onClose={onClose} onSaved={onSaved} />
}
