import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  Coffee,
  LogOut,
  NotebookPen,
  Settings2,
  Shirt,
  Sparkles,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  formatDurationCompact,
  formatWibLiveHeader,
  getEffectiveScheduleTarget,
  getPeriodTimeMeta,
} from '@/lib/time-wib';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { SkeletonCard } from '@/components/ui/Primitives';
import { SegmentedGlider } from '@/components/ui/SegmentedGlider';
import type { DictKey } from '@/lib/i18n';
import type { AppLocale, ScheduleDay, SchedulePeriod, Subject } from '@/types/database';

function LiveWibClock({ locale }: { locale: AppLocale }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const info = formatWibLiveHeader(now, locale);

  return (
    <div className="flex items-center justify-between sm:justify-start gap-2.5 rounded-xl border border-border-line bg-bg-canvas/80 px-3 py-1.5 w-full sm:w-auto shrink-0">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
        <div className="leading-tight">
          <div className="flex items-baseline font-mono tabular-nums">
            <span className="text-sm font-bold text-fg-primary tracking-tight">{info.hhmm}</span>
            <span className="text-[11px] font-medium text-fg-muted">:{info.seconds}</span>
            <span className="text-[10px] font-bold text-accent ml-1.5">WIB</span>
          </div>
          <div className="hidden sm:block text-[11px] text-fg-muted font-medium">
            {info.dateLabel}
          </div>
        </div>
      </div>
      <div className="sm:hidden text-[11px] text-fg-secondary font-medium">
        {info.dateLabel}
      </div>
    </div>
  );
}

