import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckSquare,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectIcon, SUBJECT_ICON_OPTIONS } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type { Assignment, Material, Subject } from '@/types/database';

function slugifySubject(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'mapel'
  );
}

export function SubjectsManager() {
  const { activeClass } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherWa, setTeacherWa] = useState('');
  const [icon, setIcon] = useState('book-open');
  const [color, setColor] = useState('#2563eb');
  const [displayOrder, setDisplayOrder] = useState(1);
  const [isLocked, setIsLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-subjects-v2', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [subjectsRes, materialsRes, assignmentsRes] = await Promise.all([
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true }),
        supabase.from('materials').select('id, subject_id').eq('class_id', classId!),
        supabase.from('assignments').select('id, subject_id').eq('class_id', classId!),
      ]);
      if (subjectsRes.error) throw subjectsRes.error;

      const materialCounts = new Map<number, number>();
      ((materialsRes.data || []) as Pick<Material, 'subject_id'>[]).forEach((m) => {
        materialCounts.set(m.subject_id, (materialCounts.get(m.subject_id) || 0) + 1);
      });

      const assignmentCounts = new Map<number, number>();
      ((assignmentsRes.data || []) as Pick<Assignment, 'subject_id'>[]).forEach((a) => {
        assignmentCounts.set(a.subject_id, (assignmentCounts.get(a.subject_id) || 0) + 1);
      });

      return {
        subjects: (subjectsRes.data || []) as Subject[],
        materialCounts,
        assignmentCounts,
      };
    },
  });

  const subjects = data?.subjects || [];
  const materialCounts = data?.materialCounts || new Map<number, number>();
  const assignmentCounts = data?.assignmentCounts || new Map<number, number>();

  const invalidateSubjects = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-subjects-v2', classId] }),
      queryClient.invalidateQueries({ queryKey: ['subjects', classId] }),
      queryClient.invalidateQueries({ queryKey: ['subjects-catalog', classId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] }),
    ]);
  };

  function openCreate() {
    setEditing(null);
    setName('');
    setSlug('');
    setTeacherName('');
    setTeacherWa('');
    setIcon('book-open');
    setColor('#2563eb');
    setDisplayOrder(subjects.length + 1);
    setIsLocked(false);
    setFormOpen(true);
  }

  function openEdit(s: Subject) {
    setEditing(s);
    setName(s.name);
    setSlug(s.slug);
    setTeacherName(s.teacher_name);
    setTeacherWa(s.teacher_whatsapp);
    setIcon(s.icon);
    setColor(s.color);
    setDisplayOrder(s.display_order);
    setIsLocked(s.is_locked);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        class_id: classId,
        name: name.trim(),
        short_name: name.trim().slice(0, 20),
        slug: slug.trim() || slugifySubject(name),
        teacher_name: teacherName.trim(),
        teacher_whatsapp: teacherWa.trim(),
        icon,
        color,
        display_order: Number(displayOrder) || 1,
        is_locked: isLocked,
      };

      if (editing) {
        const { error } = await supabase.from('subjects').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast('Mata pelajaran diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('subjects').insert(payload);
        if (error) throw error;
        toast('Mata pelajaran baru ditambahkan.', 'success');
      }

      setFormOpen(false);
      await invalidateSubjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan mata pelajaran.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSwapOrder(idx: number, dir: -1 | 1) {
    const targetIdx = idx + dir;
    if (reordering || targetIdx < 0 || targetIdx >= subjects.length) return;
    setReordering(true);
    try {
      const reordered = [...subjects];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(targetIdx, 0, moved);

      // Normalisasi urutan agar selalu rapi 1..N tanpa bentrok angka sama
      const updates = reordered.map((subj, i) => ({
        id: subj.id,
        nextOrder: i + 1,
        prevOrder: subj.display_order,
      }));
      const changed = updates.filter((u) => u.nextOrder !== u.prevOrder);

      await Promise.all(
        changed.map((u) =>
          supabase
            .from('subjects')
            .update({ display_order: u.nextOrder })
            .eq('id', u.id),
        ),
      );
      await invalidateSubjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengubah urutan mapel.', 'error');
    } finally {
      setReordering(false);
    }
  }

  async function handleToggleLock(s: Subject) {
    const nextLocked = !s.is_locked;
    const { error } = await supabase
      .from('subjects')
      .update({ is_locked: nextLocked })
      .eq('id', s.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(
      nextLocked ? `Mapel "${s.name}" dikunci.` : `Kunci mapel "${s.name}" dibuka.`,
      'info',
    );
    await invalidateSubjects();
  }

  async function confirmDeleteSubject() {
    if (!deleteTarget) return;
    const { error } = await supabase.from('subjects').delete().eq('id', deleteTarget.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Mata pelajaran dihapus.', 'info');
    await invalidateSubjects();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">
            Daftar Mata Pelajaran ({subjects.length})
          </h2>
          <p className="text-xs text-fg-muted">
            Kelola mapel, urutan tampil, pengajar, kontak WhatsApp, warna, ikon, dan status kunci.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Mapel
        </Button>
      </div>

      {isLoading ? (
        <SkeletonCard rows={5} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {subjects.map((s, idx) => {
            const Icon = getSubjectIcon(s.icon);
            const matCount = materialCounts.get(s.id) || 0;
            const taskCount = assignmentCounts.get(s.id) || 0;

            return (
              <div
                key={s.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border bg-bg-surface p-4 shadow-2xs transition-colors ${
                  s.is_locked
                    ? 'border-amber-500/35 bg-amber-500/[0.03]'
                    : 'border-border-line'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                    style={{ backgroundColor: `${s.color}18`, color: s.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-fg-primary truncate">
                        {s.display_order}. {s.name}
                      </span>
                      {s.is_locked && (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-bold">
                          <Lock className="h-2.5 w-2.5" />
                          Dikunci
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-fg-muted truncate">
                      {s.teacher_name || 'Belum ada guru'} •{' '}
                      <span className="font-mono">/{s.slug}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-fg-secondary pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3 w-3 text-fg-muted" />
                        {matCount} Materi
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CheckSquare className="h-3 w-3 text-fg-muted" />
                        {taskCount} Tugas
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={reordering || idx === 0}
                    onClick={() => void handleSwapOrder(idx, -1)}
                    title="Naikkan urutan"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={reordering || idx === subjects.length - 1}
                    onClick={() => void handleSwapOrder(idx, 1)}
                    title="Turunkan urutan"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleLock(s)}
                    title={s.is_locked ? 'Buka Kunci Mapel' : 'Kunci Mapel'}
                    className={`rounded-lg p-1.5 cursor-pointer transition-colors ${
                      s.is_locked
                        ? 'text-amber-600 dark:text-amber-400 bg-amber-500/12'
                        : 'text-fg-muted hover:bg-bg-subtle hover:text-fg-primary'
                    }`}
                  >
                    {s.is_locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    title="Edit Mapel"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(s)}
                    title="Hapus Mapel"
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
        subtitle={activeClass?.name}
        badge={editing ? 'Edit' : 'Baru'}
        showShortcutHint
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !name.trim()}
              onClick={(e) => void handleSave(e)}
            >
              {saving ? 'Menyimpan...' : 'Simpan Mapel'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nama Mata Pelajaran
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editing) setSlug(slugifySubject(e.target.value));
                }}
                placeholder="Contoh: Konsentrasi Keahlian RPL"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Slug URL
              </label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(slugifySubject(e.target.value))}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 font-mono text-xs text-fg-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Warna Identitas Mapel
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-9 w-12 rounded-lg border border-border-line cursor-pointer bg-transparent"
                />
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="flex-1 rounded-xl border border-border-line bg-bg-canvas px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nama Guru Pengajar
              </label>
              <input
                type="text"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Contoh: Andre Ramadan, S.Kom"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nomor WhatsApp Guru
              </label>
              <input
                type="text"
                value={teacherWa}
                onChange={(e) => setTeacherWa(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
              Pilih Ikon Mapel
            </label>
            <div className="grid grid-cols-8 gap-1.5">
              {SUBJECT_ICON_OPTIONS.map((key) => {
                const OptIcon = getSubjectIcon(key);
                const selected = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIcon(key)}
                    title={key}
                    className={`flex items-center justify-center rounded-xl border p-2.5 transition-colors cursor-pointer ${
                      selected
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border-line bg-bg-canvas text-fg-secondary hover:bg-bg-subtle'
                    }`}
                  >
                    <OptIcon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isLocked}
              onChange={(e) => setIsLocked(e.target.checked)}
              className="rounded accent-accent"
            />
            <span>Kunci mata pelajaran (tandai sebagai arsip/terkunci)</span>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteSubject}
        title={`Hapus Mapel "${deleteTarget?.name || ''}"?`}
        description={
          deleteTarget ? (
            <p>
              Seluruh <strong>{materialCounts.get(deleteTarget.id) || 0} materi</strong> dan{' '}
              <strong>{assignmentCounts.get(deleteTarget.id) || 0} tugas</strong> di mata pelajaran
              ini akan ikut terhapus permanen.
            </p>
          ) : null
        }
        confirmLabel="Hapus Permanen"
        tone="danger"
      />
    </div>
  );
}
