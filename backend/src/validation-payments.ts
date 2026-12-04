import { z } from "zod";
import { decimalString, isoDate, positiveId } from "./validation";

export const paymentMethods = ["CASH", "CARD", "TRANSFER"] as const;

export const createPaymentBody = z.object({
  reservationId: z.number().int().positive(),
  // ADR-020: positive decimal string with at most 2 fraction digits; "0.00" fails the refine.
  amount: decimalString.refine((value) => Number(value) > 0, "amount must be greater than 0."),
  method: z.enum(paymentMethods).default("CASH"),
});

export const listPaymentsQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  reservationId: positiveId.optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

export const accountingSummaryQuery = z.object({ from: isoDate, to: isoDate });

export const accountingDueQuery = z.object({ date: isoDate });
