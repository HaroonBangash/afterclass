/**
 * Shared plumbing for server actions used with <ActionForm>.
 *
 * An action returns an `ActionState` instead of throwing, so the form can
 * show a summary, per-field messages and keep what the person typed.
 */
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { AppError, parseMajorToMinor } from "@afterclass/core";
import { z } from "zod";
import type { ActionState } from "./action-state";

export type { ActionState } from "./action-state";

export function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    // Never echo secrets back into the page.
    if (typeof value === "string" && !/password|code|token/i.test(key)) values[key] = value;
  }
  return values;
}

/**
 * Runs an action body and converts domain and validation errors into state.
 * Redirects and not-found signals pass straight through to Next.js.
 */
export async function run(formData: FormData | null, body: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    const result = await body();
    return result ?? { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    const values = formData ? formValues(formData) : undefined;
    if (error instanceof AppError) {
      return { ok: false, message: error.message, fields: error.fields, values };
    }
    if (error instanceof z.ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of error.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
      return { ok: false, message: "Please check the highlighted fields.", fields, values };
    }
    console.error("[action] unexpected error", error);
    return { ok: false, message: "Something went wrong on our side. Please try again.", values };
  }
}

/* Reading FormData */

export const str = (formData: FormData, key: string): string => {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
};
export const optional = (formData: FormData, key: string): string | undefined => str(formData, key) || undefined;
export const checked = (formData: FormData, key: string): boolean => formData.get(key) === "on" || formData.get(key) === "true";
export const int = (formData: FormData, key: string): number => Number.parseInt(str(formData, key), 10);
export const list = (formData: FormData, key: string): string[] =>
  formData.getAll(key).filter((v): v is string => typeof v === "string" && v.trim() !== "");

/** People type pounds; the system stores pence. Returns NaN for unparseable input so validation reports it. */
export const pounds = (formData: FormData, key: string): number => parseMajorToMinor(str(formData, key)) ?? Number.NaN;
