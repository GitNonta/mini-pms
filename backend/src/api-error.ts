import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

/** รูปแบบข้อผิดพลาดเดียวสำหรับทุก endpoint (API_CONTRACT.md §1) */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function fail(status: number, code: string, message: string, details?: unknown): never {
  throw new ApiError(status, code, message, details);
}

export function requestId(_req: Request, res: Response, next: NextFunction): void {
  res.locals.requestId = `req_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  next();
}

/** การละเมิด exclusion constraint ของ PostgreSQL มาในรูป SQLSTATE 23P01 */
export function isOverlapViolation(error: unknown): boolean {
  const candidate = error as { meta?: { code?: string }; message?: string } | null;
  if (candidate?.meta?.code === "23P01") return true;
  return /23P01|reservations_no_overlap/.test(candidate?.message ?? "");
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2002";
}

export { isUniqueViolation };

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: { code: "NOT_FOUND", message: "Route not found." },
    requestId: res.locals.requestId,
  });
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestIdValue =
    typeof res.locals.requestId === "string" ? res.locals.requestId : "req_unknown";

  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
      requestId: requestIdValue,
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      requestId: requestIdValue,
    });
    return;
  }

  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Request body is not valid JSON." },
      requestId: requestIdValue,
    });
    return;
  }

  const multerError = error as { name?: string; code?: string } | null;
  if (multerError?.name === "MulterError") {
    if (multerError.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: { code: "FILE_TOO_LARGE", message: "Uploaded CSV exceeds the 2 MB limit." },
        requestId: requestIdValue,
      });
      return;
    }
    res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Upload could not be read." },
      requestId: requestIdValue,
    });
    return;
  }

  console.error("[api] unhandled error", error);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Unexpected server error." },
    requestId: requestIdValue,
  });
}
