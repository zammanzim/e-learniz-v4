import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type { DictKey } from '@/lib/i18n';
import type { ScheduleDay, SchedulePeriod, SchedulePeriodKind, Subject } from '@/types/database';

interface DraftPeriod {
  tempId: string;
  time_start: string;
  time_end: string;
  kind: SchedulePeriodKind;
  subject_id: number | null;
  custom_label: string;
}

export function ScheduleEditor() {
  const { activeClass } = useAuth();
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
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-schedule', classId],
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

  const subjects = data?.subjects || [];

  useEffect(() => {
    if (!data) return;
    const dayRow = data.days.find((d) => d.weekday === weekday);
    setIsSchoolDay(dayRow ? dayRow.is_school_day : weekday <= 5);
    setUniform(dayRow?.uniform || '');
    setActivity(dayRow?.activity || '');
    setNotes(dayRow?.notes || '');
    setPicketRaw((dayRow?.picket_names || []).join(', '));

    const dayPeriods = data.periods
      .filter((p) => p.weekday === weekday)
      .map((p) => ({
        tempId: String(p.id),
        time_start: p.time_start,
        time_end: p.time_end,
        kind: p.kind,
        subject_id: p.subject_id,
        custom_label: p.custom_label,
      }));
    setPeriods(dayPeriods);
  }, [data, weekday]);

  function addPeriodRow() {
    setPeriods((prev) => [
      ...prev,
      {
        tempId: `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time_start: '07:00',
        time_end: '08:30',
        kind: 'lesson',
        subject_id: subjects[0]?.id ?? null,
        custom_label: '',
      },
    ]);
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
      const picketNames = picketRaw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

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

      // Ganti baris periode untuk hari terkait secara bersih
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

      toast(`Jadwal hari ${t(`day_${weekday}` as DictKey)} berhasil disimpan!`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin-schedule', classId] });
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
      {/* Weekday Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex rounded-xl border border-border-line bg-bg-surface p-1 gap-1 overflow-x-auto">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWeekday(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                weekday === d
                  ? 'bg-accent text-accent-fg'
                  : 'text-fg-secondary hover:text-fg-primary'
              }`}
            >
              {t(`day_${d}` as DictKey)}
            </button>
          ))}
        </div>

        <Button size="sm" onClick={() => void handleSaveDay()} disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? 'Menyimpan...' : `Simpan Jadwal ${t(`day_${weekday}` as DictKey)}`}
        </Button>
      </div>

      {/* Info Harian */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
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
              placeholder="Contoh: Putih Abu / Pramuka / Batik"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-secondary mb-1">Kegiatan Pagi</label>
            <input
              type="text"
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              placeholder="Contoh: Upacara / Sholat Dhuha / Literasi"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-secondary mb-1">Catatan Harian</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Bawa laptop & jas lab"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-fg-secondary mb-1">
            Daftar Petugas Piket (Pisahkan dengan koma)
          </label>
          <input
            type="text"
            value={picketRaw}
            onChange={(e) => setPicketRaw(e.target.value)}
            placeholder="Contoh: Nizam, Rizky, Andre, Alena, Almira"
            className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-xs text-fg-primary"
          />
        </div>
      </section>

      {/* Slot Jam Pelajaran */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-fg-primary">Urutan Jam Pelajaran & Kegiatan</h2>
            <p className="text-xs text-fg-muted">
              Hubungkan langsung ke Mata Pelajaran agar klik di Daily Card & prioritas tugas berjalan otomatis.
            </p>
          </div>
          <Button type="button" variant="secondary" size="xs" onClick={addPeriodRow}>
            <Plus className="h-3.5 w-3.5" />
            Tambah Baris Jam
          </Button>
        </div>

        {periods.length === 0 ? (
          <div className="py-8 text-center text-xs text-fg-muted border border-dashed border-border-line rounded-xl">
            Belum ada baris jam pelajaran untuk hari ini. Klik &ldquo;Tambah Baris Jam&rdquo; di atas.
          </div>
        ) : (
          <div className="space-y-2">
            {periods.map((p, idx) => (
              <div
                key={p.tempId}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-border-line bg-bg-canvas/60 p-2.5"
              >
                <div className="sm:col-span-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={p.time_start}
                    onChange={(e) => updatePeriod(idx, { time_start: e.target.value })}
                    placeholder="07:00"
                    className="w-full rounded-lg border border-border-line bg-bg-surface px-2 py-1.5 font-mono text-xs text-center"
                  />
                  <span className="text-fg-muted">–</span>
                  <input
                    type="text"
                    value={p.time_end}
                    onChange={(e) => updatePeriod(idx, { time_end: e.target.value })}
                    placeholder="08:30"
                    className="w-full rounded-lg border border-border-line bg-bg-surface px-2 py-1.5 font-mono text-xs text-center"
                  />
                </div>

                <div className="sm:col-span-3">
                  <select
                    value={p.kind}
                    onChange={(e) =>
                      updatePeriod(idx, { kind: e.target.value as SchedulePeriodKind })
                    }
                    className="w-full rounded-lg border border-border-line bg-bg-surface px-2.5 py-1.5 text-xs text-fg-primary"
                  >
                    <option value="lesson">KBM Pelajaran</option>
                    <option value="break">Istirahat / Ishoma</option>
                    <option value="activity">Kegiatan Sekolah</option>
                    <option value="dismissal">Pulang</option>
                  </select>
                </div>

                <div className="sm:col-span-5">
                  {p.kind === 'lesson' ? (
                    <select
                      value={p.subject_id ?? ''}
                      onChange={(e) =>
                        updatePeriod(idx, {
                          subject_id: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded-lg border border-border-line bg-bg-surface px-2.5 py-1.5 text-xs text-fg-primary"
                    >
                      <option value="">-- Pilih Mata Pelajaran --</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={p.custom_label}
                      onChange={(e) => updatePeriod(idx, { custom_label: e.target.value })}
                      placeholder="Contoh: Istirahat Pertama / Upacara / Pulang"
                      className="w-full rounded-lg border border-border-line bg-bg-surface px-2.5 py-1.5 text-xs text-fg-primary"
                    />
                  )}
                </div>

                <div className="sm:col-span-2 flex items-center justify-end gap-1">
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
  );
}
