import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  ChevronRight,
  Clock,
  Info,
  LayoutDashboard,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatRelativeWibTime, formatWibDateTime } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Sheet } from '@/components/ui/Sheet';
import { ActionFab } from '@/components/ui/ActionFab';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import {
  normalizeEditorContentToHtml,
  RichContentEditor,
} from '@/components/editor/RichContentEditor';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import {
  MediaAttachmentUploader,
  useDeferredMediaAttachments,
} from '@/components/media/MediaAttachmentUploader';
import type { Announcement, AnnouncementCategory } from '@/types/database';

const CATEGORY_META: Record<
  AnnouncementCategory,
  {
    label: string;
    badgeClass: string;
    accentBarClass: string;
    icon: typeof Info;
  }
> = {
  info: {
    label: 'Informasi',
    badgeClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400',
    accentBarClass: 'bg-blue-500',
    icon: Info,
  },
  important: {
    label: 'Penting',
    badgeClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    accentBarClass: 'bg-rose-500',
    icon: AlertTriangle,
  },
  event: {
    label: 'Kegiatan',
    badgeClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
    accentBarClass: 'bg-violet-500',
    icon: Calendar,
  },
  schedule: {
    label: 'Perubahan Jadwal',
    badgeClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    accentBarClass: 'bg-amber-500',
    icon: Megaphone,
  },
};

