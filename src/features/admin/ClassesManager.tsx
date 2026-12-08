import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type { ClassRoom } from '@/types/database';

export function ClassesManager() {
  const { isSuperAdmin, refreshClasses } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRoom | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [homeroomTeacher, setHomeroomTeacher] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(1);
  const [saving, setSaving] = useState(false);

  const { data: allClasses = [], isLoading } = useQuery({
    queryKey: ['admin-all-classes'],
    enabled: isSuperAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .order('display_order', { ascending: true })
        .order('id', { ascending: true });
      if (error) throw error;
      return (data || []) as ClassRoom[];
    },
  });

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
    setFormOpen(true);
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
        const { error } = await supabase.from('classes').insert(payload);
        if (error) throw error;
        toast('Kelas baru berhasil dibuat.', 'success');
      }

      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-all-classes'] });
      await refreshClasses();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan kelas.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: ClassRoom) {
    if (
      !window.confirm(
        `Hapus kelas "${c.name}"? Semua mapel, materi, dan tugas di kelas ini akan terhapus!`,
      )
    ) {
      return;
    }
    const { error } = await supabase.from('classes').delete().eq('id', c.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Kelas dihapus.', 'info');
    await queryClient.invalidateQueries({ queryKey: ['admin-all-classes'] });
    await refreshClasses();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">Manajemen Seluruh Kelas</h2>
          <p className="text-xs text-fg-muted">
            Khusus Super Admin: kelola daftar kelas aktif di platform E-Learniz v4.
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {allClasses.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border-line bg-bg-surface p-4"
            >
              <div>
                <div className="flex items-center gap-2">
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
                </div>
                <div className="text-xs text-fg-muted mt-0.5">
                  Slug: <span className="font-mono">{c.slug}</span> • TA {c.academic_year}
                  {c.homeroom_teacher ? ` • Wali: ${c.homeroom_teacher}` : ''}
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(c)}
                  className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(c)}
                  className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Kelas' : 'Tambah Kelas Baru'}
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
    </div>
  );
}
