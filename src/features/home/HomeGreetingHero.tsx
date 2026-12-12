import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  formatDurationCompact,
  getEffectiveScheduleTarget,
  getNowWibParts,
  getPeriodTimeMeta,
} from '@/lib/time-wib';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import type { DictKey } from '@/lib/i18n';
import type { ScheduleDay, SchedulePeriod, Subject } from '@/types/database';

type TimeSlot = 'pagi' | 'siang' | 'sore' | 'malam';

function getTimeSlot(date: Date): TimeSlot {
  const { hour } = getNowWibParts(date);
  if (hour >= 4 && hour < 11) return 'pagi';
  if (hour >= 11 && hour < 15) return 'siang';
  if (hour >= 15 && hour < 18) return 'sore';
  return 'malam';
}

function AtmosphericPhaseVisual({ slot }: { slot: TimeSlot }) {
  if (slot === 'pagi') {
    return (
      <svg viewBox="0 0 56 56" className="h-10 w-10 sm:h-12 sm:w-12 block" aria-hidden="true">
        <circle cx="28" cy="34" r="12" fill="#f59e0b" opacity="0.22" />
        <circle cx="28" cy="34" r="7.2" fill="#f59e0b" />
        <path
          d="M10 38h36"
          stroke="currentColor"
          strokeOpacity="0.3"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M28 13v5.5M16.5 19.5l3.4 3.4M39.5 19.5l-3.4 3.4"
          stroke="#f59e0b"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (slot === 'siang') {
    return (
      <svg viewBox="0 0 56 56" className="h-10 w-10 sm:h-12 sm:w-12 block" aria-hidden="true">
        <circle cx="28" cy="28" r="15" fill="var(--accent)" opacity="0.16" />
        <circle cx="28" cy="28" r="8" fill="var(--accent)" />
        <path
          d="M28 8v4.2M28 43.8V48M8 28h4.2M43.8 28H48M13.8 13.8l3 3M39.2 39.2l3 3M42.2 13.8l-3 3M16.8 39.2l-3 3"
          stroke="var(--accent)"
          strokeWidth="1.85"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (slot === 'sore') {
    return (
      <svg viewBox="0 0 56 56" className="h-10 w-10 sm:h-12 sm:w-12 block" aria-hidden="true">
        <circle cx="28" cy="34" r="13" fill="#f97316" opacity="0.2" />
        <path d="M18 36a10 10 0 0 1 20 0" fill="#f97316" />
        <path
          d="M9 38h38M15 43h26"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 56 56" className="h-10 w-10 sm:h-12 sm:w-12 block" aria-hidden="true">
      <circle cx="30" cy="28" r="16" fill="var(--accent)" opacity="0.15" />
      <path
        d="M34.5 17.8a10.6 10.6 0 1 0 7.6 17.9 9.1 9.1 0 0 1-7.6-17.9Z"
        fill="var(--accent)"
      />
      <circle cx="17" cy="18" r="1.7" fill="var(--accent)" opacity="0.8" />
      <circle cx="42" cy="16" r="1.3" fill="var(--accent)" opacity="0.55" />
      <circle cx="14.5" cy="31" r="1.1" fill="var(--accent)" opacity="0.45" />
    </svg>
  );
}

export function HomeGreetingHero() {
  const { activeClass, profile, guestName } = useAuth();
  const { t, prefs } = useTheme();
  const classId = activeClass?.id ?? null;

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Gunakan cache query yang sama persis dengan DailyCard & AppShell agar 0 request tambahan
  const { data: scheduleData, isLoading: isScheduleLoading } = useQuery({
    queryKey: ['daily-schedule', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [daysRes, periodsRes, subjectsRes] = await Promise.all([
        supabase.from('schedule_days').select('*').eq('class_id', classId!),
        supabase
          .from('schedule_periods')
          .select('*')
          .eq('class_id', classId!)
          .order('sort_order', { ascending: true }),
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true }),
      ]);

      return {
        days: (daysRes.data || []) as ScheduleDay[],
        periods: (periodsRes.data || []) as SchedulePeriod[],
        subjects: (subjectsRes.data || []) as Subject[],
      };
    },
  });

  const { data: pendingTasksCount = 0 } = useQuery({
    queryKey: ['pending-tasks-badge', classId, profile?.id],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data: tasks } = await supabase
        .from('assignments')
        .select('id')
        .eq('class_id', classId!);
      if (!tasks || tasks.length === 0) return 0;
      if (!profile) return tasks.length;
      const { data: doneRows } = await supabase
        .from('assignment_progress')
        .select('assignment_id')
        .eq('user_id', profile.id)
        .eq('is_done', true);
      const doneSet = new Set((doneRows || []).map((r) => r.assignment_id));
      return tasks.filter((item) => !doneSet.has(item.id)).length;
    },
  });

  const slot = getTimeSlot(now);
  const target = useMemo(() => getEffectiveScheduleTarget(now), [now]);
  const isLiteralTomorrow = (target.actualWeekday % 7) + 1 === target.weekday;
  const targetDayName = t(`day_${target.weekday}` as DictKey);

  const subjectsById = useMemo(() => {
    const map = new Map<number, Subject>();
    scheduleData?.subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [scheduleData?.subjects]);

  const targetDayInfo = useMemo(
    () => scheduleData?.days.find((d) => d.weekday === target.weekday) || null,
    [scheduleData?.days, target.weekday],
  );

  const targetLessons = useMemo(() => {
    const periods = (scheduleData?.periods || []).filter(
      (p) => p.weekday === target.weekday && p.kind === 'lesson',
    );
    return periods.map((period) => {
      const subject = period.subject_id ? subjectsById.get(period.subject_id) || null : null;
      const meta = getPeriodTimeMeta(period.time_start, period.time_end, target.weekday, now);
      return {
        period,
        subject,
        meta,
        title: subject?.name || period.custom_label || 'Pelajaran',
        color: subject?.color || '#3b82f6',
      };
    });
  }, [scheduleData?.periods, subjectsById, target.weekday, now]);

  // Gabungkan mapel yang sama (mis. terpisah jam istirahat) agar daftar "pelajaran apa aja" ringkas & tidak dobel
  const groupedLessons = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        subject: Subject | null;
        title: string;
        color: string;
        times: string[];
        isLive: boolean;
      }
    >();

    for (const item of targetLessons) {
      const key = item.subject ? `subj-${item.subject.id}` : `lbl-${item.title.toLowerCase()}`;
      const timeText = item.period.time_end
        ? `${item.period.time_start}–${item.period.time_end}`
        : item.period.time_start;
      const existing = map.get(key);
      if (existing) {
        if (timeText) existing.times.push(timeText);
        if (item.meta.state === 'active') existing.isLive = true;
      } else {
        map.set(key, {
          key,
          subject: item.subject,
          title: item.title,
          color: item.color,
          times: timeText ? [timeText] : [],
          isLive: item.meta.state === 'active',
        });
      }
    }

    return Array.from(map.values());
  }, [targetLessons]);

  const activeLesson = useMemo(
    () => targetLessons.find((item) => item.meta.state === 'active') || null,
    [targetLessons],
  );

  const displayName = useMemo(() => {
    const raw = profile?.nickname || profile?.full_name.split(/\s+/)[0] || guestName || 'Teman';
    return raw.trim() || 'Teman';
  }, [profile, guestName]);

  const hasLessons = targetLessons.length > 0;
  const isId = prefs.locale === 'id';

  const headlinePrefix = useMemo(() => {
    if (activeLesson) {
      return isId ? 'Tetap fokus belajar,' : 'Stay focused,';
    }
    if (slot === 'pagi') {
      return hasLessons
        ? isId
          ? 'Siap mulai hari,'
          : 'Ready for the day,'
        : isId
          ? 'Pagi yang santai,'
          : 'Take it easy today,';
    }
    if (slot === 'siang') {
      return hasLessons
        ? isId
          ? 'Tetap semangat siang ini,'
          : 'Keep going today,'
        : isId
          ? 'Selamat bersantai,'
          : 'Enjoy your afternoon,';
    }
    if (slot === 'sore') {
      return isId ? 'Waktunya rehat sore,' : 'Time to unwind,';
    }
    return target.isTomorrowPreview && hasLessons
      ? isId
        ? 'Jangan lupa siapin besok,'
        : 'Ready for tomorrow,'
      : isId
        ? 'Waktunya istirahat,'
        : 'Time to rest,';
  }, [activeLesson, slot, hasLessons, target.isTomorrowPreview, isId]);

  const lessonsHeading = useMemo(() => {
    if (!target.isTomorrowPreview) {
      return isId ? `Pelajaran Hari Ini (${targetDayName})` : `Today's Lessons (${targetDayName})`;
    }
    if (isLiteralTomorrow) {
      return isId ? `Pelajaran Besok (${targetDayName})` : `Tomorrow's Lessons (${targetDayName})`;
    }
    return isId ? `Pelajaran ${targetDayName}` : `${targetDayName}'s Lessons`;
  }, [target.isTomorrowPreview, isLiteralTomorrow, targetDayName, isId]);

  const dayContextLead = useMemo(() => {
    if (activeLesson) {
      const rem = formatDurationCompact(activeLesson.meta.remainingMinutes, prefs.locale);
      return {
        strong: isId ? 'Sedang berlangsung:' : 'Now:',
        detail: `${activeLesson.title}${rem ? ` (${isId ? 'sisa' : 'left'} ${rem})` : ''}`,
      };
    }
    const dayPrefix = !target.isTomorrowPreview
      ? isId
        ? `Hari ini (${targetDayName})`
        : `Today (${targetDayName})`
      : isLiteralTomorrow
        ? isId
          ? `Besok ${targetDayName}`
          : `Tomorrow (${targetDayName})`
        : targetDayName;

    const pieces: string[] = [];
    if (targetDayInfo?.activity) pieces.push(targetDayInfo.activity);
    if (targetDayInfo?.uniform) {
      pieces.push(`${isId ? 'Seragam' : 'Uniform'} ${targetDayInfo.uniform}`);
    }
    if (pieces.length === 0 && hasLessons) {
      const firstStart = targetLessons[0]?.period.time_start;
      if (firstStart) {
        pieces.push(isId ? `Mulai ${firstStart} WIB` : `Starts ${firstStart} WIB`);
      }
    }
    if (pieces.length === 0 && !hasLessons) {
      pieces.push(isId ? 'Tidak ada KBM terjadwal' : 'No classes scheduled');
    }

    return {
      strong: `${dayPrefix}:`,
      detail: pieces.join(' · '),
    };
  }, [
    activeLesson,
    target.isTomorrowPreview,
    isLiteralTomorrow,
    targetDayName,
    targetDayInfo,
    hasLessons,
    targetLessons,
    prefs.locale,
    isId,
  ]);

  const ctaElement = !profile ? (
    <Link
      to="/login"
      className="inline-flex items-center gap-1.5 rounded-xl bg-accent text-accent-fg hover:bg-accent-hover active:scale-[0.97] px-3 py-1.5 text-xs font-semibold shadow-xs transition-all"
    >
      <Sparkles className="h-3.5 w-3.5" />
      <span>{isId ? 'Masuk Akun Siswa' : 'Student Sign In'}</span>
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  ) : (
    <Link
      to="/materi"
      className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-canvas/85 hover:bg-bg-subtle hover:border-border-strong active:scale-[0.97] px-3 py-1.5 text-xs font-semibold text-fg-primary transition-all"
    >
      <BookOpen className="h-3.5 w-3.5 text-accent" />
      <span>{isId ? 'Buka Materi' : 'Browse Materials'}</span>
      <ArrowRight className="h-3.5 w-3.5 text-fg-muted" />
    </Link>
  );

  return (
    <section
      className={`elz-atmo-${slot} relative overflow-hidden rounded-2xl border border-border-line shadow-2xs`}
    >
      {/* Bagian Atas: Headline + Subline (kiri) dan Elemen Bulan/Fase Waktu FIX di atas kanan */}
      <div className="px-4 pt-4 pb-3.5 sm:px-6 sm:pt-5 sm:pb-4 space-y-3">
        <div className="flex items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <h1 className="text-[clamp(1.4rem,4.5vw,2.05rem)] font-extrabold leading-[1.15] tracking-[-0.025em] text-fg-primary">
              <span>{headlinePrefix} </span>
              <span className="text-accent">{displayName}</span>
              <span className="text-fg-muted">.</span>
            </h1>

            <p className="text-xs sm:text-[13.5px] text-fg-secondary leading-relaxed max-w-2xl">
              <span className="font-semibold text-fg-primary">{dayContextLead.strong}</span>{' '}
              <span>{dayContextLead.detail}</span>
              {pendingTasksCount > 0 && (
                <>
                  <span className="mx-1.5 text-fg-muted">·</span>
                  <Link
                    to="/tugas"
                    className="whitespace-nowrap font-bold text-accent underline decoration-accent/55 decoration-2 underline-offset-4 hover:text-accent-hover transition-colors"
                  >
                    {pendingTasksCount} {isId ? 'tugas aktif' : 'active tasks'}
                  </Link>
                </>
              )}
            </p>
          </div>

          {/* Kanan Atas: Elemen Fase Waktu selalu FIX di atas kanan (tidak turun di mobile) */}
          <div className="flex flex-col items-end gap-2.5 shrink-0">
            <div className="rounded-2xl border border-border-line/85 bg-bg-canvas/75 p-1.5 shadow-2xs flex items-center justify-center">
              <AtmosphericPhaseVisual slot={slot} />
            </div>
            <div className="hidden sm:block">{ctaElement}</div>
          </div>
        </div>

        {/* Tombol aksi di mobile rapi di bawah teks agar elemen bulan tetap fix di atas kanan */}
        <div className="sm:hidden">{ctaElement}</div>
      </div>

      {/* Strip Bawah: Daftar Mata Pelajaran pada Hari Tersebut */}
      <div className="border-t border-border-line/75 bg-bg-canvas/55 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fg-muted">
            <CalendarDays className="h-3.5 w-3.5 text-accent shrink-0" />
            <span>{lessonsHeading}</span>
          </div>
          {!isScheduleLoading && (
            <span className="text-[11px] font-semibold text-fg-muted">
              {hasLessons
                ? targetLessons.length > groupedLessons.length
                  ? `${groupedLessons.length} ${t('lessons_count_label')} · ${targetLessons.length} ${isId ? 'Sesi' : 'Sessions'}`
                  : `${groupedLessons.length} ${t('lessons_count_label')}`
                : isId
                  ? 'Hari Libur'
                  : 'Day Off'}
            </span>
          )}
        </div>

        {isScheduleLoading ? (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="h-8 w-28 rounded-xl elz-skel" />
            <div className="h-8 w-32 rounded-xl elz-skel" />
            <div className="h-8 w-28 rounded-xl elz-skel" />
          </div>
        ) : hasLessons ? (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {groupedLessons.map(({ key, subject, title, color, times, isLive }) => {
              const Icon = getSubjectIcon(subject?.icon);
              const timeText = times.join(', ');

              const chipClass = `group inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-all max-w-full ${
                isLive
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-fg-primary shadow-2xs'
                  : 'border-border-line bg-bg-surface/90 hover:border-border-strong hover:bg-bg-surface text-fg-primary'
              }`;

              const inner = (
                <>
                  <span
                    className="h-6 w-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${color}1f`, color }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-semibold truncate">{title}</span>
                  {timeText && (
                    <span className="font-mono tabular-nums text-[11px] text-fg-muted shrink-0">
                      {timeText}
                    </span>
                  )}
                  {isLive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 text-[10px] font-bold leading-none shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      LIVE
                    </span>
                  )}
                  {subject && !isLive && (
                    <ChevronRight className="h-3 w-3 text-fg-muted opacity-55 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-fg-primary shrink-0" />
                  )}
                </>
              );

              if (subject) {
                return (
                  <Link key={key} to={`/mapel/${subject.slug}`} className={chipClass}>
                    {inner}
                  </Link>
                );
              }
              return (
                <div key={key} className={chipClass}>
                  {inner}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-fg-muted">
            {isId
              ? 'Tidak ada pelajaran terjadwal untuk hari ini — nikmati waktu istirahatmu.'
              : 'No lessons scheduled for this day — enjoy your break.'}
          </p>
        )}
      </div>
    </section>
  );
}