export function AnnouncementsSection() {
  const { activeClass, profile, canManageActiveClassContent, canAdminActiveClass, isStaff } =
    useAuth();
  const { t, prefs } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const classId = activeClass?.id ?? null;

  const [categoryFilter, setCategoryFilter] = useState<'all' | AnnouncementCategory>('all');
  const [detailItem, setDetailItem] = useState<Announcement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('info');
  const [contentRaw, setContentRaw] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const media = useDeferredMediaAttachments();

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

  const availableCategories = useMemo(() => {
    const set = new Set<AnnouncementCategory>();
    announcements.forEach((a) => set.add(a.category));
    return Array.from(set);
  }, [announcements]);

  const visibleAnnouncements = useMemo(
    () =>
      categoryFilter === 'all'
        ? announcements
        : announcements.filter((a) => a.category === categoryFilter),
    [announcements, categoryFilter],
  );

  function openCreate() {
    setEditing(null);
    setTitle('');
    setCategory('info');
    setContentRaw('');
    media.reset([]);
    setIsPinned(false);
    setFormOpen(true);
  }

  function openEdit(item: Announcement) {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setContentRaw(item.content_html);
    media.reset(item.attachments || []);
    setIsPinned(item.is_pinned);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    media.reset([]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !title.trim() || saving) return;
    setSaving(true);
    let newlyUploadedPaths: string[] = [];
    try {
      const { finalAttachments, uploadedPaths } = await media.uploadPending(
        'announcements',
        classId,
      );
      newlyUploadedPaths = uploadedPaths;

      const html = normalizeEditorContentToHtml(contentRaw);
      const payload = {
        class_id: classId,
        author_id: profile?.id ?? null,
        category,
        title: title.trim(),
        summary: stripHtmlToExcerpt(html, 120),
        content_html: html,
        attachments: finalAttachments,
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

      await media.finalizeAfterDbSave();
      setFormOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['announcements', classId] });
    } catch (err) {
      await media.rollbackUploaded(newlyUploadedPaths);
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
    <section className="space-y-3">
      {/* Header Pengumuman Kelas (tanpa kotak pembungkus luar) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Megaphone className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-fg-primary truncate">
                {t('announcements_title')}
              </h2>
              <span className="rounded-full bg-bg-surface border border-border-line px-2 py-0.5 text-[11px] font-bold text-fg-secondary">
                {announcements.length}
              </span>
            </div>
            <p className="text-xs text-fg-muted mt-0.5 truncate">
              Info & pembaruan terbaru {activeClass?.name}
            </p>
          </div>
        </div>

        {canManageActiveClassContent && (
          <Button size="xs" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            {t('add_announcement')}
          </Button>
        )}
      </div>

      {/* Category Filter Strip (Muncul jika ada lebih dari 1 kategori) */}
      {availableCategories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`shrink-0 rounded-xl border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'border-accent bg-accent text-accent-fg shadow-2xs'
                : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
            }`}
          >
            Semua ({announcements.length})
          </button>
          {availableCategories.map((cat) => {
            const meta = CATEGORY_META[cat] || CATEGORY_META.info;
            const CatIcon = meta.icon;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 inline-flex items-center gap-1 rounded-xl border px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-accent/40 bg-accent-soft text-accent'
                    : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
                }`}
              >
                <CatIcon className="h-3 w-3" />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Daftar Per-Card Pengumuman */}
      {isLoading ? (
        <div className="space-y-3">
          <SkeletonCard rows={2} />
          <SkeletonCard rows={2} />
        </div>
      ) : visibleAnnouncements.length === 0 ? (
        <div className="rounded-2xl border border-border-line bg-bg-surface shadow-2xs">
          <EmptyState
            icon={Megaphone}
            title="Belum Ada Pengumuman"
            description="Pengumuman terbaru untuk kelas ini akan muncul di sini."
          />
        </div>
      ) : (
        <div key={categoryFilter} className="space-y-3 elz-view-enter">
          {visibleAnnouncements.map((item) => {
            const meta = CATEGORY_META[item.category] || CATEGORY_META.info;
            const CatIcon = meta.icon;
            const excerpt = item.summary || stripHtmlToExcerpt(item.content_html, 150);
            const relativeTime = formatRelativeWibTime(item.created_at, prefs.locale);
            const exactTime = formatWibDateTime(item.created_at, prefs.locale);

            return (
              <article
                key={item.id}
                onClick={() => setDetailItem(item)}
                className={`group relative overflow-hidden rounded-2xl border bg-bg-surface p-4 shadow-2xs cursor-pointer space-y-2.5 elz-card-hover ${
                  item.is_pinned
                    ? 'border-border-strong hover:border-accent/55 hover:shadow-sm'
                    : 'border-border-line hover:border-border-strong hover:shadow-xs'
                }`}
              >
                    {/* Colored Left Accent Rail */}
                    <span
                      className={`absolute left-0 top-0 bottom-0 w-1 ${meta.accentBarClass}`}
                    />

                    <div className="pl-1.5 space-y-2.5">
                      {/* Row 1: Category + Pin + Scope Badges */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            <CatIcon className="h-3 w-3 shrink-0" />
                            <span>{meta.label}</span>
                          </span>
                          {item.is_pinned && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[11px] font-semibold">
                              <Pin className="h-3 w-3 shrink-0" />
                              Dipin
                            </span>
                          )}
                          {item.class_id === null && (
                            <span className="rounded-lg bg-bg-subtle border border-border-line text-fg-secondary px-2 py-0.5 text-[11px] font-medium">
                              Semua Kelas
                            </span>
                          )}
                        </div>

                        {relativeTime && (
                          <span className="rounded-md bg-bg-subtle px-2 py-0.5 text-[10px] font-semibold text-fg-secondary shrink-0">
                            {relativeTime}
                          </span>
                        )}
                      </div>

                      {/* Row 2: Title & Summary */}
                      <div>
                        <h3 className="text-sm sm:text-[15px] font-bold text-fg-primary leading-snug group-hover:text-accent transition-colors">
                          {item.title}
                        </h3>
                        {excerpt && (
                          <p className="text-xs sm:text-[13px] text-fg-secondary mt-1 line-clamp-3 leading-relaxed">
                            {excerpt}
                          </p>
                        )}
                      </div>

                      {/* Row 3: Media Strip */}
                      {item.attachments?.length > 0 && (
                        <div onClick={(e) => e.stopPropagation()}>
                          <MediaAttachmentStrip attachments={item.attachments} />
                        </div>
                      )}

                      {/* Row 4: Dedicated Clear Time & Action Footer */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-line/70">
                        <div className="flex items-center gap-2 text-[11px] text-fg-secondary min-w-0">
                          <span className="inline-flex items-center gap-1.5 font-mono font-medium truncate">
                            <Clock className="h-3.5 w-3.5 text-fg-muted shrink-0" />
                            <span className="truncate">{exactTime}</span>
                          </span>
                          {item.attachments?.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-fg-muted shrink-0">
                              <Paperclip className="h-3 w-3" />
                              {item.attachments.length}
                            </span>
                          )}
                        </div>

                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-accent shrink-0">
                          <span>{t('read_more')}</span>
                          <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
        </div>
      )}

      {/* Sheet Baca Detail Pengumuman */}
      <Sheet
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.title || 'Pengumuman'}
        subtitle={
          detailItem ? formatWibDateTime(detailItem.created_at, prefs.locale) : undefined
        }
        icon={detailItem ? (CATEGORY_META[detailItem.category] || CATEGORY_META.info).icon : Megaphone}
        badge={
          detailItem ? (CATEGORY_META[detailItem.category] || CATEGORY_META.info).label : null
        }
        badgeTone="info"
        size="default"
        selectable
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
      </Sheet>

      {/* Sheet Tambah / Edit Pengumuman */}
      <Sheet
        open={formOpen}
        onClose={closeForm}
        title={editing ? 'Edit Pengumuman' : 'Buat Pengumuman Kelas'}
        subtitle={activeClass?.name}
        icon={Megaphone}
        badge={editing ? 'Edit' : 'Baru'}
        showShortcutHint
        size="default"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={saving} onClick={closeForm}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !title.trim()}
              onClick={(e) => void handleSubmit(e)}
            >
              {media.uploadProgress
                ? `Mengunggah ${media.uploadProgress.current}/${media.uploadProgress.total}...`
                : saving
                  ? 'Menyimpan...'
                  : editing
                    ? 'Simpan Perubahan'
                    : 'Terbitkan'}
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
            <RichContentEditor value={contentRaw} onChange={setContentRaw} minRows={5} />
          </div>

          {classId && (
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Lampiran Foto / Dokumen (Cloudflare R2)
              </label>
              <MediaAttachmentUploader
                attachments={media.attachments}
                pendingFiles={media.pendingFiles}
                onRemoveAttachment={media.removeAttachment}
                onAddPendingFiles={media.addPendingFiles}
                onRemovePendingFile={media.removePendingFile}
                uploadStatuses={media.uploadStatuses}
                uploadProgress={media.uploadProgress}
                disabled={saving}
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
      </Sheet>

      {/* Smart FAB Aksi Cepat Beranda (khusus Guru/Pengurus) */}
      <ActionFab
        actions={[
          {
            id: 'new-ann',
            label: 'Buat Pengumuman',
            icon: Megaphone,
            onClick: openCreate,
            primary: true,
            hidden: !canManageActiveClassContent,
          },
          {
            id: 'edit-sched',
            label: 'Atur Jadwal',
            icon: CalendarClock,
            to: '/admin/schedule',
            hidden: !canAdminActiveClass,
          },
          {
            id: 'admin-studio',
            label: 'Studio Admin',
            icon: LayoutDashboard,
            to: '/admin',
            hidden: !isStaff,
          },
        ]}
      />
    </section>
  );
}
