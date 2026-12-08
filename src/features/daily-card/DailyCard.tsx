import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarClock,
  Clock,
  Coffee,
  NotebookPen,
  Settings2,
  Shirt,
  Sparkles,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getEffectiveScheduleTarget, isPeriodActiveNow } from '@/lib/time-wib';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { SkeletonCard } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO, SlidingTabPill } from '@/components/ui/MotionPrimitives';
import type { DictKey } from '@/lib/i18n';
import type { ScheduleDay, SchedulePeriod, Subject } from '@/types/database';

export function DailyCard() {
  const { activeClass, canAdminActiveClass } = useAuth();
  const { t } = useTheme();
  const classId = activeClass?.id ?? null;

  const target = useMemo(() => getEffectiveScheduleTarget(), []);
  const [selectedWeekday, setSelectedWeekday] = useState<number>(target.weekday);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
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

  const currentDayInfo = useMemo(
    () => data?.days.find((d) => d.weekday === selectedWeekday) || null,
    [data?.days, selectedWeekday],
  );

  const currentPeriods = useMemo(
    () => (data?.periods || []).filter((p) => p.weekday === selectedWeekday),
    [data?.periods, selectedWeekday],
  );

  if (isLoading) {
    return <SkeletonCard rows={6} />;
  }

  const isSchoolDay =
    currentDayInfo !== null
      ? currentDayInfo.is_school_day
      : selectedWeekday >= 1 && selectedWeekday <= 5 && currentPeriods.length > 0;

  return (
    <section className="rounded-2xl border border-border-line bg-bg-surface shadow-2xs overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-line px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
            <CalendarClock className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-fg-primary">
              Jadwal Harian • {t(`day_${selectedWeekday}` as DictKey)}
            </h2>
            <p className="text-xs text-fg-muted">{activeClass?.name}</p>
          </div>
        </div>

        {canAdminActiveClass && (
          <Link
            to="/admin/schedule"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-line bg-bg-subtle/60 hover:bg-bg-subtle active:scale-95 px-2.5 py-1.5 text-xs font-medium text-fg-secondary transition-all"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Atur Jadwal
          </Link>
        )}
      </div>

      <div className="p-5 space-y-4">
        {/* Tomorrow Auto-Preview Banner */}
        {target.isTomorrowPreview && selectedWeekday === target.weekday && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="flex items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft/60 px-3 py-2 text-xs font-medium text-accent"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{t('tomorrow_schedule_badge')}</span>
          </motion.div>
        )}

        {/* 7-Day Selector dengan Sliding Pill */}
        <div className="grid grid-cols-7 gap-1 rounded-xl bg-bg-subtle p-1">
          {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => {
            const active = selectedWeekday === dayNum;
            const isTodayReal = target.actualWeekday === dayNum;
            return (
              <button
                key={dayNum}
                type="button"
                onClick={() => setSelectedWeekday(dayNum)}
                className={`relative rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active ? 'text-fg-primary' : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                {active && <SlidingTabPill layoutId="daily-card-weekday-pill" />}
                <span className="relative z-10">{t(`day_short_${dayNum}` as DictKey)}</span>
                {isTodayReal && !active && (
                  <span className="absolute bottom-1 left-1/2 -translate-x-1/2 h-1 w-1 rounded-full bg-accent z-10" />
                )}
              </button>
            );
          })}
        </div>

        {/* Animated Content Switch per Weekday */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selectedWeekday}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-4"
          >
            {/* Info Ringkas Hari (Seragam, Kegiatan, Catatan) */}
            {(currentDayInfo?.uniform || currentDayInfo?.activity || currentDayInfo?.notes) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {currentDayInfo.uniform && (
                  <div className="rounded-xl border border-border-line bg-bg-canvas/70 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
                      <Shirt className="h-3.5 w-3.5 text-accent" />
                      <span>{t('uniform_label')}</span>
                    </div>
                    <div className="text-xs font-semibold text-fg-primary mt-1">
                      {currentDayInfo.uniform}
                    </div>
                  </div>
                )}
                {currentDayInfo.activity && (
                  <div className="rounded-xl border border-border-line bg-bg-canvas/70 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      <span>{t('activity_label')}</span>
                    </div>
                    <div className="text-xs font-semibold text-fg-primary mt-1">
                      {currentDayInfo.activity}
                    </div>
                  </div>
                )}
                {currentDayInfo.notes && (
                  <div className="rounded-xl border border-border-line bg-bg-canvas/70 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
                      <NotebookPen className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{t('notes_label')}</span>
                    </div>
                    <div className="text-xs font-semibold text-fg-primary mt-1">
                      {currentDayInfo.notes}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Timeline Pelajaran */}
            {!isSchoolDay || currentPeriods.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-line py-9 px-4 text-center space-y-1">
                <Coffee className="h-6 w-6 text-fg-muted mx-auto mb-1" />
                <div className="text-sm font-semibold text-fg-primary">{t('holiday_title')}</div>
                <p className="text-xs text-fg-muted">
                  Manfaatkan waktu untuk istirahat atau mencicil tugas yang belum selesai.
                </p>
              </div>
            ) : (
              <div className="space-y-2" data-tick={tick}>
                {currentPeriods.map((period, idx) => {
                  const subj = period.subject_id ? subjectsById.get(period.subject_id) : undefined;
                  const activeNow = isPeriodActiveNow(
                    period.time_start,
                    period.time_end,
                    selectedWeekday,
                  );
                  const Icon = subj ? getSubjectIcon(subj.icon) : Clock;
                  const displayLabel = subj?.name || period.custom_label || 'Kegiatan Kelas';
                  const isNonLesson = period.kind !== 'lesson';

                  const rowContent = (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.2,
                        delay: Math.min(idx * 0.025, 0.2),
                        ease: EASE_OUT_EXPO,
                      }}
                      whileHover={subj ? { x: 3 } : undefined}
                      whileTap={subj ? { scale: 0.99 } : undefined}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                        activeNow
                          ? 'border-accent bg-accent-soft/60 ring-1 ring-accent/40'
                          : isNonLesson
                            ? 'border-border-line/70 bg-bg-subtle/40'
                            : 'border-border-line bg-bg-canvas/50 hover:bg-bg-subtle/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0"
                          style={
                            subj
                              ? { backgroundColor: `${subj.color}18`, color: subj.color }
                              : undefined
                          }
                        >
                          <Icon className={`h-4 w-4 ${!subj ? 'text-fg-muted' : ''}`} />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs sm:text-sm font-semibold truncate ${
                                isNonLesson ? 'text-fg-secondary' : 'text-fg-primary'
                              }`}
                            >
                              {displayLabel}
                            </span>
                            {activeNow && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent text-accent-fg px-2 py-0.5 text-[10px] font-bold tracking-wide">
                                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                {t('now_badge')}
                              </span>
                            )}
                          </div>
                          {subj?.teacher_name && (
                            <div className="text-[11px] text-fg-muted truncate">
                              {subj.teacher_name}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="font-mono text-[11px] font-medium text-fg-secondary shrink-0">
                        {period.time_start}
                        {period.time_end ? ` – ${period.time_end}` : ''}
                      </div>
                    </motion.div>
                  );

                  if (subj) {
                    return (
                      <Link key={period.id} to={`/mapel/${subj.slug}`} className="block">
                        {rowContent}
                      </Link>
                    );
                  }
                  return <div key={period.id}>{rowContent}</div>;
                })}
              </div>
            )}

            {/* Daftar Piket */}
            {currentDayInfo?.picket_names && currentDayInfo.picket_names.length > 0 && (
              <div className="pt-3 border-t border-border-line space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-secondary">
                  <Users className="h-3.5 w-3.5 text-accent" />
                  <span>{t('picket_label')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {currentDayInfo.picket_names.map((name, idx) => (
                    <span
                      key={`${name}-${idx}`}
                      className="rounded-lg border border-border-line bg-bg-subtle/70 px-2.5 py-1 text-xs font-medium text-fg-primary"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
