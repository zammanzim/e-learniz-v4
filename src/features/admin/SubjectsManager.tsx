import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectIcon, SUBJECT_ICON_OPTIONS } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type { Subject } from '@/types/database';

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
  const [saving, setSaving] = useState(false);

  const { data: subjects = [], isLoading } = useQuery({
    queryKey: ['admin-subjects', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subjects')
        .select('*')
        .eq('class_id', classId!)
        .order('display_order', { ascending: true });
      if (error) throw error;
      return (data || []) as Subject[];
    },
  });

  function openCreate() {
    setEditing(null);
    setName('');
    setSlug('');
    setTeacherName('');
    setTeacherWa('');
    setIcon('book-open');
    setColor('#2563eb');
    setDisplayOrder(subjects.length + 1);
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
      await queryClient.invalidateQueries({ queryKey: ['admin-subjects', classId] });
      await queryClient.invalidateQueries({ queryKey: ['subjects', classId] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan mata pelajaran.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: Subject) {
    if (
      !window.confirm(
        `Hapus mata pelajaran "${s.name}"? Semua materi dan tugas di mapel ini akan ikut terhapus!`,
      )
    ) {
      return;
    }
    const { error } = await supabase.from('subjects').delete().eq('id', s.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Mata pelajaran dihapus.', 'info');
    await queryClient.invalidateQueries({ queryKey: ['admin-subjects', classId] });
    await queryClient.invalidateQueries({ queryKey: ['subjects', classId] });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">
            Daftar Mata Pelajaran ({subjects.length})
          </h2>
          <p className="text-xs text-fg-muted">
            Kelola nama mapel, pengajar, kontak WhatsApp, warna identitas, dan ikon.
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
          {subjects.map((s) => {
            const Icon = getSubjectIcon(s.icon);
            return (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border-line bg-bg-surface p-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${s.color}18`, color: s.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-fg-primary truncate">
                      {s.display_order}. {s.name}
                    </div>
                    <div className="text-xs text-fg-muted truncate">
                      {s.teacher_name || 'Belum ada guru'} •{' '}
                      <span className="font-mono">/{s.slug}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(s)}
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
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
        </form>
      </Modal>
    </div>
  );
}
