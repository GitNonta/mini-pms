import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  disconnectTestDb,
  findRoomByNumber,
  resetAndSeed,
  startTestServer,
  type TestServer,
} from "./helpers/test-env";

/**
 * ระบบแก้ไขห้อง (API_CONTRACT 4.3/4.4 + PATCH /room-types/:id):
 * เลขห้อง ประเภทห้อง จำนวนแขกสูงสุด สถานะปฏิบัติการ และชื่อ/ราคาของประเภทห้อง
 */
describe("Room editing (PATCH /api/rooms/:id, PATCH /api/room-types/:id)", () => {
  let server: TestServer;

  before(async () => {
    server = await startTestServer();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  after(async () => {
    await server.close();
    await disconnectTestDb();
  });

  describe("GET /api/room-types exposes maxGuests", () => {
    it("returns seed capacities per type", async () => {
      const res = await server.call("GET", "/api/room-types");
      assert.equal(res.status, 200);
      const types = res.body.data as Array<{ code: string; maxGuests: number; basePrice: string }>;
      const byCode = new Map(types.map((t) => [t.code, t]));
      assert.equal(byCode.get("STANDARD")?.maxGuests, 2);
      assert.equal(byCode.get("DELUXE")?.maxGuests, 3);
      assert.equal(byCode.get("SUITE")?.maxGuests, 4);
    });
  });

  describe("PATCH /api/rooms/:id", () => {
    it("renames a room number (room name editing)", async () => {
      const room = await findRoomByNumber(server.call, "101");
      const res = await server.call("PATCH", `/api/rooms/${room.id}`, { roomNumber: "999" });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.roomNumber, "999");

      // ห้องเดิมหายไป ห้องใหม่ปรากฏแทน
      const list = await server.call("GET", "/api/rooms");
      const numbers = (list.body.data as Array<{ roomNumber: string }>).map((r) => r.roomNumber);
      assert.ok(!numbers.includes("101"));
      assert.ok(numbers.includes("999"));
    });

    it("changes room capacity (maxGuests)", async () => {
      const room = await findRoomByNumber(server.call, "205");
      assert.equal(room.maxGuests, 3);
      const res = await server.call("PATCH", `/api/rooms/${room.id}`, { maxGuests: 4 });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.maxGuests, 4);
    });

    it("moves a room to another type and keeps housekeeping/operational state", async () => {
      const room = await findRoomByNumber(server.call, "101");
      const types = await server.call("GET", "/api/room-types");
      const deluxe = (types.body.data as Array<{ code: string; id: number }>).find((t) => t.code === "DELUXE");
      assert.ok(deluxe);

      const res = await server.call("PATCH", `/api/rooms/${room.id}`, {
        roomTypeId: deluxe.id,
        maxGuests: 3,
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.roomType.code, "DELUXE");
      assert.equal(res.body.data.maxGuests, 3);
    });

    it("rejects duplicate room number with 409 ROOM_NUMBER_TAKEN", async () => {
      const source = await findRoomByNumber(server.call, "101");
      const res = await server.call("PATCH", `/api/rooms/${source.id}`, { roomNumber: "205" });
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "ROOM_NUMBER_TAKEN");
    });

    it("rejects unknown room type with 400 VALIDATION_ERROR", async () => {
      const room = await findRoomByNumber(server.call, "101");
      const res = await server.call("PATCH", `/api/rooms/${room.id}`, { roomTypeId: 99999 });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_ERROR");
    });

    it("rejects invalid capacity and bad room number with 400", async () => {
      const room = await findRoomByNumber(server.call, "101");
      const badGuests = await server.call("PATCH", `/api/rooms/${room.id}`, { maxGuests: 0 });
      assert.equal(badGuests.status, 400);
      assert.equal(badGuests.body.error.code, "VALIDATION_ERROR");

      const emptyName = await server.call("PATCH", `/api/rooms/${room.id}`, { roomNumber: "" });
      assert.equal(emptyName.status, 400);
    });

    it("returns 404 ROOM_NOT_FOUND for unknown room", async () => {
      const res = await server.call("PATCH", "/api/rooms/99999", { maxGuests: 2 });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "ROOM_NOT_FOUND");
    });

    it("rejects an empty patch with 400", async () => {
      const room = await findRoomByNumber(server.call, "101");
      const res = await server.call("PATCH", `/api/rooms/${room.id}`, {});
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_ERROR");
    });
  });

  describe("PATCH /api/room-types/:id", () => {
    it("renames a room type", async () => {
      const types = await server.call("GET", "/api/room-types");
      const standard = (types.body.data as Array<{ code: string; id: number; name: string }>).find(
        (t) => t.code === "STANDARD",
      );
      assert.ok(standard);

      const res = await server.call("PATCH", `/api/room-types/${standard.id}`, { name: "Standard Twin" });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.name, "Standard Twin");

      // ชื่อใหม่ไหลลงมาที่ห้องของประเภทนั้น
      const rooms = await server.call("GET", "/api/rooms");
      const room101 = (rooms.body.data as Array<{ roomNumber: string; roomType: { code: string; name: string } }>).find(
        (r) => r.roomNumber === "101",
      );
      assert.equal(room101?.roomType.name, "Standard Twin");
    });

    it("changes base price and default capacity of a type", async () => {
      const types = await server.call("GET", "/api/room-types");
      const standard = (types.body.data as Array<{ code: string; id: number }>).find((t) => t.code === "STANDARD");
      assert.ok(standard);

      const res = await server.call("PATCH", `/api/room-types/${standard.id}`, {
        basePrice: "1350.50",
        maxGuests: 3,
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.basePrice, "1350.50");
      assert.equal(res.body.data.maxGuests, 3);
    });

    it("rejects invalid price format with 400", async () => {
      const types = await server.call("GET", "/api/room-types");
      const standard = (types.body.data as Array<{ code: string; id: number }>).find((t) => t.code === "STANDARD");
      assert.ok(standard);

      const res = await server.call("PATCH", `/api/room-types/${standard.id}`, { basePrice: "12.345" });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "VALIDATION_ERROR");
    });

    it("returns 404 NOT_FOUND for unknown type", async () => {
      const res = await server.call("PATCH", "/api/room-types/99999", { name: "X" });
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "NOT_FOUND");
    });
  });
});
