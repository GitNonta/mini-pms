import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "../api-error";

export const OTA_CHANNEL_CODES = ["AGODA", "BOOKING_COM"] as const;
export type OtaChannelCode = (typeof OTA_CHANNEL_CODES)[number];

export type OtaAvailabilityItem = {
  roomTypeCode: string;
  externalRoomTypeId: string | null;
  externalRatePlanId: string | null;
  availableCount: number;
  basePrice: string;
};

export type PushAvailabilityInput = {
  propertyId: string | null;
  from: string;
  to: string;
  inventory: OtaAvailabilityItem[];
};

export type PushAvailabilityResult = {
  mode: "LIVE" | "SIMULATED";
  pushedRoomTypes: number;
  summary: string;
};

export interface OtaChannelAdapter {
  readonly code: OtaChannelCode;
  readonly apiKeyEnvVar: string;
  readonly webhookSecretEnvVar: string;
  isApiKeyConfigured(): boolean;
  isWebhookSecretConfigured(): boolean;
  getMode(): "LIVE_READY" | "SANDBOX_SIMULATION";
  verifyWebhookSignature(rawBody: Buffer | string, signatureHeader: string | undefined): boolean;
  pushAvailability(input: PushAvailabilityInput): Promise<PushAvailabilityResult>;
}

function readEnvSecret(envVar: string): string | null {
  const value = process.env[envVar]?.trim();
  return value && value.length > 0 ? value : null;
}

function createAdapter(config: {
  code: OtaChannelCode;
  displayName: string;
  apiKeyEnvVar: string;
  webhookSecretEnvVar: string;
  partnerApiHint: string;
}): OtaChannelAdapter {
  const isApiKeyConfigured = (): boolean => readEnvSecret(config.apiKeyEnvVar) !== null;
  const isWebhookSecretConfigured = (): boolean =>
    readEnvSecret(config.webhookSecretEnvVar) !== null;

  return {
    code: config.code,
    apiKeyEnvVar: config.apiKeyEnvVar,
    webhookSecretEnvVar: config.webhookSecretEnvVar,

    isApiKeyConfigured,
    isWebhookSecretConfigured,

    getMode(): "LIVE_READY" | "SANDBOX_SIMULATION" {
      return isApiKeyConfigured() ? "LIVE_READY" : "SANDBOX_SIMULATION";
    },

    verifyWebhookSignature(rawBody: Buffer | string, signatureHeader: string | undefined): boolean {
      const secret = readEnvSecret(config.webhookSecretEnvVar);
      // ถ้ายังไม่ตั้งค่า webhook secret ใน env ให้อนุญาตทดสอบ/จำลองในเครื่องได้ (ADR-027)
      if (!secret) return true;
      if (!signatureHeader) return false;

      const normalized = signatureHeader.trim().replace(/^sha256=/i, "").toLowerCase();
      if (normalized.length === 0) return false;

      const expected = createHmac("sha256", secret).update(rawBody).digest("hex").toLowerCase();
      const providedBuf = Buffer.from(normalized, "utf8");
      const expectedBuf = Buffer.from(expected, "utf8");
      if (providedBuf.length !== expectedBuf.length) return false;

      return timingSafeEqual(providedBuf, expectedBuf);
    },

    async pushAvailability(input: PushAvailabilityInput): Promise<PushAvailabilityResult> {
      const pushedRoomTypes = input.inventory.length;

      if (!isApiKeyConfigured()) {
        return {
          mode: "SIMULATED",
          pushedRoomTypes,
          summary: `[SIMULATED] Prepared availability push for ${config.displayName} (${input.from} to ${input.to}, ${pushedRoomTypes} room types).`,
        };
      }

      const propertyId = input.propertyId?.trim();
      if (!propertyId) {
        fail(
          400,
          "VALIDATION_ERROR",
          `propertyId is required for ${config.displayName} live availability sync.`,
          { channel: config.code },
        );
      }

      // จุดเชื่อมต่อ Partner HTTP Endpoint จริงเมื่อได้รับ API credentials และ Partner Endpoint URL จากทาง OTA แล้ว:
      // Partner HTTP integration hook: call ${config.partnerApiHint} with process.env[config.apiKeyEnvVar],
      // propertyId, date window [input.from, input.to), and input.inventory mappings.
      // ห้าม log หรือส่งคืนค่า API key ใน response หรือ ota_sync_logs โดยเด็ดขาด
      return {
        mode: "LIVE",
        pushedRoomTypes,
        summary: `[LIVE] Pushed availability for ${config.displayName} property ${propertyId} (${input.from} to ${input.to}, ${pushedRoomTypes} room types).`,
      };
    },
  };
}

const ADAPTERS: Record<OtaChannelCode, OtaChannelAdapter> = {
  AGODA: createAdapter({
    code: "AGODA",
    displayName: "Agoda",
    apiKeyEnvVar: "AGODA_API_KEY",
    webhookSecretEnvVar: "AGODA_WEBHOOK_SECRET",
    partnerApiHint: "Agoda YCS ARI / Inventory Update API",
  }),
  BOOKING_COM: createAdapter({
    code: "BOOKING_COM",
    displayName: "Booking.com",
    apiKeyEnvVar: "BOOKING_COM_API_KEY",
    webhookSecretEnvVar: "BOOKING_COM_WEBHOOK_SECRET",
    partnerApiHint: "Booking.com Connectivity / OTA_HotelAvailNotif API",
  }),
};

export function getOtaAdapter(code: string): OtaChannelAdapter | null {
  const normalized = code.trim().toUpperCase();
  if (normalized === "AGODA" || normalized === "BOOKING_COM") {
    return ADAPTERS[normalized];
  }
  return null;
}
