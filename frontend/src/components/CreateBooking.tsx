import { createContext, useContext, useState, type ReactNode } from 'react'
import CreateReservationWizard from '../features/reservations/CreateReservationWizard'
import ReceiptDialog from '../features/accounting/ReceiptDialog'
import type { DueRow, Payment } from '../api/types'

/** ค่าเริ่มต้นของ wizard เมื่อเปิดจากจุดที่รู้บริบทอยู่แล้ว เช่น คลิกช่องว่างในตารางห้อง */
export interface CreateBookingSeed {
  roomId: number
  checkIn: string
  checkOut: string
}

const CreateBookingContext = createContext<((seed?: CreateBookingSeed) => void) | null>(null)
const SaveReceiptContext = createContext<((receipt: { payment: Payment; due: DueRow | null }) => void) | null>(null)

/** ปุ่มบนไซด์บาร์และทุกหน้าเปิดไดอะล็อกสร้างการจองตัวเดียวกัน จึงมีฟอร์มเดียวและข้อความสำเร็จเดียว — seed เติมห้อง/วันที่ให้ก่อนได้ */
export function useCreateBooking(): (seed?: CreateBookingSeed) => void {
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
  const [seed, setSeed] = useState<CreateBookingSeed | undefined>(undefined)
  const [receipt, setReceipt] = useState<{ payment: Payment; due: DueRow | null } | null>(null)
  return (
    <CreateBookingContext.Provider
      value={(next) => {
        setSeed(next)
        setOpen(true)
      }}
    >
      <SaveReceiptContext.Provider value={setReceipt}>
        {children}
        {open && (
          <CreateDialog
            seed={seed}
            onClose={() => setOpen(false)}
            onSaved={(message) => {
              setOpen(false)
              onSaved(message)
            }}
          />
        )}
        {receipt && <ReceiptDialog payment={receipt.payment} due={receipt.due} onClose={() => setReceipt(null)} />}
      </SaveReceiptContext.Provider>
    </CreateBookingContext.Provider>
  )
}

/** mount เฉพาะตอนเปิดไดอะล็อก หน้าที่ไม่เคยสร้างการจองจึงไม่ต้องดึงรายการห้อง */
function CreateDialog({
  seed,
  onClose,
  onSaved,
}: {
  seed?: CreateBookingSeed
  onClose: () => void
  onSaved: (message: string) => void
}) {
  return <CreateReservationWizard seed={seed} onClose={onClose} onSaved={onSaved} />
}
