import { createContext, useContext, useState, type ReactNode } from 'react'
import { useRooms } from '../api/queries'
import { todayAtHotel } from '../lib/date'
import ReservationDialog from '../features/reservations/ReservationDialog'

const CreateBookingContext = createContext<(() => void) | null>(null)

/** ปุ่มบนไซด์บาร์และทุกหน้าเปิดไดอะล็อกสร้างการจองตัวเดียวกัน จึงมีฟอร์มเดียวและข้อความสำเร็จเดียว */
export function useCreateBooking(): () => void {
  const open = useContext(CreateBookingContext)
  if (!open) throw new Error('useCreateBooking must be called inside CreateBookingProvider')
  return open
}

export function CreateBookingProvider({ children, onSaved }: { children: ReactNode; onSaved: (message: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <CreateBookingContext.Provider value={() => setOpen(true)}>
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
    </CreateBookingContext.Provider>
  )
}

/** mount เฉพาะตอนเปิดไดอะล็อก หน้าที่ไม่เคยสร้างการจองจึงไม่ต้องดึงรายการห้อง */
function CreateDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const rooms = useRooms()
  if (!rooms.data) return null
  return <ReservationDialog rooms={rooms.data} defaults={{ checkIn: todayAtHotel() }} onClose={onClose} onSaved={onSaved} />
}
