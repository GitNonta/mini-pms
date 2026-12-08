import "dotenv/config";
import type { Express } from "express";
import type { Server } from "node:http";
import type { PrismaClient } from "../../src/generated/prisma/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JsonBody = any;

export interface TestRuntime {
  app: Express;
  prisma: PrismaClient;
}

export interface TestResponse {
  status: number;
  body: JsonBody;
  headers: Headers;
}

export type ApiCall = (
  method: string,
  path: string,
  body?: unknown,
) => Promise<TestResponse>;

export interface TestServer {
  baseUrl: string;
  call: ApiCall;
  postRaw: (
    path: string,
    rawBody: string | Uint8Array,
    contentType: string,
  ) => Promise<TestResponse>;
  postForm: (path: string, formData: FormData) => Promise<TestResponse>;
  close: () => Promise<void>;
}

export interface TestRoom {
  id: number;
  roomNumber: string;
  roomType: {
    code: string;
    name: string;
  };
  basePrice: string;
  maxGuests: number;
  isActive: boolean;
  operationalStatus: string;
  housekeepingStatus: string;
}

const SEED_ROOM_TYPES = [
  { code: "STANDARD", name: "Standard", basePrice: "1200.00", maxGuests: 2, from: 101, to: 118 },
  { code: "DELUXE", name: "Deluxe", basePrice: "1800.00", maxGuests: 3, from: 201, to: 210 },
  { code: "SUITE", name: "Suite", basePrice: "3500.00", maxGuests: 4, from: 301, to: 302 },
] as const;

const SEED_OTA_CHANNELS = [
  { code: "AGODA", name: "Agoda", enabled: false },
  { code: "BOOKING_COM", name: "Booking.com", enabled: false },
] as const;

function resolveAndAssertTestDatabaseUrl(): string {
  const rawUrl =
    process.env.TEST_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();

  if (!rawUrl) {
    throw new Error(
      "Missing test database URL. Set TEST_DATABASE_URL (or DATABASE_URL) pointing to a database whose name ends with \"_test\".",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      "Invalid test database URL. Expected a valid PostgreSQL connection URL whose database name ends with \"_test\".",
    );
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+|\/+$/g, ""));
  if (!dbName || !dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run tests against non-test database "${dbName || "<empty>"}". Database name must end with "_test".`,
    );
  }

  process.env.DATABASE_URL = rawUrl;
  return rawUrl;
}

// Enforce the safety guard immediately before any app/db code can be loaded.
resolveAndAssertTestDatabaseUrl();

async function assertActiveDatabaseIsTest(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{ db: string | null }>>`
    SELECT current_database() AS db
  `;
  const activeDb = rows[0]?.db ?? "";
  if (!activeDb || !activeDb.endsWith("_test")) {
    throw new Error(
      `Refusing to operate on non-test database "${activeDb || "<unknown>"}". Active database name must end with "_test".`,
    );
  }
}

let runtimePromise: Promise<TestRuntime> | null = null;

export function getTestRuntime(): Promise<TestRuntime> {
  if (!runtimePromise) {
    runtimePromise = (async (): Promise<TestRuntime> => {
      resolveAndAssertTestDatabaseUrl();
      const [{ prisma }, { app }] = await Promise.all([
        import("../../src/db"),
        import("../../src/app"),
      ]);
      await assertActiveDatabaseIsTest(prisma);
      return { app, prisma };
    })().catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

export async function resetAndSeed(): Promise<void> {
  const { prisma } = await getTestRuntime();
  await assertActiveDatabaseIsTest(prisma);

  await prisma.$executeRawUnsafe(
    "TRUNCATE TABLE ota_sync_logs, ota_room_mappings, ota_channels, import_batch_rows, reservations, import_batches, housekeeping_logs, guests, rooms, room_types, payments, receipt_counters, room_holds RESTART IDENTITY CASCADE",
  );

  for (const type of SEED_ROOM_TYPES) {
    const roomType = await prisma.roomType.create({
      data: {
        code: type.code,
        name: type.name,
        basePrice: type.basePrice,
        maxGuests: type.maxGuests,
      },
    });

    const rooms: Array<{
      roomNumber: string;
      roomTypeId: number;
      maxGuests: number;
      isActive: boolean;
      operationalStatus: string;
      housekeepingStatus: string;
    }> = [];

    for (let n = type.from; n <= type.to; n++) {
      rooms.push({
        roomNumber: String(n),
        roomTypeId: roomType.id,
        maxGuests: type.maxGuests,
        isActive: true,
        operationalStatus: "ACTIVE",
        housekeepingStatus: "CLEAN",
      });
    }

    await prisma.room.createMany({ data: rooms });
  }

  await prisma.otaChannel.createMany({
    data: SEED_OTA_CHANNELS.map((channel) => ({
      code: channel.code,
      name: channel.name,
      enabled: channel.enabled,
    })),
  });
}

function buildUrl(baseUrl: string, path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

async function parseResponse(response: Response): Promise<TestResponse> {
  const text = await response.text();
  let body: JsonBody = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return {
    status: response.status,
    body,
    headers: response.headers,
  };
}

function closeServer(server: Server): Promise<void> {
  if (!server.listening) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
    server.closeIdleConnections?.();
  });
}

export async function startTestServer(): Promise<TestServer> {
  const { app } = await getTestRuntime();
  const server = app.listen(0, "127.0.0.1");

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    await closeServer(server);
    throw new Error("Unable to determine ephemeral test server port.");
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;

  const call: ApiCall = async (method, path, body) => {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { "content-type": "application/json" };
      init.body = JSON.stringify(body);
    }
    const response = await fetch(buildUrl(baseUrl, path), init);
    return parseResponse(response);
  };

  const postRaw = async (
    path: string,
    rawBody: string | Uint8Array,
    contentType: string,
  ): Promise<TestResponse> => {
    const body: RequestInit["body"] =
      typeof rawBody === "string" ? rawBody : new Uint8Array(rawBody);
    const response = await fetch(buildUrl(baseUrl, path), {
      method: "POST",
      headers: { "content-type": contentType },
      body,
    });
    return parseResponse(response);
  };

  const postForm = async (
    path: string,
    formData: FormData,
  ): Promise<TestResponse> => {
    const response = await fetch(buildUrl(baseUrl, path), {
      method: "POST",
      body: formData,
    });
    return parseResponse(response);
  };

  return {
    baseUrl,
    call,
    postRaw,
    postForm,
    close: () => closeServer(server),
  };
}

export async function disconnectTestDb(): Promise<void> {
  if (!runtimePromise) {
    return;
  }
  const { prisma } = await runtimePromise;
  await prisma.$disconnect();
}

export async function findRoomByNumber(
  call: ApiCall,
  roomNumber: string,
): Promise<TestRoom> {
  const response = await call("GET", "/api/rooms");
  if (response.status !== 200 || !Array.isArray(response.body?.data)) {
    throw new Error(
      `Failed to fetch rooms via GET /api/rooms (status ${response.status}): ${JSON.stringify(response.body)}`,
    );
  }
  const room = (response.body.data as TestRoom[]).find(
    (item) => item.roomNumber === roomNumber,
  );
  if (!room) {
    throw new Error(`Room "${roomNumber}" not found in GET /api/rooms response.`);
  }
  return room;
}
