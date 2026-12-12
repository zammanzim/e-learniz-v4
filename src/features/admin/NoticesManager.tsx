import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Clock,
  ExternalLink,
  PartyPopper,
  Pencil,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  formatWibDateTime,
  fromWibDatetimeLocalInput,
  toWibDatetimeLocalInput,
} from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import type { NoticeVariant, SystemNotice } from '@/types/database';

const VARIANT_STYLES: Record<NoticeVariant, string> = {
  info: 'border-blue-500/25 bg-blue-500/8 text-blue-700 dark:text-blue-300',
  warning: 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  urgent: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  celebration: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
};

export function NoticesManager() {
  const { activeClass, profile, isClassAdmin, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SystemNotice | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [variant, setVariant] = useState<NoticeVariant>('info');
  const [globalScope, setGlobalScope] = useState(false);
  const [actionText, setActionText] = useState('');
  const [actionUrl, setActionUrl] = useState('');
  const [expiresLocal, setExpiresLocal] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SystemNotice | null>(null);

  const { data: notices = [], isLoading } = useQuery({
    queryKey: ['admin-notices', classId],
    enabled: Boolean(classId && isClassAdmin),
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

  if (!isClassAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const invalidateNotices = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-notices', classId] }),
      queryClient.invalidateQueries({ queryKey: ['system-notices-active', classId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] }),
    ]);
  };

  function openCreate() {
    setEditing(null);
    setTitle('');
    setMessage('');
    setVariant('info');
    setGlobalScope(false);
    setActionText('');
    setActionUrl('');
    setExpiresLocal('');
    setFormOpen(true);
  }

  function openEdit(item: SystemNotice) {
    setEditing(item);
    setTitle(item.title);
    setMessage(item.message || '');
    setVariant(item.variant);
    setGlobalScope(item.class_id === null);
    setActionText(item.action_text || '');
    setActionUrl(item.action_url || '');
    setExpiresLocal(toWibDatetimeLocalInput(item.expires_at));
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        class_id: isSuperAdmin && globalScope ? null : classId,
        author_id: profile?.id ?? null,
        variant,
        title: title.trim(),
        message: message.trim(),
        action_text: actionText.trim(),
        action_url: actionUrl.trim(),
        expires_at: fromWibDatetimeLocalInput(expiresLocal),
      };

      if (editing) {
        const { error } = await supabase
          .from('system_notices')
          .update(payload)
          .eq('id', editing.id);
        if (error) throw error;
        toast('System Notice berhasil diperbarui!', 'success');
      } else {
        const { error } = await supabase
          .from('system_notices')
          .insert({ ...payload, is_active: true });
        if (error) throw error;
        toast('System Notice berhasil dipasang!', 'success');
      }

      setFormOpen(false);
      await invalidateNotices();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan notice.', 'error');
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
    await invalidateNotices();
  }

  async function confirmRemoveNotice() {
    if (!deleteTarget) return;
    const { error } = await supabase.from('system_notices').delete().eq('id', deleteTarget.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Banner dihapus.', 'info');
    await invalidateNotices();
  }

  const nowIso = new Date().toISOString();
  const PreviewIcon =
    variant === 'urgent' || variant === 'warning'
      ? AlertTriangle
      : variant === 'celebration'
        ? PartyPopper
        : Bell;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">Banner Pengumuman Sistem</h2>
          <p className="text-xs text-fg-muted">
            Tampilkan banner penting di bagian paling atas Beranda siswa dengan opsi kedaluwarsa.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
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
          {notices.map((n) => {
            const isExpired = Boolean(n.expires_at && n.expires_at <= nowIso);
            const isCurrentlyLive = n.is_active && !isExpired;
            const canModify = isSuperAdmin || n.class_id !== null;

            return (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-line bg-bg-surface p-4 shadow-2xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        isCurrentlyLive
                          ? 'bg-emerald-500'
                          : isExpired
                            ? 'bg-amber-500'
                            : 'bg-zinc-400'
                      }`}
                    />
                    <span className="text-sm font-bold text-fg-primary">{n.title}</span>
                    <span className="rounded bg-bg-subtle px-2 py-0.5 text-[10px] uppercase font-semibold text-fg-muted">
                      {n.variant}
                    </span>
                    {isExpired && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] font-semibold">
                        <Clock className="h-2.5 w-2.5" />
                        Kedaluwarsa
                      </span>
                    )}
                    {n.class_id === null && (
                      <span className="rounded bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-semibold">
                        Global Semua Kelas
                      </span>
                    )}
                  </div>
                  {n.message && <p className="text-xs text-fg-secondary">{n.message}</p>}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-fg-muted">
                    {n.expires_at && <span>Berakhir: {formatWibDateTime(n.expires_at)} WIB</span>}
                    {n.action_url && (
                      <a
                        href={n.action_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-accent hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {n.action_text || n.action_url}
                      </a>
                    )}
                  </div>
                </div>

                {canModify ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button variant="secondary" size="xs" onClick={() => void toggleActive(n)}>
                      <Power className="h-3.5 w-3.5" />
                      {n.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => openEdit(n)}
                      title="Edit Banner"
                      className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(n)}
                      title="Hapus Banner"
                      className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-fg-muted italic shrink-0">
                    Dikelola Super Admin
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit System Notice' : 'Pasang System Notice Baru'}
        icon={Bell}
        badge={editing ? 'Edit' : 'Baru'}
        showShortcutHint
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !title.trim()}
              onClick={(e) => void handleSave(e)}
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Pasang Sekarang'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {/* Live Preview Banner */}
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
              Pratinjau di Beranda Siswa
            </span>
            <div
              className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 ${VARIANT_STYLES[variant]}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <PreviewIcon className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold">{title.trim() || 'Judul Banner Pengumuman'}</span>
                  {message.trim() && <span className="ml-1.5 opacity-90">{message.trim()}</span>}
                </div>
              </div>
              {actionUrl.trim() && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-black/10 dark:bg-white/10 px-2.5 py-1 text-xs font-semibold">
                  <span>{actionText.trim() || 'Buka'}</span>
                  <ExternalLink className="h-3 w-3" />
                </span>
              )}
            </div>
          </div>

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
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Gaya Warna
              </label>
              <Dropdown
                value={variant}
                onChange={(v) => setVariant(v as NoticeVariant)}
                options={[
                  { value: 'info', label: 'Info (Biru)' },
                  { value: 'warning', label: 'Peringatan (Kuning)' },
                  { value: 'urgent', label: 'Mendesak (Merah)' },
                  { value: 'celebration', label: 'Apresiasi (Hijau)' },
                ]}
                searchable={false}
              />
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
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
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
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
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
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-xs text-fg-primary focus:border-accent focus:outline-none"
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
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmRemoveNotice}
        title="Hapus System Notice?"
        description={
          <p>
            Banner <strong>&ldquo;{deleteTarget?.title}&rdquo;</strong> akan dihapus permanen.
          </p>
        }
        confirmLabel="Hapus Banner"
        tone="danger"
      />
    </div>
  );
}
