/**
 * Zod validation schemas และตัวจัดรูปแบบข้อมูล (serializer/formatter) สำหรับ OTA API
 * รวม schema ของ request body/query และ helper แปลงข้อมูลช่องทางกับ sync log เป็นรูปแบบ response
 */
import { z } from "zod";
import { OTA_CHANNEL_CODES, type OtaChannelAdapter, type OtaChannelCode } from "./adapter";
import { isoDate } from "../validation";

export const DEFAULT_SYNC_WINDOW_DAYS = 30;

export const patchChannelBody = z.object({
  enabled: z.boolean().optional(),
  propertyId: z.string().trim().max(100).nullish(),
  roomMappings: z
    .array(
      z.object({
        roomTypeId: z.number().int().positive(),
        externalRoomTypeId: z.string().trim().max(100),
        externalRatePlanId: z.string().trim().max(100).nullish(),
      }),
    )
    .optional(),
});

export const availabilityRangeQuery = z.object({
  from: isoDate,
  to: isoDate,
});

export const syncChannelBody = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .optional();

export const webhookBookingCreatedBody = z
  .object({
    event: z.literal("BOOKING_CREATED"),
    externalBookingId: z.string().trim().min(1).max(100),
    guestName: z.string().trim().min(1).max(200),
    checkIn: isoDate,
    checkOut: isoDate,
    guestCount: z.coerce.number().int().positive().default(1),
    phone: z.string().trim().max(50).nullish(),
    email: z.string().trim().max(200).nullish(),
    notes: z.string().max(4000).nullish(),
    roomId: z.number().int().positive().optional(),
    externalRoomTypeId: z.string().trim().min(1).max(100).optional(),
    roomTypeCode: z.string().trim().min(1).max(20).optional(),
  })
  .refine(
    (body) =>
      body.roomId !== undefined ||
      body.externalRoomTypeId !== undefined ||
      body.roomTypeCode !== undefined,
    "Provide one of roomId, externalRoomTypeId, or roomTypeCode.",
  );

export const webhookBookingCancelledBody = z.object({
  event: z.literal("BOOKING_CANCELLED"),
  externalBookingId: z.string().trim().min(1).max(100),
});

export const webhookBody = z.discriminatedUnion("event", [
  webhookBookingCreatedBody,
  webhookBookingCancelledBody,
]);

export const logsQuery = z.object({
  channel: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(OTA_CHANNEL_CODES))
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type PatchChannelInput = z.infer<typeof patchChannelBody>;
export type WebhookBookingCreatedInput = z.infer<typeof webhookBookingCreatedBody>;
export type WebhookBookingCancelledInput = z.infer<typeof webhookBookingCancelledBody>;
export type WebhookEventInput = z.infer<typeof webhookBody>;

export interface OtaChannelMappingRecord {
  roomTypeId: number;
  externalRoomTypeId: string;
  externalRatePlanId: string | null;
}

export interface OtaChannelRecord {
  id: number;
  code: OtaChannelCode;
  name: string;
  enabled: boolean;
  propertyId: string | null;
  lastSyncAt: Date | null;
  lastSyncStatus: string;
  mappings: OtaChannelMappingRecord[];
}

export interface ResolvedOtaChannel {
  adapter: OtaChannelAdapter;
  channel: OtaChannelRecord;
}

export function formatChannelCard(
  channel: {
    id: number;
    code: string;
    name: string;
    enabled: boolean;
    propertyId: string | null;
    lastSyncAt: Date | null;
    lastSyncStatus: string;
    mappings: OtaChannelMappingRecord[];
  },
  adapter: OtaChannelAdapter,
  roomTypes: Array<{ id: number; code: string; name: string }>,
  reservationCount: number,
) {
  const mappingByRoomTypeId = new Map(channel.mappings.map((m) => [m.roomTypeId, m]));

  return {
    id: channel.id,
    code: channel.code,
    name: channel.name,
    enabled: channel.enabled,
    propertyId: channel.propertyId,
    apiKeyConfigured: adapter.isApiKeyConfigured(),
    webhookSecretConfigured: adapter.isWebhookSecretConfigured(),
    mode: adapter.getMode(),
    apiKeyEnvVar: adapter.apiKeyEnvVar,
    webhookSecretEnvVar: adapter.webhookSecretEnvVar,
    lastSyncAt: channel.lastSyncAt ? channel.lastSyncAt.toISOString() : null,
    lastSyncStatus: channel.lastSyncStatus,
    reservationCount,
    roomMappings: roomTypes.map((rt) => {
      const mapping = mappingByRoomTypeId.get(rt.id);
      return {
        roomTypeId: rt.id,
        roomTypeCode: rt.code,
        roomTypeName: rt.name,
        externalRoomTypeId: mapping?.externalRoomTypeId ?? "",
        externalRatePlanId: mapping?.externalRatePlanId ?? null,
      };
    }),
  };
}

export function formatSyncLog(log: {
  id: number;
  channel: { code: string; name: string };
  direction: string;
  status: string;
  externalBookingId: string | null;
  reservationId: number | null;
  summary: string;
  errorCode: string | null;
  payload: unknown;
  createdAt: Date;
}) {
  return {
    id: log.id,
    channelCode: log.channel.code,
    channelName: log.channel.name,
    direction: log.direction,
    status: log.status,
    externalBookingId: log.externalBookingId,
    reservationId: log.reservationId,
    summary: log.summary,
    errorCode: log.errorCode,
    payload: log.payload,
    createdAt: log.createdAt.toISOString(),
  };
}
