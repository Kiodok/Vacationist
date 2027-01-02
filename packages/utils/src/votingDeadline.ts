const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Splits a UTC ISO timestamp (`voting_closes_at`) into device-local
 * `YYYY-MM-DD` and `HH:mm` strings for `DateTimePickerField`.
 */
export function splitLocalDeadline(
  isoUtc: string | null | undefined,
): { date: string | null; time: string | null } {
  if (!isoUtc) return { date: null, time: null };
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return { date: null, time: null };
  return {
    date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
  };
}

/**
 * Combines device-local `YYYY-MM-DD` and optional `HH:mm` into a UTC ISO string.
 * When `date` is set without `time`, defaults to `23:59` local time.
 */
export function combineLocalDeadline(
  date: string | null | undefined,
  time: string | null | undefined,
): string | null {
  if (!date) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  let hour = 23;
  let minute = 59;
  if (time) {
    const timeMatch = /^(\d{2}):(\d{2})/.exec(time);
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
  }

  const local = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(local.getTime())) return null;
  // Reject silent calendar overflow (e.g. 2026-02-31 rolling into 2026-03-03).
  if (
    local.getFullYear() !== year ||
    local.getMonth() !== month - 1 ||
    local.getDate() !== day ||
    local.getHours() !== hour ||
    local.getMinutes() !== minute
  ) {
    return null;
  }
  return local.toISOString();
}

export function isDeadlinePassed(
  isoUtc: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!isoUtc) return false;
  const target = new Date(isoUtc).getTime();
  if (Number.isNaN(target)) return false;
  return target <= nowMs;
}

export function isDeadlineClosingSoon(
  isoUtc: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!isoUtc) return false;
  const target = new Date(isoUtc).getTime();
  if (Number.isNaN(target)) return false;
  const remaining = target - nowMs;
  return remaining > 0 && remaining <= THREE_HOURS_MS;
}

export interface FormattedVotingDeadline {
  label: string;
  isUrgent: boolean;
  isPassed: boolean;
}

/**
 * Formats a voting deadline timestamp into a concise, localized badge label.
 */
export function formatVotingDeadline(
  isoUtc: string,
  locale: string = 'en',
  nowMs: number = Date.now(),
): FormattedVotingDeadline {
  const lang = locale.startsWith('de') ? 'de' : 'en';
  const target = new Date(isoUtc);
  const targetMs = target.getTime();
  if (Number.isNaN(targetMs)) {
    return { label: isoUtc, isUrgent: false, isPassed: false };
  }

  const remaining = targetMs - nowMs;
  if (remaining <= 0) {
    return {
      label: lang === 'de' ? 'Schließt gleich' : 'Closing soon',
      isUrgent: true,
      isPassed: true,
    };
  }

  const isUrgent = remaining <= THREE_HOURS_MS;

  if (remaining < TWENTY_FOUR_HOURS_MS) {
    const totalMinutes = Math.max(1, Math.ceil(remaining / 60_000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (lang === 'de') {
      if (hours === 0) return { label: `Endet in ${minutes} Min.`, isUrgent, isPassed: false };
      if (minutes === 0) return { label: `Endet in ${hours} Std.`, isUrgent, isPassed: false };
      return { label: `Endet in ${hours} Std. ${minutes} Min.`, isUrgent, isPassed: false };
    }

    if (hours === 0) return { label: `Closes in ${minutes}m`, isUrgent, isPassed: false };
    if (minutes === 0) return { label: `Closes in ${hours}h`, isUrgent, isPassed: false };
    return { label: `Closes in ${hours}h ${minutes}m`, isUrgent, isPassed: false };
  }

  const intlLocale = lang === 'de' ? 'de-DE' : 'en-US';
  const datePart = target.toLocaleDateString(intlLocale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const timePart = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;

  return {
    label: lang === 'de' ? `Endet ${datePart} · ${timePart}` : `Closes ${datePart} · ${timePart}`,
    isUrgent,
    isPassed: false,
  };
}
