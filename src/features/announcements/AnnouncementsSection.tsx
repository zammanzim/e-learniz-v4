import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Info,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';
import {
  normalizeEditorContentToHtml,
  RichContentEditor,
} from '@/components/editor/RichContentEditor';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import { MediaAttachmentUploader } from '@/components/media/MediaAttachmentUploader';
import type { Announcement, AnnouncementCategory, MediaAttachment } from '@/types/database';

const CATEGORY_META: Record<
  AnnouncementCategory,
  { label: string; badgeClass: string; icon: typeof Info }
> = {
  info: {
    label: 'Informasi',
    badgeClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    icon: Info,
  },
  important: {
    label: 'Penting',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    icon: AlertTriangle,
  },
  event: {
    label: 'Kegiatan',
    badgeClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    icon: Calendar,
  },
  schedule: {
    label: 'Perubahan Jadwal',
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    icon: Megaphone,
  },
};

export function AnnouncementsSection() {
  const { activeClass, profile, canManageActiveClassContent } = useAuth();
  const { t, prefs } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const classId = activeClass?.id ?? null;

  const [detailItem, setDetailItem] = useState<Announcement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('info');
  const [contentRaw, setContentRaw] = useState('');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: announcements = [], isLoading } = useQuery({
    queryKey: ['announcements', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .or(`class_id.eq.${classId},class_id.is.null`)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data || []) as Announcement[];
    },
  });

  function openCreate() {
    setEditing(null);
    setTitle('');
    setCategory('info');
    setContentRaw('');
    setAttachments([]);
    setIsPinned(false);
    setFormOpen(true);
  }

  function openEdit(item: Announcement) {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setContentRaw(item.content_html);
    setAttachments(item.attachments || []);
    setIsPinned(item.is_pinned);
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !title.trim()) return;
    setSaving(true);
    try {
      const html = normalizeEditorContentToHtml(contentRaw);
      const payload = {
        class_id: classId,
        author_id: profile?.id ?? null,
        category,
        title: title.trim(),
        summary: stripHtmlToExcerpt(html, 120),
        content_html: html,
        attachments,
        is_pinned: isPinned,
      };

      if (editing) {
        const { error } = await supabase
          .from('announcements')
          .update(payload)
          .eq('id', editing.id);
        if (error) throw error;
        toast('Pengumuman diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('announcements').insert(payload);
        if (error) throw error;
        toast('Pengumuman baru diterbitkan.', 'success');
      }

      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['announcements', classId] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: Announcement) {
    if (!window.confirm(`Hapus pengumuman "${item.title}"?`)) return;
    const { error } = await supabase.from('announcements').delete().eq('id', item.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Pengumuman dihapus.', 'info');
    setDetailItem(null);
    await queryClient.invalidateQueries({ queryKey: ['announcements', classId] });
  }

  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-bold text-fg-primary">{t('announcements_title')}</h2>
          <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-[11px] font-semibold text-fg-muted">
            {announcements.length}
          </span>
        </div>

        {canManageActiveClassContent && (
          <Button size="xs" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            {t('add_announcement')}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <SkeletonCard rows={2} />
          <SkeletonCard rows={2} />
        </div>
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Belum Ada Pengumuman"
          description="Pengumuman terbaru untuk kelas ini akan muncul di sini."
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((item, idx) => {
            const meta = CATEGORY_META[item.category] || CATEGORY_META.info;
            const excerpt = item.summary || stripHtmlToExcerpt(item.content_html, 150);

            return (
              <motion.article
                key={item.id}
                layout="position"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.04, 0.24),
                  ease: EASE_OUT_EXPO,
                }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => setDetailItem(item)}
                className="group rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm p-4 transition-colors cursor-pointer space-y-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    {item.is_pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[11px] font-semibold">
                        <Pin className="h-3 w-3" />
                        Dipin
                      </span>
                    )}
                    {item.class_id === null && (
                      <span className="rounded-full bg-bg-subtle text-fg-muted px-2 py-0.5 text-[11px] font-medium">
                        Semua Kelas
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] text-fg-muted shrink-0">
                    {formatWibDateTime(item.created_at, prefs.locale)}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-fg-primary group-hover:text-accent transition-colors">
                    {item.title}
                  </h3>
                  {excerpt && (
                    <p className="text-xs text-fg-secondary mt-1 line-clamp-3 leading-relaxed">
                      {excerpt}
                    </p>
                  )}
                </div>

                {item.attachments?.length > 0 && (
                  <div onClick={(e) => e.stopPropagation()}>
                    <MediaAttachmentStrip attachments={item.attachments} />
                  </div>
                )}
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Modal Baca Detail Pengumuman */}
      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.title || 'Pengumuman'}
        subtitle={
          detailItem ? formatWibDateTime(detailItem.created_at, prefs.locale) : undefined
        }
        size="lg"
        footer={
          detailItem && canManageActiveClassContent ? (
            <>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void handleDelete(detailItem)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = detailItem;
                  setDetailItem(null);
                  openEdit(target);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            </>
          ) : undefined
        }
      >
        {detailItem && (
          <div className="space-y-4">
            <RichContentRenderer html={detailItem.content_html} />
            <MediaAttachmentStrip attachments={detailItem.attachments || []} />
          </div>
        )}
      </Modal>

      {/* Modal Tambah / Edit Pengumuman */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Pengumuman' : 'Buat Pengumuman Kelas'}
        subtitle={activeClass?.name}
        size="lg"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !title.trim()}
              onClick={(e) => void handleSubmit(e)}
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Terbitkan'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Judul Pengumuman
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Jadwal Praktik Lab RPL Besok..."
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              >
                <option value="info">Informasi</option>
                <option value="important">Penting</option>
                <option value="event">Kegiatan</option>
                <option value="schedule">Perubahan Jadwal</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Isi Pengumuman
            </label>
            <RichContentEditor
              value={contentRaw}
              onChange={setContentRaw}
              minRows={5}
            />
          </div>

          {classId && (
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Lampiran Foto / Dokumen (Cloudflare R2)
              </label>
              <MediaAttachmentUploader
                subfolder="announcements"
                classId={classId}
                value={attachments}
                onChange={setAttachments}
              />
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-border-strong accent-accent"
            />
            <span>Sematkan (Pin) di urutan paling atas</span>
          </label>
        </form>
      </Modal>
    </section>
  );
}
