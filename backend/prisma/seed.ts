import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const ROOM_TYPES = [
  { code: "STANDARD", name: "Standard", basePrice: "1200.00", from: 101, to: 118 },
  { code: "DELUXE", name: "Deluxe", basePrice: "1800.00", from: 201, to: 210 },
  { code: "SUITE", name: "Suite", basePrice: "3500.00", from: 301, to: 302 },
] as const;

async function main() {
  for (const type of ROOM_TYPES) {
    const roomType = await prisma.roomType.upsert({
      where: { code: type.code },
      update: { name: type.name, basePrice: type.basePrice },
      create: { code: type.code, name: type.name, basePrice: type.basePrice },
    });

    for (let n = type.from; n <= type.to; n++) {
      const roomNumber = String(n);
      await prisma.room.upsert({
        where: { roomNumber },
        update: {},
        create: { roomNumber, roomTypeId: roomType.id },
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
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
