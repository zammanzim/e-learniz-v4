import { ENV } from './env';

export interface WibParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 1 = Senin .. 7 = Minggu
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function getNowWibParts(date = new Date()): WibParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: ENV.TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  let hour = Number(map.hour || '0');
  if (hour === 24) hour = 0;

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute || '0'),
    weekday: WEEKDAY_MAP[map.weekday] || 1,
  };
}

/**
 * Penentuan hari efektif Daily Card khas E-Learniz:
 * - Setelah pukul 15:00 WIB pada hari kerja -> otomatis tampilkan jadwal besok.
 * - Sabtu (setelah 15:00) atau Minggu -> tampilkan jadwal Senin.
 */
export function getEffectiveScheduleTarget(now = new Date()): {
  weekday: number;
  isTomorrowPreview: boolean;
  actualWeekday: number;
  currentMinutes: number;
} {
  const wib = getNowWibParts(now);
  const currentMinutes = wib.hour * 60 + wib.minute;
  const afterSchool = wib.hour >= 15;

  if (wib.weekday === 7) {
    return { weekday: 1, isTomorrowPreview: true, actualWeekday: wib.weekday, currentMinutes };
  }
  if (wib.weekday === 6 && afterSchool) {
    return { weekday: 1, isTomorrowPreview: true, actualWeekday: wib.weekday, currentMinutes };
  }
  if (afterSchool) {
    const nextDay = wib.weekday === 7 ? 1 : wib.weekday + 1;
    return {
      weekday: nextDay === 6 || nextDay === 7 ? 1 : nextDay,
      isTomorrowPreview: true,
      actualWeekday: wib.weekday,
      currentMinutes,
    };
  }

  return {
    weekday: wib.weekday,
    isTomorrowPreview: false,
    actualWeekday: wib.weekday,
    currentMinutes,
  };
}

export function parseTimeMinutes(hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function isPeriodActiveNow(
  timeStart: string,
  timeEnd: string,
  selectedWeekday: number,
  now = new Date(),
): boolean {
  const wib = getNowWibParts(now);
  if (wib.weekday !== selectedWeekday) return false;
  const start = parseTimeMinutes(timeStart);
  const end = parseTimeMinutes(timeEnd);
  if (start === null) return false;
  const current = wib.hour * 60 + wib.minute;
  if (end !== null && end > start) {
    return current >= start && current < end;
  }
  return current >= start && current < start + 45;
}

export function getGreetingKey(now = new Date()): 'morning' | 'afternoon' | 'evening' | 'night' {
  const { hour } = getNowWibParts(now);
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 15) return 'afternoon';
  if (hour >= 15 && hour < 18) return 'evening';
  return 'night';
}

export function formatWibDateTime(iso: string | null | undefined, locale: 'id' | 'en' = 'id'): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const datePart = new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    timeZone: ENV.TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
  const p = getNowWibParts(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${datePart}, ${pad(p.hour)}:${pad(p.minute)} WIB`;
}

export function formatWibLiveHeader(date = new Date(), locale: 'id' | 'en' = 'id'): {
  hhmm: string;
  seconds: string;
  dateLabel: string;
  weekday: number;
} {
  const p = getNowWibParts(date);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateLabel = new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    timeZone: ENV.TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);

  return {
    hhmm: `${pad(p.hour)}:${pad(p.minute)}`,
    seconds: pad(date.getSeconds()),
    dateLabel,
    weekday: p.weekday,
  };
}

export function formatRelativeWibTime(
  iso: string | null | undefined,
  locale: 'id' | 'en' = 'id',
): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return locale === 'id' ? 'Baru saja' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return locale === 'id' ? `${diffMin} mnt lalu` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return locale === 'id' ? `${diffHr} jam lalu` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return locale === 'id' ? 'Kemarin' : 'Yesterday';
  if (diffDay < 7) return locale === 'id' ? `${diffDay} hari lalu` : `${diffDay}d ago`;
  return '';
}

export function formatDurationCompact(minutes: number | null, locale: 'id' | 'en' = 'id'): string {
  if (!minutes || minutes <= 0) return '';
  if (minutes < 60) return locale === 'id' ? `${minutes} mnt` : `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (rem === 0) return locale === 'id' ? `${h} jam` : `${h}h`;
  return locale === 'id' ? `${h}j ${rem}m` : `${h}h ${rem}m`;
}

