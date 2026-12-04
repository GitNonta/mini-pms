import { fail } from "./api-error";

const DECIMAL_MONEY = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

/** แปลง Prisma Decimal หรือสตริงทศนิยม ("1800.00") เป็นจำนวนสตางค์เต็ม โดยไม่ใช้คณิตศาสตร์จุดลอยตัว */
export function toSatang(value: unknown): bigint {
  const raw =
    value !== null &&
    typeof value === "object" &&
    "toFixed" in value &&
    typeof (value as { toFixed: unknown }).toFixed === "function"
      ? (value as { toFixed: (digits: number) => string }).toFixed(2)
      : String(value);

  const match = DECIMAL_MONEY.exec(raw.trim());
  if (!match) {
    throw new Error(`Invalid decimal money value: ${raw}`);
  }
  const [, sign, whole, frac = ""] = match;
  const satang = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return sign === "-" ? -satang : satang;
}

/** จัดรูปแบบจำนวนสตางค์เต็มเป็นสตริงทศนิยม เช่น "1800.00" (ADR-004) */
export function formatSatang(satang: bigint): string {
  const isNegative = satang < 0n;
  const abs = isNegative ? -satang : satang;
  const whole = abs / 100n;
  const rem = abs % 100n;
  const formatted = `${whole.toString()}.${rem.toString().padStart(2, "0")}`;
  return isNegative ? `-${formatted}` : formatted;
}

/** 409 RECEIPT_NUMBER_CONFLICT (ADR-020) เมื่อดัชนี unique ของใบเสร็จชนกัน */
export function receiptConflictError(receiptNo: string): never {
  fail(409, "RECEIPT_NUMBER_CONFLICT", `Receipt number ${receiptNo} is already used.`, {
    receiptNo,
  });
}
