import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "@afterclass/core";
import { isUuid } from "./format";

/**
 * Loads a record for a page. Anything the member is not allowed to see — or
 * that does not exist — becomes the same 404, so identifiers reveal nothing.
 */
export async function loadOr404<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AppError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
}

/** Route params are untrusted: a malformed id is a 404, never a database error. */
export function uuidOr404(value: string | undefined): string {
  if (!isUuid(value)) notFound();
  return value;
}

/**
 * For pages that should still render when one section is not available to
 * this member's role (for example a viewer who cannot see invoices).
 */
export async function tryLoad<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AppError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) return null;
    throw error;
  }
}
