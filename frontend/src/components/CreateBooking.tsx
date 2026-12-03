import { createContext, useContext, useState, type ReactNode } from 'react'
import { useRooms } from '../api/queries'
import { todayAtHotel } from '../lib/date'
import ReservationDialog from '../features/reservations/ReservationDialog'

const CreateBookingContext = createContext<(() => void) | null>(null)

/** The sidebar button and every page open the same create dialog, so there is one form and one success notice. */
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

/** Mounted only once the dialog is opened, so pages that never create a booking do not fetch the room list. */
function CreateDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const rooms = useRooms()
  if (!rooms.data) return null
  return <ReservationDialog rooms={rooms.data} defaults={{ checkIn: todayAtHotel() }} onClose={onClose} onSaved={onSaved} />
}
