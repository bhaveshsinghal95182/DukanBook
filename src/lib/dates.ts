export const TIME_ZONE = "Asia/Kolkata";

const isoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayISO(now: Date = new Date()): string {
  return isoFormatter.format(now);
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/** Only allow real dates that are today or earlier (in shop time). */
export function isBusinessDate(value: string): boolean {
  return isISODate(value) && value <= todayISO();
}

function atNoon(value: string): Date {
  return new Date(`${value}T12:00:00+05:30`);
}

export function addDaysISO(value: string, days: number): string {
  const shifted = new Date(Date.parse(`${value}T00:00:00Z`) + days * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** "2026-11-13" → "2026-11" */
export function monthKeyOf(value: string): string {
  return value.slice(0, 7);
}

export function startOfMonthISO(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

export function nextMonthKey(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return date.toISOString().slice(0, 7);
}

export function previousMonthKey(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 2, 1));
  return date.toISOString().slice(0, 7);
}

export function formatWeekday(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    weekday: "long",
  }).format(atNoon(value));
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(atNoon(value));
}

export function formatShortDate(value: string): string {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(atNoon(value));

  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";

  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

export function formatDayNumber(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
  }).format(atNoon(value));
}

export function formatMonth(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    month: "long",
    year: "numeric",
  }).format(atNoon(value));
}

export function formatMonthShort(monthKey: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "short",
    year: "numeric",
  }).format(new Date(`${monthKey}-01T00:00:00Z`));
}

export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(typeof value === "string" ? new Date(value) : value);
}

/** "13 Nov, 8:42 pm" in shop time — used by the audit trail. */
export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(typeof value === "string" ? new Date(value) : value);
}
