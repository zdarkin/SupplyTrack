export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

export function getSafeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof UserFacingError && error.message.trim()) {
    return error.message.trim();
  }
  if (error !== undefined && error !== null) {
    console.error(error);
  }
  return fallback;
}

/** "1 unit", "5 units". Pass a plural when it is not just "s" added. */
export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatShortDate(
  dateIso: string | null | undefined,
  emptyLabel = "Not set"
): string {
  if (!dateIso || !dateIso.trim()) return emptyLabel;
  const trimmed = dateIso.trim();
  const datePart = trimmed.includes("T") ? trimmed.split("T")[0] : trimmed;
  const parts = datePart.split("-").map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      }).format(dt);
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat("en-PH", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(parsed);
  }
  return emptyLabel;
}

export function formatDateTimeLabel(
  iso: string | null | undefined,
  emptyLabel = "-"
): string {
  if (!iso || !iso.trim()) return emptyLabel;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return emptyLabel;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(dt);
}

export function formatTime12Hour(
  timeStr: string | null | undefined,
  emptyLabel = "-"
): string {
  if (!timeStr || !timeStr.trim()) return emptyLabel;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(timeStr.trim());
  if (!match) return timeStr.trim();
  const hours24 = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hours24) || hours24 < 0 || hours24 > 23) {
    return timeStr.trim();
  }
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${minutes} ${period}`;
}

export function formatOperatingHours(
  start: string | null | undefined,
  end: string | null | undefined
): string {
  return `${formatTime12Hour(start)} - ${formatTime12Hour(end)}`;
}
