import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Coffee,
  Copy,
  Eye,
  NotebookPen,
  Plus,
  Save,
  Shirt,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { parseTimeMinutes } from '@/lib/time-wib';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import { SegmentedGlider } from '@/components/ui/SegmentedGlider';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { DictKey } from '@/lib/i18n';
import type {
  ScheduleDay,
  SchedulePeriod,
  SchedulePeriodKind,
  Subject,
  UserProfile,
} from '@/types/database';

interface DraftPeriod {
  tempId: string;
  time_start: string;
  time_end: string;
  kind: SchedulePeriodKind;
  subject_id: number | null;
  custom_label: string;
}

function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parsePicketList(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function serializeDayDraft(state: {
  isSchoolDay: boolean;
  uniform: string;
  activity: string;
  notes: string;
  picketRaw: string;
  periods: DraftPeriod[];
}): string {
  return JSON.stringify({
    isSchoolDay: state.isSchoolDay,
    uniform: state.uniform.trim(),
    activity: state.activity.trim(),
    notes: state.notes.trim(),
    picket: parsePicketList(state.picketRaw),
    periods: state.periods.map((p) => ({
      time_start: p.time_start.trim(),
      time_end: p.time_end.trim(),
      kind: p.kind,
      subject_id: p.kind === 'lesson' ? p.subject_id : null,
      custom_label: p.kind === 'lesson' ? '' : p.custom_label.trim(),
    })),
  });
}

export function ScheduleEditor() {
  const { activeClass, isClassAdmin } = useAuth();
  const { t } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [weekday, setWeekday] = useState<number>(1);
  const [isSchoolDay, setIsSchoolDay] = useState(true);
  const [uniform, setUniform] = useState('');
  const [activity, setActivity] = useState('');
  const [notes, setNotes] = useState('');
  const [picketRaw, setPicketRaw] = useState('');
  const [periods, setPeriods] = useState<DraftPeriod[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [showPicketPicker, setShowPicketPicker] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const dayTabsRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-schedule-v2', classId],
    enabled: Boolean(classId && isClassAdmin),
    queryFn: async () => {
      const [daysRes, periodsRes, subjectsRes, studentsRes] = await Promise.all([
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
        supabase
          .from('users')
          .select('id, full_name, nickname, absence_no')
          .eq('class_id', classId!)
          .eq('role', 'student')
          .eq('is_active', true)
          .order('absence_no', { ascending: true, nullsFirst: false })
          .order('full_name', { ascending: true }),
      ]);
      return {
        days: (daysRes.data || []) as ScheduleDay[],
        periods: (periodsRes.data || []) as SchedulePeriod[],
        subjects: (subjectsRes.data || []) as Subject[],
        students: (studentsRes.data || []) as Pick<
          UserProfile,
          'id' | 'full_name' | 'nickname' | 'absence_no'
        >[],
      };
    },
  });

  const subjects = data?.subjects || [];
  const students = data?.students || [];

  const subjectMap = useMemo(() => {
    const m = new Map<number, Subject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  useEffect(() => {
    if (!data) return;
    const dayRow = data.days.find((d) => d.weekday === weekday);
    const nextIsSchool = dayRow ? dayRow.is_school_day : weekday <= 5;
    const nextUniform = dayRow?.uniform || '';
    const nextActivity = dayRow?.activity || '';
    const nextNotes = dayRow?.notes || '';
    const nextPicketRaw = (dayRow?.picket_names || []).join(', ');

    const dayPeriods: DraftPeriod[] = data.periods
      .filter((p) => p.weekday === weekday)
      .map((p) => ({
        tempId: String(p.id),
        time_start: p.time_start,
        time_end: p.time_end,
        kind: p.kind,
        subject_id: p.subject_id,
        custom_label: p.custom_label,
      }));

    setIsSchoolDay(nextIsSchool);
    setUniform(nextUniform);
    setActivity(nextActivity);
    setNotes(nextNotes);
    setPicketRaw(nextPicketRaw);
    setPeriods(dayPeriods);
    setSavedSnapshot(
      serializeDayDraft({
        isSchoolDay: nextIsSchool,
        uniform: nextUniform,
        activity: nextActivity,
        notes: nextNotes,
        picketRaw: nextPicketRaw,
        periods: dayPeriods,
      }),
    );
  }, [data, weekday]);

  const currentSnapshot = useMemo(
    () =>
      serializeDayDraft({
        isSchoolDay,
        uniform,
        activity,
        notes,
        picketRaw,
        periods,
      }),
    [isSchoolDay, uniform, activity, notes, picketRaw, periods],
  );

  const isDirty = savedSnapshot !== '' && currentSnapshot !== savedSnapshot;

  const currentPicketList = useMemo(() => parsePicketList(picketRaw), [picketRaw]);

  const copyDayOptions = useMemo(() => {
    if (!data) return [];
    return [1, 2, 3, 4, 5, 6, 7]
      .filter((d) => d !== weekday)
      .map((d) => {
        const count = data.periods.filter((p) => p.weekday === d).length;
        return {
          value: String(d),
          label: `Salin dari ${t(`day_${d}` as DictKey)} (${count} jam)`,
          disabled: count === 0,
        };
      });
  }, [data, weekday, t]);

  const subjectDropdownOptions = useMemo(
    () => [
      { value: '', label: '-- Pilih Mata Pelajaran --' },
      ...subjects.map((s) => ({ value: String(s.id), label: s.name })),
    ],
    [subjects],
  );

  if (!isClassAdmin) {
    return <Navigate to="/admin" replace />;
  }

  function requestSwitchWeekday(nextDay: number) {
    if (nextDay === weekday) return;
    if (!isDirty) {
      setWeekday(nextDay);
      return;
    }
    setConfirmState({
      title: 'Perubahan Belum Disimpan',
      description: (
        <p>
          Jadwal hari <strong>{t(`day_${weekday}` as DictKey)}</strong> memiliki perubahan yang
          belum disimpan. Yakin ingin pindah ke <strong>{t(`day_${nextDay}` as DictKey)}</strong>{' '}
          dan membuang perubahan tersebut?
        </p>
      ),
      confirmLabel: 'Pindah Tanpa Simpan',
      tone: 'warning',
      onConfirm: () => {
        setWeekday(nextDay);
      },
    });
  }

  function addPeriodPreset(kind: SchedulePeriodKind) {
    const last = periods[periods.length - 1];
    const lastEnd = last ? parseTimeMinutes(last.time_end || last.time_start) : null;
    const startMins = lastEnd ?? 7 * 60; // 07:00
    const duration =
      kind === 'break' ? 20 : kind === 'activity' ? 30 : kind === 'dismissal' ? 0 : 90;

    const defaultLabel =
      kind === 'break'
        ? 'Istirahat'
        : kind === 'activity'
          ? 'Kegiatan Sekolah'
          : kind === 'dismissal'
            ? 'Pulang Sekolah'
            : '';

    setPeriods((prev) => [
      ...prev,
      {
        tempId: `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time_start: formatMinutesHHMM(startMins),
        time_end: duration > 0 ? formatMinutesHHMM(startMins + duration) : '',
        kind,
        subject_id: kind === 'lesson' ? (subjects[0]?.id ?? null) : null,
        custom_label: defaultLabel,
      },
    ]);
  }

  function handleCopyFromDay(sourceDayStr: string) {
    if (!data || !sourceDayStr) return;
    const sourceDay = Number(sourceDayStr);
    const sourcePeriods = data.periods
      .filter((p) => p.weekday === sourceDay)
      .map((p, idx) => ({
        tempId: `copy_${Date.now()}_${idx}`,
        time_start: p.time_start,
        time_end: p.time_end,
        kind: p.kind,
        subject_id: p.subject_id,
        custom_label: p.custom_label,
      }));

    if (sourcePeriods.length === 0) {
      toast('Hari sumber belum memiliki jam pelajaran.', 'info');
      return;
    }

    setPeriods(sourcePeriods);
    setIsSchoolDay(true);
    toast(
      `${sourcePeriods.length} baris jam disalin dari ${t(`day_${sourceDay}` as DictKey)}. Klik Simpan untuk menerapkan.`,
      'info',
    );
  }

  function toggleStudentInPicket(displayName: string) {
    const current = parsePicketList(picketRaw);
    const lower = displayName.toLowerCase();
    const exists = current.some((name) => name.toLowerCase() === lower);
    const next = exists
      ? current.filter((name) => name.toLowerCase() !== lower)
      : [...current, displayName];
    setPicketRaw(next.join(', '));
  }

  function requestAutoDistributePicket() {
    if (students.length === 0) {
      toast('Belum ada siswa aktif di kelas ini untuk dibagi piket.', 'info');
      return;
    }

    const buckets: string[][] = [[], [], [], [], []];
    students.forEach((st, idx) => {
      const label = st.nickname || st.full_name.split(/\s+/)[0] || st.full_name;
      buckets[idx % 5].push(label);
    });

    setConfirmState({
      title: 'Bagi Piket Otomatis (Senin–Jumat)?',
      description: (
        <div className="space-y-2">
          <p>
            Sebanyak <strong>{students.length} siswa aktif</strong> akan dibagi merata ke hari{' '}
            <strong>Senin – Jumat</strong> (seragam, kegiatan, dan jam pelajaran tidak diubah):
          </p>
          <div className="rounded-xl border border-border-line bg-bg-canvas p-2.5 text-[11px] space-y-1 max-h-40 overflow-y-auto">
            {buckets.map((list, idx) => (
              <div key={idx}>
                <strong className="text-fg-primary">{t(`day_${idx + 1}` as DictKey)}:</strong>{' '}
                <span>{list.join(', ')}</span>
              </div>
            ))}
          </div>
        </div>
      ),
      confirmLabel: 'Terapkan Pembagian Piket',
      tone: 'primary',
      onConfirm: async () => {
        if (!classId) return;
        const rows = [1, 2, 3, 4, 5].map((d, idx) => {
          const existing = data?.days.find((row) => row.weekday === d);
          return {
            class_id: classId,
            weekday: d,
            is_school_day: existing ? existing.is_school_day : true,
            uniform: existing?.uniform || '',
            activity: existing?.activity || '',
            notes: existing?.notes || '',
            picket_names: buckets[idx],
          };
        });

        const { error } = await supabase
          .from('schedule_days')
          .upsert(rows, { onConflict: 'class_id,weekday' });
        if (error) {
          toast(error.message, 'error');
          return;
        }
        toast('Jadwal piket Senin–Jumat berhasil dibagikan otomatis!', 'success');
        await queryClient.invalidateQueries({ queryKey: ['admin-schedule-v2', classId] });
        await queryClient.invalidateQueries({ queryKey: ['daily-schedule', classId] });
      },
    });
  }

  function updatePeriod(idx: number, patch: Partial<DraftPeriod>) {
    setPeriods((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function movePeriod(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= periods.length) return;
    setPeriods((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  async function handleSaveDay() {
    if (!classId) return;
    setSaving(true);
    try {
      const picketNames = parsePicketList(picketRaw);

      const { error: dayErr } = await supabase.from('schedule_days').upsert(
        {
          class_id: classId,
          weekday,
          is_school_day: isSchoolDay,
          uniform: uniform.trim(),
          activity: activity.trim(),
          notes: notes.trim(),
          picket_names: picketNames,
        },
        { onConflict: 'class_id,weekday' },
      );
      if (dayErr) throw dayErr;

      const { error: delErr } = await supabase
        .from('schedule_periods')
        .delete()
        .eq('class_id', classId)
        .eq('weekday', weekday);
      if (delErr) throw delErr;

      if (periods.length > 0) {
        const rows = periods.map((p, i) => ({
          class_id: classId,
          weekday,
          sort_order: i + 1,
          time_start: p.time_start.trim(),
          time_end: p.time_end.trim(),
          kind: p.kind,
          subject_id: p.kind === 'lesson' ? p.subject_id : null,
          custom_label:
            p.kind === 'lesson' && p.subject_id
              ? subjects.find((s) => s.id === p.subject_id)?.name || p.custom_label.trim()
              : p.custom_label.trim() || 'Kegiatan',
        }));

        const { error: insErr } = await supabase.from('schedule_periods').insert(rows);
        if (insErr) throw insErr;
      }

      setSavedSnapshot(currentSnapshot);
      toast(`Jadwal hari ${t(`day_${weekday}` as DictKey)} berhasil disimpan!`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin-schedule-v2', classId] });
      await queryClient.invalidateQueries({ queryKey: ['daily-schedule', classId] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (isLoading) {
    return <SkeletonCard rows={6} />;
  }

  return (
    <div className="space-y-5">
      {/* Weekday Tabs + Unsaved Indicator + Save CTA */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div
          ref={dayTabsRef}
          className="relative inline-flex rounded-xl border border-border-line bg-bg-surface p-1 gap-1 overflow-x-auto max-w-full"
        >
          <SegmentedGlider
            containerRef={dayTabsRef}
            activeKey={weekday}
            className="rounded-lg bg-accent shadow-2xs"
          />
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const count = (data?.periods || []).filter((p) => p.weekday === d).length;
            const active = weekday === d;
            return (
              <button
                key={d}
                type="button"
                data-tab-key={d}
                onClick={() => requestSwitchWeekday(d)}
                className={`relative z-10 inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  active ? 'text-accent-fg' : 'text-fg-secondary hover:text-fg-primary'
                }`}
              >
                <span>{t(`day_${d}` as DictKey)}</span>
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-bg-subtle text-fg-muted'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
              Belum disimpan
            </span>
          )}
          <Button size="sm" onClick={() => void handleSaveDay()} disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Menyimpan...' : `Simpan ${t(`day_${weekday}` as DictKey)}`}
          </Button>
        </div>
      </div>

      {/* Main Split: Editor (kiri) + Live Mini Preview Daily Card (kanan di xl) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-5">
          {/* Info Harian & Piket */}
          <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-fg-primary">
                Informasi Harian ({t(`day_${weekday}` as DictKey)})
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-fg-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSchoolDay}
                  onChange={(e) => setIsSchoolDay(e.target.checked)}
                  className="rounded accent-accent"
                />
                <span>Hari Aktif KBM Sekolah</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">Seragam</label>
                <input
                  type="text"
                  value={uniform}
                  onChange={(e) => setUniform(e.target.value)}
                  placeholder="Contoh: Putih Abu / Pramuka"
                  className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Kegiatan Pagi
                </label>
                <input
                  type="text"
                  value={activity}
                  onChange={(e) => setActivity(e.target.value)}
                  placeholder="Contoh: Upacara / Sholat Dhuha"
                  className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-secondary mb-1">
                  Catatan Harian
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Bawa laptop & jas lab"
                  className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {/* Petugas Piket + Picker Siswa + Auto-Distribute */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-fg-secondary">
                  Daftar Petugas Piket ({currentPicketList.length} siswa)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {students.length > 0 && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => setShowPicketPicker((v) => !v)}
                      >
                        <Users className="h-3 w-3" />
                        {showPicketPicker ? 'Tutup Pilih Siswa' : 'Pilih dari Daftar Siswa'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={requestAutoDistributePicket}
                        title="Bagi otomatis seluruh siswa aktif ke hari Senin–Jumat"
                      >
                        <Shuffle className="h-3 w-3" />
                        Bagi Otomatis Sen–Jum
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <input
                type="text"
                value={picketRaw}
                onChange={(e) => setPicketRaw(e.target.value)}
                placeholder="Pisahkan dengan koma, misal: Nizam, Rizky, Alena, Almira"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
              />

              {showPicketPicker && students.length > 0 && (
                <div className="rounded-xl border border-border-line bg-bg-canvas/70 p-3 space-y-2">
                  <div className="text-[11px] font-medium text-fg-muted">
                    Klik nama siswa untuk menambah/menghapus dari piket hari{' '}
                    {t(`day_${weekday}` as DictKey)}:
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                    {students.map((st) => {
                      const label = st.nickname || st.full_name.split(/\s+/)[0] || st.full_name;
                      const picked = currentPicketList.some(
                        (n) => n.toLowerCase() === label.toLowerCase(),
                      );
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleStudentInPicket(label)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            picked
                              ? 'border-accent bg-accent text-accent-fg font-semibold'
                              : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
                          }`}
                        >
                          {st.absence_no ? `${st.absence_no}. ` : ''}
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Slot Jam Pelajaran */}
          <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-fg-primary">Urutan Jam Pelajaran & Kegiatan</h2>
                <p className="text-xs text-fg-muted mt-0.5">
                  Jam baru otomatis melanjutkan waktu berakhir dari baris sebelumnya.
                </p>
              </div>

              {copyDayOptions.some((o) => !o.disabled) && (
                <div className="flex items-center gap-1.5">
                  <Copy className="h-3.5 w-3.5 text-fg-muted shrink-0" />
                  <Dropdown
                    value=""
                    onChange={handleCopyFromDay}
                    options={copyDayOptions}
                    placeholder="Salin dari hari lain..."
                    size="sm"
                    searchable={false}
                    className="w-48"
                  />
                </div>
              )}
            </div>

            {/* Quick Add Preset Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" size="xs" onClick={() => addPeriodPreset('lesson')}>
                <Plus className="h-3.5 w-3.5" />
                Pelajaran
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => addPeriodPreset('break')}
              >
                <Plus className="h-3.5 w-3.5" />
                Istirahat
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => addPeriodPreset('activity')}
              >
                <Plus className="h-3.5 w-3.5" />
                Kegiatan
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => addPeriodPreset('dismissal')}
              >
                <Plus className="h-3.5 w-3.5" />
                Pulang
              </Button>
            </div>

            {periods.length === 0 ? (
              <div className="py-8 text-center text-xs text-fg-muted border border-dashed border-border-line rounded-xl">
                Belum ada baris jam pelajaran untuk hari ini. Gunakan tombol tambah di atas atau
                salin dari hari lain.
              </div>
            ) : (
              <div className="space-y-2">
                {periods.map((p, idx) => (
                  <div
                    key={p.tempId}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-border-line bg-bg-canvas/60 p-2.5"
                  >
                    <div className="sm:col-span-3 flex items-center gap-1">
                      <input
                        type="text"
                        value={p.time_start}
                        onChange={(e) => updatePeriod(idx, { time_start: e.target.value })}
                        placeholder="07:00"
                        className="w-full rounded-lg border border-border-line bg-bg-surface px-2 py-1.5 font-mono text-xs text-center text-fg-primary focus:border-accent focus:outline-none"
                      />
                      <span className="text-fg-muted text-xs">–</span>
                      <input
                        type="text"
                        value={p.time_end}
                        onChange={(e) => updatePeriod(idx, { time_end: e.target.value })}
                        placeholder="08:30"
                        className="w-full rounded-lg border border-border-line bg-bg-surface px-2 py-1.5 font-mono text-xs text-center text-fg-primary focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <Dropdown
                        value={p.kind}
                        onChange={(v) =>
                          updatePeriod(idx, { kind: v as SchedulePeriodKind })
                        }
                        options={[
                          { value: 'lesson', label: 'KBM Pelajaran' },
                          { value: 'break', label: 'Istirahat / Ishoma' },
                          { value: 'activity', label: 'Kegiatan Sekolah' },
                          { value: 'dismissal', label: 'Pulang' },
                        ]}
                        size="sm"
                        searchable={false}
                      />
                    </div>

                    <div className="sm:col-span-4">
                      {p.kind === 'lesson' ? (
                        <Dropdown
                          value={p.subject_id ? String(p.subject_id) : ''}
                          onChange={(v) =>
                            updatePeriod(idx, {
                              subject_id: v ? Number(v) : null,
                            })
                          }
                          options={subjectDropdownOptions}
                          placeholder="-- Pilih Mapel --"
                          size="sm"
                        />
                      ) : (
                        <input
                          type="text"
                          value={p.custom_label}
                          onChange={(e) => updatePeriod(idx, { custom_label: e.target.value })}
                          placeholder="Istirahat / Upacara / Pulang"
                          className="w-full rounded-lg border border-border-line bg-bg-surface px-2.5 py-1.5 text-xs text-fg-primary focus:border-accent focus:outline-none"
                        />
                      )}
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePeriod(idx, -1)}
                        className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle disabled:opacity-30 cursor-pointer"
                        title="Naikkan"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === periods.length - 1}
                        onClick={() => movePeriod(idx, 1)}
                        className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle disabled:opacity-30 cursor-pointer"
                        title="Turunkan"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPeriods((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Hapus Baris"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Kanan: Live Mini Preview Daily Card */}
        <aside className="xl:col-span-4 rounded-2xl border border-border-line bg-bg-surface p-4 space-y-3.5 shadow-2xs xl:sticky xl:top-20">
          <div className="flex items-center justify-between border-b border-border-line pb-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-fg-primary">
              <Eye className="h-3.5 w-3.5 text-accent" />
              <span>Pratinjau Daily Card</span>
            </div>
            <span className="rounded-md bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-bold">
              {t(`day_${weekday}` as DictKey)}
            </span>
          </div>

          {(uniform || activity || notes) && (
            <div className="space-y-1.5 text-[11px]">
              {uniform && (
                <div className="flex items-center gap-2 rounded-lg bg-bg-canvas/70 border border-border-line px-2.5 py-1.5">
                  <Shirt className="h-3.5 w-3.5 text-accent shrink-0" />
                  <span className="font-semibold text-fg-primary truncate">{uniform}</span>
                </div>
              )}
              {activity && (
                <div className="flex items-center gap-2 rounded-lg bg-bg-canvas/70 border border-border-line px-2.5 py-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span className="font-semibold text-fg-primary truncate">{activity}</span>
                </div>
              )}
              {notes && (
                <div className="flex items-center gap-2 rounded-lg bg-bg-canvas/70 border border-border-line px-2.5 py-1.5">
                  <NotebookPen className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span className="font-semibold text-fg-primary truncate">{notes}</span>
                </div>
              )}
            </div>
          )}

          {!isSchoolDay || periods.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-line py-6 px-3 text-center space-y-1">
              <Coffee className="h-5 w-5 text-fg-muted mx-auto" />
              <div className="text-xs font-semibold text-fg-primary">Hari Libur / Tanpa KBM</div>
            </div>
          ) : (
            <div className="space-y-1.5">
              {periods.map((p) => {
                const subj =
                  p.kind === 'lesson' && p.subject_id ? subjectMap.get(p.subject_id) : undefined;
                const Icon = subj ? getSubjectIcon(subj.icon) : Clock;
                const label = subj?.name || p.custom_label || 'Kegiatan';
                const nonLesson = p.kind !== 'lesson';
                return (
                  <div
                    key={p.tempId}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
                      nonLesson
                        ? 'border-border-line/70 bg-bg-subtle/40'
                        : 'border-border-line bg-bg-canvas/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-6 w-6 rounded-md flex items-center justify-center shrink-0"
                        style={
                          subj
                            ? { backgroundColor: `${subj.color}18`, color: subj.color }
                            : undefined
                        }
                      >
                        <Icon className={`h-3.5 w-3.5 ${!subj ? 'text-fg-muted' : ''}`} />
                      </span>
                      <span className="text-xs font-semibold text-fg-primary truncate">{label}</span>
                    </div>
                    <span className="font-mono text-[10px] text-fg-muted shrink-0">
                      {p.time_start}
                      {p.time_end ? `–${p.time_end}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {currentPicketList.length > 0 && (
            <div className="pt-2.5 border-t border-border-line space-y-1.5">
              <div className="text-[11px] font-semibold text-fg-secondary flex items-center gap-1.5">
                <Users className="h-3 w-3 text-accent" />
                Piket ({currentPicketList.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {currentPicketList.map((name, i) => (
                  <span
                    key={`${name}-${i}`}
                    className="rounded-md border border-border-line bg-bg-subtle/70 px-2 py-0.5 text-[10px] font-medium text-fg-primary"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          await confirmState?.onConfirm();
        }}
        title={confirmState?.title || 'Konfirmasi'}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel || 'Lanjutkan'}
        tone={confirmState?.tone || 'warning'}
      />
    </div>
  );
}
