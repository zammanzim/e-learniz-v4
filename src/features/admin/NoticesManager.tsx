import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Plus, Power, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  formatWibDateTime,
  fromWibDatetimeLocalInput,
} from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import type { NoticeVariant, SystemNotice } from '@/types/database';

export function NoticesManager() {
  const { activeClass, profile, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [variant, setVariant] = useState<NoticeVariant>('info');
  const [globalScope, setGlobalScope] = useState(false);
  const [actionText, setActionText] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [expiresLocal, setExpiresLocal] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: notices = [], isLoading } = useQuery({
    queryKey: ['admin-notices', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('system_notices')
        .select('*')
        .or(`class_id.eq.${classId},class_id.is.null`)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as SystemNotice[];
    },
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !title.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('system_notices').insert({
        class_id: isSuperAdmin && globalScope ? null : classId,
        author_id: profile?.id ?? null,
        variant,
        title: title.trim(),
        message: message.trim(),
        action_text: actionText.trim(),
        action_url: actionUrl.trim(),
        is_active: true,
        expires_at: fromWibDatetimeLocalInput(expiresLocal),
      });
      if (error) throw error;
      toast('System Notice berhasil dipasang!', 'success');
      setFormOpen(false);
      setTitle('');
      setMessage('');
      setActionText('');
      setActionUrl('');
      setExpiresLocal('');
      await queryClient.invalidateQueries({ queryKey: ['admin-notices', classId] });
      await queryClient.invalidateQueries({ queryKey: ['system-notices-active', classId] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal membuat notice.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item: SystemNotice) {
    const { error } = await supabase
      .from('system_notices')
      .update({ is_active: !item.is_active })
      .eq('id', item.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ['admin-notices', classId] });
    await queryClient.invalidateQueries({ queryKey: ['system-notices-active', classId] });
  }

  async function removeNotice(item: SystemNotice) {
    if (!window.confirm(`Hapus banner "${item.title}"?`)) return;
    const { error } = await supabase.from('system_notices').delete().eq('id', item.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Banner dihapus.', 'info');
    await queryClient.invalidateQueries({ queryKey: ['admin-notices', classId] });
    await queryClient.invalidateQueries({ queryKey: ['system-notices-active', classId] });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">Banner Pengumuman Sistem</h2>
          <p className="text-xs text-fg-muted">
            Tampilkan banner penting di bagian paling atas Beranda siswa.
          </p>
        </div>
        <Button size="sm" onClick={() => setFormOpen(true)}>
          <Plus className="h-4 w-4" />
          Pasang Banner
        </Button>
      </div>

      {isLoading ? (
        <SkeletonCard rows={3} />
      ) : notices.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Belum Ada System Notice"
          description="Pasang banner saat ada ujian mendadak, rapat kelas, atau informasi mendesak."
        />
      ) : (
        <div className="space-y-2.5">
          {notices.map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-line bg-bg-surface p-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      n.is_active ? 'bg-emerald-500' : 'bg-zinc-400'
                    }`}
                  />
                  <span className="text-sm font-bold text-fg-primary">{n.title}</span>
                  <span className="rounded bg-bg-subtle px-2 py-0.5 text-[10px] uppercase font-semibold text-fg-muted">
                    {n.variant}
                  </span>
                  {n.class_id === null && (
                    <span className="rounded bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-semibold">
                      Global Semua Kelas
                    </span>
                  )}
                </div>
                {n.message && <p className="text-xs text-fg-secondary">{n.message}</p>}
                {n.expires_at && (
                  <p className="text-[11px] text-fg-muted">
                    Berakhir: {formatWibDateTime(n.expires_at)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void toggleActive(n)}
                >
                  <Power className="h-3.5 w-3.5" />
                  {n.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                </Button>
                <button
                  type="button"
                  onClick={() => void removeNotice(n)}
                  className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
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
        title="Pasang System Notice Baru"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !title.trim()}
              onClick={(e) => void handleCreate(e)}
            >
              {saving ? 'Menyimpan...' : 'Pasang Sekarang'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Judul Singkat
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Persiapan ASAS Pekan Depan!"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Gaya Warna
              </label>
              <select
                value={variant}
                onChange={(e) => setVariant(e.target.value as NoticeVariant)}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-sm text-fg-primary"
              >
                <option value="info">Info (Biru)</option>
                <option value="warning">Peringatan (Kuning)</option>
                <option value="urgent">Mendesak (Merah)</option>
                <option value="celebration">Apresiasi (Hijau)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Pesan Tambahan
            </label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Cek seluruh materi terbaru pada halaman Mata Pelajaran..."
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Label Tombol Aksi (Opsional)
              </label>
              <input
                type="text"
                value={actionText}
                onChange={(e) => setActionText(e.target.value)}
                placeholder="Buka Info"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-xs text-fg-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                URL Tombol Aksi (Opsional)
              </label>
              <input
                type="url"
                value={actionUrl}
                onChange={(e) => setActionUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-xs text-fg-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Otomatis Berakhir Pada (Opsional, WIB)
            </label>
            <input
              type="datetime-local"
              value={expiresLocal}
              onChange={(e) => setExpiresLocal(e.target.value)}
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
            />
          </div>

          {isSuperAdmin && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
              <input
                type="checkbox"
                checked={globalScope}
                onChange={(e) => setGlobalScope(e.target.checked)}
                className="rounded accent-accent"
              />
              <span>Tampilkan di seluruh kelas (Global Broadcast)</span>
            </label>
          )}
        </form>
      </Modal>
    </div>
  );
}
