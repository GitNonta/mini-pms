type IcalRoom = {
  id: number;
  roomNumber: string;
  roomTypeName: string;
};

type IcalReservation = {
  reservationCode: string;
  checkIn: string;
  checkOut: string;
  status: string;
  source: string;
};

function escapeIcalText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatIcalDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

function formatUtcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * สร้างปฏิทินมาตรฐาน RFC 5545 (.ics) สำหรับซิงก์กับ Agoda / Booking.com Extranet (ADR-027)
 * จงใจไม่ใส่ข้อมูลส่วนตัวของแขก (ชื่อ เบอร์โทร อีเมล) ในฟีด iCal สาธารณะ
 */
export function buildRoomIcal(room: IcalRoom, reservations: IcalReservation[]): string {
  const stamp = formatUtcStamp(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mini PMS//Room Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcalText(`Room ${room.roomNumber} (${room.roomTypeName})`)}`,
  ];

  for (const reservation of reservations) {
    if (reservation.status === "CANCELLED") continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${reservation.reservationCode}@mini-pms.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${formatIcalDate(reservation.checkIn)}`,
      `DTEND;VALUE=DATE:${formatIcalDate(reservation.checkOut)}`,
      `SUMMARY:${escapeIcalText(`Reserved (${reservation.source})`)}`,
      "STATUS:CONFIRMED",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR", "");
  return lines.join("\r\n");
}
