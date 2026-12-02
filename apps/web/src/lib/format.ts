import { formatDate, formatDateTime, formatMoney } from "@afterclass/core";

export const money = (minor: number | null | undefined, currency: string = "GBP"): string =>
  minor === null || minor === undefined ? "—" : formatMoney(minor, currency as "GBP");

export const dateTime = (iso: string | null | undefined, timeZone = "Europe/London"): string =>
  iso ? formatDateTime(iso, timeZone) : "—";

export const date = (iso: string | null | undefined, timeZone = "Europe/London"): string => (iso ? formatDate(iso, timeZone) : "—");

/** Query-string value as a single trimmed string. */
export function param(value: string | string[] | undefined): string | undefined {
  const single = Array.isArray(value) ? value[0] : value;
  const trimmed = single?.trim();
  return trimmed ? trimmed : undefined;
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export const pluralise = (count: number, singular: string, plural = `${singular}s`): string =>
  `${count} ${count === 1 ? singular : plural}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string | undefined): value is string => !!value && UUID.test(value);