export type PeriodTimeState = 'past' | 'active' | 'upcoming' | 'other_day';

export function getPeriodTimeMeta(
  timeStart: string,
  timeEnd: string,
  selectedWeekday: number,
  now = new Date(),
): {
  state: PeriodTimeState;
  startMinutes: number | null;
  endMinutes: number | null;
  durationMinutes: number | null;
  progressPercent: number;
  remainingMinutes: number | null;
  startsInMinutes: number | null;
} {
  const start = parseTimeMinutes(timeStart);
  const end = parseTimeMinutes(timeEnd);
  const durationMinutes = start !== null && end !== null && end > start ? end - start : null;
  const wib = getNowWibParts(now);

  if (wib.weekday !== selectedWeekday || start === null) {
    return {
      state: 'other_day',
      startMinutes: start,
      endMinutes: end,
      durationMinutes,
      progressPercent: 0,
      remainingMinutes: null,
      startsInMinutes: null,
    };
  }

  const current = wib.hour * 60 + wib.minute;
  const effectiveEnd = end !== null && end > start ? end : start + 45;

  if (current >= effectiveEnd) {
    return {
      state: 'past',
      startMinutes: start,
      endMinutes: end,
      durationMinutes,
      progressPercent: 100,
      remainingMinutes: 0,
      startsInMinutes: null,
    };
  }

  if (current >= start && current < effectiveEnd) {
    const total = Math.max(1, effectiveEnd - start);
    const elapsed = current - start;
    return {
      state: 'active',
      startMinutes: start,
      endMinutes: end,
      durationMinutes,
      progressPercent: Math.min(100, Math.max(4, Math.round((elapsed / total) * 100))),
      remainingMinutes: Math.max(1, effectiveEnd - current),
      startsInMinutes: 0,
    };
  }

  return {
    state: 'upcoming',
    startMinutes: start,
    endMinutes: end,
    durationMinutes,
    progressPercent: 0,
    remainingMinutes: null,
    startsInMinutes: start - current,
  };
}

export function formatWibTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: ENV.TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

export function toWibDatetimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = getNowWibParts(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function fromWibDatetimeLocalInput(localVal: string): string | null {
  const clean = localVal.trim();
  if (!clean) return null;
  const isoWithOffset = clean.length === 16 ? `${clean}:00+07:00` : `${clean}+07:00`;
  const parsed = new Date(isoWithOffset);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export type DeadlineUrgency = 'none' | 'overdue' | 'soon' | 'upcoming';

export function getDeadlineStatus(
  dueIso: string | null | undefined,
  isDone: boolean,
  locale: 'id' | 'en' = 'id',
): { urgency: DeadlineUrgency; label: string } {
  if (!dueIso) return { urgency: 'none', label: '' };
  const due = new Date(dueIso).getTime();
  if (Number.isNaN(due)) return { urgency: 'none', label: '' };

  if (isDone) {
    return {
      urgency: 'none',
      label: formatWibDateTime(dueIso, locale),
    };
  }

  const diffMs = due - Date.now();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffHours / 24);

  if (diffMs < 0) {
    return {
      urgency: 'overdue',
      label: locale === 'id' ? 'Lewat batas waktu' : 'Overdue',
    };
  }
  if (diffHours < 24) {
    return {
      urgency: 'soon',
      label:
        diffHours <= 1
          ? locale === 'id'
            ? '< 1 jam lagi'
            : '< 1h left'
          : locale === 'id'
            ? `${diffHours} jam lagi`
            : `${diffHours}h left`,
    };
  }
  if (diffDays <= 2) {
    return {
      urgency: 'soon',
      label: locale === 'id' ? `${diffDays} hari lagi` : `${diffDays}d left`,
    };
  }
  return {
    urgency: 'upcoming',
    label: formatWibDateTime(dueIso, locale),
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
