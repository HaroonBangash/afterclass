/** Display helpers that behave identically on the server, in browsers and in React Native (Hermes). */

export function formatDateTime(iso: string | Date, timeZone: string, locale = "en-GB"): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(date);
}

export function formatDate(iso: string | Date, timeZone = "UTC", locale = "en-GB"): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone }).format(date);
}

/** "3 minutes ago", "in 2 days". `now` is injectable so rendering can stay deterministic. */
export function formatRelative(iso: string | Date, now: Date): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);
  const units: Array<[number, string]> = [
    [60, "second"],
    [3600, "minute"],
    [86_400, "hour"],
    [604_800, "day"],
    [2_629_800, "week"],
    [31_557_600, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];
  const divisors = [1, 60, 3600, 86_400, 604_800, 2_629_800, 31_557_600];
  if (abs < 45) return "just now";
  for (let i = 0; i < units.length; i += 1) {
    const [limit, name] = units[i]!;
    if (abs < limit) {
      const value = Math.max(1, Math.round(abs / divisors[i]!));
      const label = `${value} ${name}${value === 1 ? "" : "s"}`;
      return diffSeconds < 0 ? `${label} ago` : `in ${label}`;
    }
  }
  return formatDate(date);
}

export function minutesToClock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]![0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]![0] ?? "") : "";
  return (first + last).toUpperCase();
}
