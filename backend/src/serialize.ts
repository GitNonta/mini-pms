/** เงินใน API เป็นสตริง Decimal (API_CONTRACT.md §1) */
export function money(value: unknown): string {
  return Number(value).toFixed(2);
}

/** คูณด้วยหน่วยสตางค์เต็ม nightlyRate * nights จึงยังแม่นยำ */
export function rateTimesNights(rate: string, nights: number): string {
  const cents = Math.round(Number(rate) * 100) * nights;
  return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function nightsBetween(checkIn: Date, checkOut: Date): number {
  return Math.round((checkOut.getTime() - checkIn.getTime()) / 86_400_000);
}

export type RoomWithType = {
  id: number;
  roomNumber: string;
  roomTypeId: number;
  maxGuests: number;
  isActive: boolean;
  operationalStatus: string;
  housekeepingStatus: string;
  roomType: { code: string; name: string; basePrice: unknown; maxGuests: number };
};

export function toRoom(room: RoomWithType) {
  return {
    id: room.id,
    roomNumber: room.roomNumber,
    roomTypeId: room.roomTypeId,
    roomType: { code: room.roomType.code, name: room.roomType.name },
    basePrice: money(room.roomType.basePrice),
    // จำนวนแขกสูงสุดของห้อง: ห้องตั้งค่าเองได้ ถ้ายังไม่ได้ตั้ง (0/ค่าเริ่มต้น) ใช้ของประเภทห้อง
    maxGuests: room.maxGuests,
    isActive: room.isActive,
    operationalStatus: room.operationalStatus,
    housekeepingStatus: room.housekeepingStatus,
  };
}

export type ReservationWithRelations = {
  id: number;
  reservationCode: string;
  guestNameSnapshot: string;
  phoneSnapshot: string | null;
  emailSnapshot: string | null;
  checkIn: Date;
  checkOut: Date;
  guestCount: number;
  nightlyRate: unknown;
  totalAmount: unknown;
  status: string;
  source: string;
  externalBookingId?: string | null;
  notes: string | null;
  checkinAt: Date | null;
  checkoutAt: Date | null;
  holdExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  room: { id: number; roomNumber: string; roomType: { code: string } };
  guest: { id: number; fullName: string; phone: string | null; email: string | null };
};

export function toReservation(reservation: ReservationWithRelations) {
  return {
    id: reservation.id,
    reservationCode: reservation.reservationCode,
    room: {
      id: reservation.room.id,
      roomNumber: reservation.room.roomNumber,
      roomType: reservation.room.roomType.code,
    },
    guest: {
      id: reservation.guest.id,
      fullName: reservation.guest.fullName,
      phone: reservation.guest.phone,
      email: reservation.guest.email,
    },
    guestName: reservation.guestNameSnapshot,
    phone: reservation.phoneSnapshot,
    email: reservation.emailSnapshot,
    checkIn: toIsoDate(reservation.checkIn),
    checkOut: toIsoDate(reservation.checkOut),
    nights: nightsBetween(reservation.checkIn, reservation.checkOut),
    guestCount: reservation.guestCount,
    nightlyRate: money(reservation.nightlyRate),
    totalAmount: money(reservation.totalAmount),
    status: reservation.status,
    source: reservation.source,
    externalBookingId: reservation.externalBookingId ?? null,
    notes: reservation.notes,
    holdExpiresAt: reservation.holdExpiresAt ? reservation.holdExpiresAt.toISOString() : null,
    checkinAt: reservation.checkinAt ? reservation.checkinAt.toISOString() : null,
    checkoutAt: reservation.checkoutAt ? reservation.checkoutAt.toISOString() : null,
    createdAt: reservation.createdAt.toISOString(),
    updatedAt: reservation.updatedAt.toISOString(),
  };
}