export function DailyCard() {
  const { activeClass, canAdminActiveClass } = useAuth();
  const { t, prefs } = useTheme();
  const classId = activeClass?.id ?? null;

  const [now, setNow] = useState(() => new Date());
  const target = useMemo(() => getEffectiveScheduleTarget(now), [now]);
  const [selectedWeekday, setSelectedWeekday] = useState<number>(() =>
    getEffectiveScheduleTarget().weekday,
  );
  const [slideDir, setSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const dayTabsRef = useRef<HTMLDivElement>(null);

  const selectWeekday = (nextDay: number) => {
    if (nextDay === selectedWeekday) return;
    setSlideDir(nextDay > selectedWeekday ? 'next' : 'prev');
    setSelectedWeekday(nextDay);
  };

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const { data, isLoading } = useQuery({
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

  const subjectsById = useMemo(() => {
    const map = new Map<number, Subject>();
    data?.subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [data?.subjects]);

  const schoolDaySet = useMemo(() => {
    const set = new Set<number>();
    const periodDays = new Set<number>((data?.periods || []).map((p) => p.weekday));
    for (let d = 1; d <= 7; d++) {
      const info = data?.days.find((row) => row.weekday === d);
      const isSchool = info ? info.is_school_day : d <= 5 && periodDays.has(d);
      if (isSchool && periodDays.has(d)) set.add(d);
    }
    return set;
  }, [data?.days, data?.periods]);

  const currentDayInfo = useMemo(
    () => data?.days.find((d) => d.weekday === selectedWeekday) || null,
    [data?.days, selectedWeekday],
  );

  const currentPeriods = useMemo(
    () => (data?.periods || []).filter((p) => p.weekday === selectedWeekday),
    [data?.periods, selectedWeekday],
  );

  const periodMetas = useMemo(
    () =>
      currentPeriods.map((period) => ({
        period,
        meta: getPeriodTimeMeta(period.time_start, period.time_end, selectedWeekday, now),
      })),
    [currentPeriods, selectedWeekday, now],
  );

  const activeEntry = useMemo(
    () => periodMetas.find((item) => item.meta.state === 'active') || null,
    [periodMetas],
  );

  const nextUpcomingEntry = useMemo(
    () =>
      periodMetas.find(
        (item) => item.meta.state === 'upcoming' && item.period.kind !== 'dismissal',
      ) || null,
    [periodMetas],
  );

  const dayTimeSpan = useMemo(() => {
    if (currentPeriods.length === 0) return '';
    const first = currentPeriods[0]?.time_start?.trim();
    const lastPeriod = currentPeriods[currentPeriods.length - 1];
    const last = (lastPeriod?.time_end || lastPeriod?.time_start || '').trim();
    if (!first) return '';
    if (!last || last === first) return `${first} WIB`;
    return `${first} – ${last} WIB`;
  }, [currentPeriods]);

  const lessonCount = useMemo(
    () => currentPeriods.filter((p) => p.kind === 'lesson').length,
    [currentPeriods],
  );

  if (isLoading) {
    return <SkeletonCard rows={6} />;
  }

  const isSchoolDay =
    currentDayInfo !== null
      ? currentDayInfo.is_school_day
      : selectedWeekday >= 1 && selectedWeekday <= 5 && currentPeriods.length > 0;

  const isViewingToday = selectedWeekday === target.actualWeekday;
  const isViewingTomorrowPreview =
    target.isTomorrowPreview && selectedWeekday === target.weekday && !isViewingToday;

  const dailyMetaItems = [
    currentDayInfo?.uniform
      ? {
          key: 'uniform',
          label: t('uniform_label'),
          value: currentDayInfo.uniform,
          icon: Shirt,
          iconClass: 'text-accent bg-accent-soft',
        }
      : null,
    currentDayInfo?.activity
      ? {
          key: 'activity',
          label: t('activity_label'),
          value: currentDayInfo.activity,
          icon: Sparkles,
          iconClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/12',
        }
      : null,
    currentDayInfo?.notes
      ? {
          key: 'notes',
          label: t('notes_label'),
          value: currentDayInfo.notes,
          icon: NotebookPen,
          iconClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/12',
        }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    value: string;
    icon: typeof Shirt;
    iconClass: string;
  }>;

  return (
    <section className="rounded-2xl border border-border-line bg-bg-surface shadow-2xs overflow-hidden">
      {/* Header: Hari + Ringkasan Jam + Live Clock WIB */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-line px-4 sm:px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <CalendarClock className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold tracking-tight text-fg-primary">
                Jadwal {t(`day_${selectedWeekday}` as DictKey)}
              </h2>
              {isViewingToday && (
                <span className="rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                  {t('today_badge')}
                </span>
              )}
              {isViewingTomorrowPreview && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-bold">
                  <Sparkles className="h-2.5 w-2.5" />
                  {t('tomorrow_badge')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap text-xs text-fg-muted mt-0.5">
              <span>{activeClass?.name}</span>
              {isSchoolDay && dayTimeSpan && (
                <>
                  <span>•</span>
                  <span className="font-mono font-medium text-fg-secondary">{dayTimeSpan}</span>
                </>
              )}
              {isSchoolDay && lessonCount > 0 && (
                <>
                  <span>•</span>
                  <span>
                    {lessonCount} {t('lessons_count_label')}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <LiveWibClock locale={prefs.locale} />
          {canAdminActiveClass && (
            <Link
              to="/admin/schedule"
              title="Atur Jadwal"
              className="inline-flex items-center justify-center rounded-xl border border-border-line bg-bg-subtle/60 hover:bg-bg-subtle active:scale-95 p-2 text-fg-secondary hover:text-fg-primary transition-all shrink-0"
            >
              <Settings2 className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 sm:p-5 space-y-3.5">
        {/* 7-Day Selector */}
        <div ref={dayTabsRef} className="relative grid grid-cols-7 gap-1 rounded-xl bg-bg-subtle p-1">
          <SegmentedGlider
            containerRef={dayTabsRef}
            activeKey={selectedWeekday}
            className="rounded-lg bg-bg-surface border border-border-line shadow-2xs"
          />
          {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => {
            const active = selectedWeekday === dayNum;
            const isTodayReal = target.actualWeekday === dayNum;
            const hasSchool = schoolDaySet.has(dayNum);
            return (
              <button
                key={dayNum}
                type="button"
                data-tab-key={dayNum}
                onClick={() => selectWeekday(dayNum)}
                className={`relative z-10 flex flex-col items-center justify-center rounded-lg py-1.5 px-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-fg-primary'
                    : hasSchool
                      ? 'text-fg-secondary hover:text-fg-primary'
                      : 'text-fg-muted/65 hover:text-fg-secondary'
                }`}
              >
                <span className="leading-none">
                  {t(`day_short_${dayNum}` as DictKey)}
                </span>
                <span className="h-1.5 mt-1 flex items-center justify-center">
                  {isTodayReal && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-accent' : 'bg-accent/80'
                      }`}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Status Strip (Hanya saat hari ini & ada sesi berlangsung atau berikutnya) */}
        {isViewingToday && (activeEntry || nextUpcomingEntry) && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 space-y-2 ${
              activeEntry
                ? 'border-accent/35 bg-accent-soft/50'
                : 'border-border-line bg-bg-subtle/50'
            }`}
          >
            {activeEntry ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent text-accent-fg px-2 py-0.5 text-[10px] font-bold tracking-wide shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                      {t('now_badge')}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-fg-primary truncate">
                      {(activeEntry.period.subject_id
                        ? subjectsById.get(activeEntry.period.subject_id)?.name
                        : null) ||
                        activeEntry.period.custom_label ||
                        'Kegiatan Kelas'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
                    <span className="font-semibold text-fg-primary">
                      {activeEntry.period.time_start}
                      {activeEntry.period.time_end ? ` – ${activeEntry.period.time_end}` : ''}
                    </span>
                    {activeEntry.meta.remainingMinutes !== null && (
                      <span className="rounded-md bg-accent/15 text-accent px-1.5 py-0.5 font-bold">
                        {t('remaining_prefix')}{' '}
                        {formatDurationCompact(activeEntry.meta.remainingMinutes, prefs.locale)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-accent/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
                    style={{ width: `${activeEntry.meta.progressPercent}%` }}
                  />
                </div>
              </>
            ) : (
              nextUpcomingEntry && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0">
                      {t('next_up_badge')}
                    </span>
                    <span className="font-semibold text-fg-primary truncate">
                      {(nextUpcomingEntry.period.subject_id
                        ? subjectsById.get(nextUpcomingEntry.period.subject_id)?.name
                        : null) || nextUpcomingEntry.period.custom_label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-fg-secondary shrink-0">
                    <span className="font-semibold text-fg-primary">
                      {nextUpcomingEntry.period.time_start} WIB
                    </span>
                    {nextUpcomingEntry.meta.startsInMinutes !== null && (
                      <span className="text-fg-muted">
                        ({t('starts_in_prefix')}{' '}
                        {formatDurationCompact(
                          nextUpcomingEntry.meta.startsInMinutes,
                          prefs.locale,
                        )}
                        )
                      </span>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Directional GPU Content Switch per Weekday (0ms wait — instant 120fps) */}
        <div
          key={selectedWeekday}
          className={`space-y-3.5 ${
            slideDir === 'next'
              ? 'elz-slide-next'
              : slideDir === 'prev'
                ? 'elz-slide-prev'
                : ''
          }`}
        >
            {/* Unified Compact Daily Info Strip (Seragam, Kegiatan, Catatan) */}
            {dailyMetaItems.length > 0 && (
              <div
                className={`rounded-xl border border-border-line bg-bg-canvas/65 grid grid-cols-1 divide-y sm:divide-y-0 sm:divide-x divide-border-line ${
                  dailyMetaItems.length === 3
                    ? 'sm:grid-cols-3'
                    : dailyMetaItems.length === 2
                      ? 'sm:grid-cols-2'
                      : 'sm:grid-cols-1'
                }`}
              >
                {dailyMetaItems.map((metaItem) => {
                  const MetaIcon = metaItem.icon;
                  return (
                    <div key={metaItem.key} className="flex items-start gap-2.5 px-3 py-2.5">
                      <span
                        className={`h-6 w-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${metaItem.iconClass}`}
                      >
                        <MetaIcon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-muted">
                          {metaItem.label}
                        </div>
                        <div className="text-xs font-semibold text-fg-primary leading-snug mt-0.5">
                          {metaItem.value}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Structured Timeline Pelajaran */}
            {!isSchoolDay || periodMetas.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-line bg-bg-canvas/40 py-9 px-4 text-center space-y-1.5">
                <Coffee className="h-6 w-6 text-fg-muted mx-auto" />
                <div className="text-sm font-semibold text-fg-primary">{t('holiday_title')}</div>
                <p className="text-xs text-fg-muted max-w-xs mx-auto leading-relaxed">
                  Manfaatkan waktu untuk istirahat, mengulang materi, atau mencicil tugas yang belum
                  selesai.
                </p>
              </div>
            ) : (
              <div className="relative">
                {periodMetas.map(({ period, meta }, idx) => {
                  const subj = period.subject_id ? subjectsById.get(period.subject_id) : undefined;
                  const Icon = subj ? getSubjectIcon(subj.icon) : Clock;
                  const displayLabel = subj?.name || period.custom_label || 'Kegiatan Kelas';
                  const durationLabel = formatDurationCompact(meta.durationMinutes, prefs.locale);
                  const isLast = idx === periodMetas.length - 1;
                  const isActive = meta.state === 'active';
                  const isPast = meta.state === 'past';
                  const isNextUp =
                    !activeEntry && nextUpcomingEntry?.period.id === period.id;

                  const isBreak = period.kind === 'break';
                  const isDismissal = period.kind === 'dismissal';
                  const isActivity = period.kind === 'activity';

                  const dotColorStyle =
                    !isActive && !isPast && period.kind === 'lesson' && subj
                      ? { backgroundColor: subj.color }
                      : undefined;

                  const contentBlock = isBreak ? (
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-1.5 transition-colors ${
                        isActive
                          ? 'border-accent bg-accent-soft/50'
                          : isPast
                            ? 'border-border-line/70 bg-bg-subtle/35 opacity-80'
                            : 'border-border-line bg-bg-subtle/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Coffee
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-accent' : 'text-fg-secondary'
                          }`}
                        />
                        <span className="text-xs font-semibold text-fg-secondary leading-snug">
                          {displayLabel}
                        </span>
                        {isActive && (
                          <span className="rounded-full bg-accent text-accent-fg px-1.5 py-0.5 text-[9px] font-bold">
                            {t('now_badge')}
                          </span>
                        )}
                      </div>
                      {durationLabel && (
                        <span className="font-mono text-[10px] sm:text-[11px] font-medium text-fg-secondary shrink-0">
                          {durationLabel}
                        </span>
                      )}
                    </div>
                  ) : isDismissal ? (
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 ${
                        isPast
                          ? 'border-emerald-500/25 bg-emerald-500/8 opacity-85'
                          : 'border-emerald-500/25 bg-emerald-500/8'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <LogOut className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {displayLabel}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700/85 dark:text-emerald-400/85 shrink-0">
                        Selesai KBM
                      </span>
                    </div>
                  ) : isActivity ? (
                    <div
                      className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                        isActive
                          ? 'border-accent bg-accent-soft/55 ring-1 ring-accent/30'
                          : isPast
                            ? 'border-border-line/70 bg-bg-canvas/45 opacity-80'
                            : 'border-amber-500/25 bg-amber-500/8'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="h-7 w-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                          <Sparkles className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-[13px] font-semibold text-fg-primary leading-snug">
                            {displayLabel}
                          </div>
                          {isActive && meta.remainingMinutes !== null && (
                            <div className="text-[11px] font-semibold text-accent mt-0.5">
                              {t('now_badge')} • {t('remaining_prefix')}{' '}
                              {formatDurationCompact(meta.remainingMinutes, prefs.locale)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {durationLabel && (
                          <span className="font-mono text-[10px] sm:text-[11px] font-medium text-fg-secondary bg-bg-surface/80 border border-border-line/60 px-1.5 py-0.5 rounded-md">
                            {durationLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`group relative overflow-hidden rounded-xl border px-3 py-2 transition-all ${
                        isActive
                          ? 'border-accent bg-accent-soft/55 ring-1 ring-accent/35 shadow-2xs'
                          : isPast
                            ? 'border-border-line/70 bg-bg-canvas/45 opacity-80 hover:opacity-100'
                            : 'border-border-line bg-bg-canvas/65 hover:bg-bg-subtle/80 hover:border-border-strong'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div
                          className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                          style={
                            subj
                              ? { backgroundColor: `${subj.color}1c`, color: subj.color }
                              : undefined
                          }
                        >
                          <Icon className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${!subj ? 'text-fg-muted' : ''}`} />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span
                                className={`text-[13px] sm:text-sm font-bold leading-snug ${
                                  subj ? 'group-hover:text-accent transition-colors' : ''
                                } text-fg-primary`}
                              >
                                {displayLabel}
                              </span>
                              {isActive && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-accent text-accent-fg px-1.5 py-0.5 text-[9px] font-bold tracking-wide">
                                  <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                  {t('now_badge')}
                                </span>
                              )}
                              {isNextUp && (
                                <span className="rounded-full bg-accent-soft text-accent px-1.5 py-0.5 text-[9px] font-bold">
                                  {t('next_up_badge')}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pt-0.5">
                              {durationLabel && (
                                <span className="font-mono text-[10px] sm:text-[11px] font-medium text-fg-secondary bg-bg-subtle px-1.5 py-0.5 rounded-md whitespace-nowrap">
                                  {durationLabel}
                                </span>
                              )}
                              {subj && (
                                <ChevronRight className="h-3.5 w-3.5 text-fg-muted group-hover:text-accent group-hover:translate-x-0.5 transition-all" />
                              )}
                            </div>
                          </div>

                          {subj?.teacher_name && (
                            <div className="text-[11px] sm:text-xs text-fg-secondary leading-snug mt-0.5">
                              {subj.teacher_name}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Thin progress bar di bawah kartu mapel yang sedang berlangsung */}
                      {isActive && (
                        <div className="mt-2 h-1 w-full rounded-full bg-accent/15 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-accent transition-all duration-500"
                            style={{ width: `${meta.progressPercent}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );

                  return (
                    <div
                      key={period.id}
                      className={`flex items-stretch gap-2.5 sm:gap-3 ${isLast ? '' : 'pb-2'}`}
                    >
                      {/* Dedicated Left Time Column — Selalu Jelas & Tidak Bertabrakan */}
                      <div className="w-[52px] sm:w-[60px] shrink-0 flex flex-col justify-center text-right font-mono tabular-nums leading-tight select-none">
                        <span
                          className={`text-xs sm:text-[13px] font-bold ${
                            isActive
                              ? 'text-accent'
                              : isPast
                                ? 'text-fg-secondary'
                                : 'text-fg-primary'
                          }`}
                        >
                          {period.time_start || '--:--'}
                        </span>
                        {period.time_end && (
                          <span className="text-[10px] sm:text-[11px] font-medium text-fg-muted mt-0.5">
                            {period.time_end}
                          </span>
                        )}
                      </div>

                      {/* Vertical Timeline Rail & Status Node */}
                      <div className="relative flex flex-col items-center w-3.5 shrink-0">
                        {idx > 0 && (
                          <span
                            className={`w-px flex-1 ${
                              isPast ? 'bg-accent/35' : 'bg-border-line'
                            }`}
                          />
                        )}
                        {idx === 0 && <span className="flex-1" />}

                        <span
                          style={dotColorStyle}
                          className={`relative z-10 flex items-center justify-center rounded-full shrink-0 transition-all ${
                            isActive
                              ? 'h-3 w-3 bg-accent ring-4 ring-accent/20'
                              : isPast
                                ? 'h-3 w-3 bg-bg-subtle border border-border-strong text-fg-muted'
                                : isBreak
                                  ? 'h-2 w-2 bg-bg-surface border-2 border-border-strong'
                                  : isDismissal
                                    ? 'h-2.5 w-2.5 bg-emerald-500'
                                    : isActivity
                                      ? 'h-2.5 w-2.5 bg-amber-500'
                                      : 'h-2.5 w-2.5 bg-accent'
                          }`}
                        >
                          {isPast && <Check className="h-2 w-2 stroke-[3]" />}
                        </span>

                        {!isLast ? (
                          <span
                            className={`w-px flex-1 -mb-2 ${
                              isPast ? 'bg-accent/35' : 'bg-border-line'
                            }`}
                          />
                        ) : (
                          <span className="flex-1" />
                        )}
                      </div>

                      {/* Right Content Block */}
                      <div className="flex-1 min-w-0">
                        {subj ? (
                          <Link to={`/mapel/${subj.slug}`} className="block">
                            {contentBlock}
                          </Link>
                        ) : (
                          contentBlock
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
        </div>
      </div>

      {/* Footer Strip: Jadwal Piket */}
      {currentDayInfo?.picket_names && currentDayInfo.picket_names.length > 0 && (
        <div className="border-t border-border-line bg-bg-subtle/35 px-4 sm:px-5 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-secondary">
              <Users className="h-3.5 w-3.5 text-accent" />
              <span>{t('picket_label')}</span>
            </div>
            <span className="text-[11px] font-medium text-fg-muted">
              {currentDayInfo.picket_names.length} petugas
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {currentDayInfo.picket_names.map((name, idx) => (
              <span
                key={`${name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-line bg-bg-surface px-2.5 py-1 text-xs font-medium text-fg-primary"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent/70 shrink-0" />
                {name}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
