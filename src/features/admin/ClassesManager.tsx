import React, { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpen,
  CheckSquare,
  CopyPlus,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type { ClassRoom, ScheduleDay, SchedulePeriod, Subject } from '@/types/database';

export function ClassesManager() {
  const { activeClass, isSuperAdmin, refreshClasses, setActiveClassBySlug } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRoom | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [homeroomTeacher, setHomeroomTeacher] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(1);
  const [templateClassId, setTemplateClassId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ClassRoom | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-all-classes-v2'],
    enabled: isSuperAdmin,
    queryFn: async () => {
      const [classesRes, usersRes, subjectsRes, assignmentsRes] = await Promise.all([
        supabase
          .from('classes')
          .select('*')
          .order('display_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase
          .from('users')
          .select('class_id')
          .eq('role', 'student')
          .eq('is_active', true),
        supabase.from('subjects').select('class_id'),
        supabase.from('assignments').select('class_id'),
      ]);
      if (classesRes.error) throw classesRes.error;

      const countByClass = (rows: Array<{ class_id: number | null }> | null) => {
        const m = new Map<number, number>();
        (rows || []).forEach((r) => {
          if (r.class_id) m.set(r.class_id, (m.get(r.class_id) || 0) + 1);
        });
        return m;
      };

      return {
        allClasses: (classesRes.data || []) as ClassRoom[],
        studentCounts: countByClass(usersRes.data as Array<{ class_id: number | null }> | null),
        subjectCounts: countByClass(subjectsRes.data as Array<{ class_id: number | null }> | null),
        assignmentCounts: countByClass(
          assignmentsRes.data as Array<{ class_id: number | null }> | null,
        ),
      };
    },
  });

  const allClasses = data?.allClasses || [];
  const studentCounts = data?.studentCounts || new Map<number, number>();
  const subjectCounts = data?.subjectCounts || new Map<number, number>();
  const assignmentCounts = data?.assignmentCounts || new Map<number, number>();

  const templateOptions = useMemo(
    () => [
      { value: '', label: 'Kosong (mulai dari awal)' },
      ...allClasses.map((c) => ({
        value: String(c.id),
        label: `Salin mapel & jadwal dari ${c.name}`,
      })),
    ],
    [allClasses],
  );

  if (!isSuperAdmin) {
    return <Navigate to="/admin" replace />;
  }

  function openCreate() {
    setEditing(null);
    setName('');
    setSlug('');
    setAcademicYear('2026/2027');
    setHomeroomTeacher('');
    setIsActive(true);
    setDisplayOrder(allClasses.length + 1);
    setTemplateClassId('');
    setFormOpen(true);
  }

  function openEdit(c: ClassRoom) {
    setEditing(c);
    setName(c.name);
    setSlug(c.slug);
    setAcademicYear(c.academic_year);
    setHomeroomTeacher(c.homeroom_teacher || '');
    setIsActive(c.is_active);
    setDisplayOrder(c.display_order);
    setTemplateClassId('');
    setFormOpen(true);
  }

  async function cloneStructureFromClass(sourceClassId: number, targetClassId: number) {
    const [subjRes, daysRes, periodsRes] = await Promise.all([
      supabase
        .from('subjects')
        .select('*')
        .eq('class_id', sourceClassId)
        .order('display_order', { ascending: true }),
      supabase.from('schedule_days').select('*').eq('class_id', sourceClassId),
      supabase
        .from('schedule_periods')
        .select('*')
        .eq('class_id', sourceClassId)
        .order('sort_order', { ascending: true }),
    ]);

    const srcSubjects = (subjRes.data || []) as Subject[];
    const idMap = new Map<number, number>();

    if (srcSubjects.length > 0) {
      const insertSubjects = srcSubjects.map((s) => ({
        class_id: targetClassId,
        slug: s.slug,
        name: s.name,
        short_name: s.short_name,
        icon: s.icon,
        color: s.color,
        teacher_name: s.teacher_name,
        teacher_whatsapp: s.teacher_whatsapp,
        display_order: s.display_order,
        is_locked: s.is_locked,
      }));
      const { data: createdSubjs, error: subjErr } = await supabase
        .from('subjects')
        .insert(insertSubjects)
        .select('id, slug');
      if (subjErr) throw subjErr;

      const bySlug = new Map(
        ((createdSubjs || []) as Array<{ id: number; slug: string }>).map((s) => [s.slug, s.id]),
      );
      srcSubjects.forEach((old) => {
        const mapped = bySlug.get(old.slug);
        if (mapped) idMap.set(old.id, mapped);
      });
    }

    const srcDays = (daysRes.data || []) as ScheduleDay[];
    if (srcDays.length > 0) {
      const insertDays = srcDays.map((d) => ({
        class_id: targetClassId,
        weekday: d.weekday,
        is_school_day: d.is_school_day,
        uniform: d.uniform,
        picket_names: [],
        activity: d.activity,
        notes: d.notes,
      }));
      const { error: dayErr } = await supabase.from('schedule_days').insert(insertDays);
      if (dayErr) throw dayErr;
    }

    const srcPeriods = (periodsRes.data || []) as SchedulePeriod[];
    if (srcPeriods.length > 0) {
      const insertPeriods = srcPeriods.map((p) => ({
        class_id: targetClassId,
        weekday: p.weekday,
        sort_order: p.sort_order,
        time_start: p.time_start,
        time_end: p.time_end,
        kind: p.kind,
        subject_id: p.subject_id ? (idMap.get(p.subject_id) ?? null) : null,
        custom_label: p.custom_label,
      }));
      const { error: perErr } = await supabase.from('schedule_periods').insert(insertPeriods);
      if (perErr) throw perErr;
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !slug.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, ''),
        academic_year: academicYear.trim() || '2026/2027',
        homeroom_teacher: homeroomTeacher.trim(),
        is_active: isActive,
        display_order: Number(displayOrder) || 1,
      };

      if (editing) {
        const { error } = await supabase.from('classes').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast('Data kelas diperbarui.', 'success');
      } else {
        const { data: created, error } = await supabase
          .from('classes')
          .insert(payload)
          .select('id')
          .single();
        if (error) throw error;

        if (templateClassId && created?.id) {
          await cloneStructureFromClass(Number(templateClassId), created.id);
          toast('Kelas baru dibuat beserta salinan mapel & jadwal!', 'success');
        } else {
          toast('Kelas baru berhasil dibuat.', 'success');
        }
      }

      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-all-classes-v2'] });
      await refreshClasses();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan kelas.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteClass() {
    if (!deleteTarget) return;
    const { error } = await supabase.from('classes').delete().eq('id', deleteTarget.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Kelas dihapus.', 'info');
    await queryClient.invalidateQueries({ queryKey: ['admin-all-classes-v2'] });
    await refreshClasses();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">Manajemen Seluruh Kelas</h2>
          <p className="text-xs text-fg-muted">
            Khusus Super Admin: kelola daftar kelas, pantau jumlah warga/mapel, atau kloning template
            kelas paralel.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Kelas
        </Button>
      </div>

      {isLoading ? (
        <SkeletonCard rows={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {allClasses.map((c) => {
            const isCurrent = activeClass?.id === c.id;
            const stCount = studentCounts.get(c.id) || 0;
            const subjCount = subjectCounts.get(c.id) || 0;
            const taskCount = assignmentCounts.get(c.id) || 0;

            return (
              <div
                key={c.id}
                className={`rounded-2xl border bg-bg-surface p-4 shadow-2xs space-y-3 transition-colors ${
                  isCurrent ? 'border-accent ring-1 ring-accent/25' : 'border-border-line'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-fg-primary">{c.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          c.is_active
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : 'bg-bg-subtle text-fg-muted'
                        }`}
                      >
                        {c.is_active ? 'Aktif' : 'Arsip'}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-bold">
                          Sedang Dikelola
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">
                      Slug: <span className="font-mono">{c.slug}</span> • TA {c.academic_year}
                      {c.homeroom_teacher ? ` • Wali: ${c.homeroom_teacher}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      title="Edit Kelas"
                      className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      title="Hapus Kelas"
                      className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border-line/70">
                  <div className="flex items-center gap-3 text-[11px] text-fg-secondary">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-fg-muted" />
                      {stCount} Siswa
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5 text-fg-muted" />
                      {subjCount} Mapel
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CheckSquare className="h-3.5 w-3.5 text-fg-muted" />
                      {taskCount} Tugas
                    </span>
                  </div>

                  {c.is_active && !isCurrent && (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setActiveClassBySlug(c.slug);
                        toast(`Berpindah ke cakupan ${c.name}.`, 'info');
                        navigate('/admin');
                      }}
                    >
                      Kelola Kelas
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Kelas' : 'Tambah Kelas Baru'}
        badge={editing ? 'Edit' : 'Baru'}
        showShortcutHint
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !name.trim() || !slug.trim()}
              onClick={(e) => void handleSave(e)}
            >
              {saving ? 'Menyimpan...' : 'Simpan Kelas'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nama Kelas
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editing) {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, ''));
                  }
                }}
                placeholder="XI - RPL 2"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Slug Kelas
              </label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="xirpl2"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 font-mono text-xs text-fg-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Tahun Ajaran
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Urutan Tampil
              </label>
              <input
                type="number"
                min={1}
                value={displayOrder}
                onChange={(e) => setDisplayOrder(Number(e.target.value))}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Nama Wali Kelas (Opsional)
            </label>
            <input
              type="text"
              value={homeroomTeacher}
              onChange={(e) => setHomeroomTeacher(e.target.value)}
              placeholder="Contoh: Ibu Siti, S.Pd"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
            />
          </div>

          {!editing && allClasses.length > 0 && (
            <div className="rounded-xl border border-border-line bg-bg-subtle/40 p-3 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-fg-primary">
                <CopyPlus className="h-3.5 w-3.5 text-accent" />
                <span>Template Mapel & Jadwal (Opsional)</span>
              </label>
              <Dropdown
                value={templateClassId}
                onChange={setTemplateClassId}
                options={templateOptions}
                size="sm"
              />
              <p className="text-[11px] text-fg-muted">
                Otomatis menyalin daftar mata pelajaran, seragam, dan struktur jam pelajaran dari
                kelas sumber (daftar siswa & piket tetap kosong).
              </p>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded accent-accent"
            />
            <span>Kelas Aktif (muncul di pemilih kelas)</span>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteClass}
        title={`Hapus Kelas "${deleteTarget?.name || ''}"?`}
        description={
          deleteTarget ? (
            <p>
              Seluruh <strong>{subjectCounts.get(deleteTarget.id) || 0} mapel</strong>, materi,
              jadwal, dan <strong>{assignmentCounts.get(deleteTarget.id) || 0} tugas</strong> di
              kelas ini akan terhapus permanen.
            </p>
          ) : null
        }
        confirmLabel="Hapus Kelas"
        tone="danger"
      />
    </div>
  );
}
