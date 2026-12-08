import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const ROOM_TYPES = [
  { code: "STANDARD", name: "Standard", basePrice: "1200.00", maxGuests: 2, from: 101, to: 118 },
  { code: "DELUXE", name: "Deluxe", basePrice: "1800.00", maxGuests: 3, from: 201, to: 210 },
  { code: "SUITE", name: "Suite", basePrice: "3500.00", maxGuests: 4, from: 301, to: 302 },
] as const;

const OTA_CHANNELS = [
  { code: "AGODA", name: "Agoda" },
  { code: "BOOKING_COM", name: "Booking.com" },
] as const;

async function main() {
  for (const type of ROOM_TYPES) {
    const roomType = await prisma.roomType.upsert({
      where: { code: type.code },
      update: { name: type.name, basePrice: type.basePrice, maxGuests: type.maxGuests },
      create: { code: type.code, name: type.name, basePrice: type.basePrice, maxGuests: type.maxGuests },
    });

    for (let n = type.from; n <= type.to; n++) {
      const roomNumber = String(n);
      await prisma.room.upsert({
        where: { roomNumber },
        update: {},
        // ห้องรับจำนวนแขกตามประเภทของตัวเองเป็นค่าเริ่มต้น (ห้องตั้งทับได้ทีหลังจากหน้าจัดการห้อง)
        create: { roomNumber, roomTypeId: roomType.id, maxGuests: type.maxGuests },
      });
    }
  }

  const rooms = await prisma.room.findMany({
    include: { roomType: true },
    orderBy: { roomNumber: "asc" },
  });
  const byType: Record<string, number> = {};
  for (const room of rooms) {
    byType[room.roomType.code] = (byType[room.roomType.code] ?? 0) + 1;
  }

  console.log(`Seeded ${rooms.length} rooms:`, byType);
  if (rooms.length !== 30) throw new Error(`Expected 30 rooms, found ${rooms.length}`);

  for (const channel of OTA_CHANNELS) {
    await prisma.otaChannel.upsert({
      where: { code: channel.code },
      update: { name: channel.name },
      create: { code: channel.code, name: channel.name },
    });
  }
  console.log(`Seeded ${OTA_CHANNELS.length} OTA channels:`, OTA_CHANNELS.map((c) => c.code));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
