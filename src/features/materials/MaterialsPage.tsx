import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  ExternalLink,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import { MaterialFormModal } from './MaterialFormModal';
import type { Material, Subject } from '@/types/database';

export function MaterialsPage() {
  const { activeClass, canManageActiveClassContent } = useAuth();
  const { t, prefs } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const classId = activeClass?.id ?? null;

  const [subjectFilter, setSubjectFilter] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [readingMaterial, setReadingMaterial] = useState<Material | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['materials-page', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [subjectsRes, materialsRes] = await Promise.all([
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true }),
        supabase
          .from('materials')
          .select('*')
          .eq('class_id', classId!)
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
      ]);
      return {
        subjects: (subjectsRes.data || []) as Subject[],
        materials: (materialsRes.data || []) as Material[],
      };
    },
  });

  const subjects = data?.subjects || [];
  const materials = data?.materials || [];

  const subjectMap = useMemo(() => {
    const map = new Map<number, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const countsBySubject = useMemo(() => {
    const counts = new Map<number, number>();
    materials.forEach((m) => {
      counts.set(m.subject_id, (counts.get(m.subject_id) || 0) + 1);
    });
    return counts;
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (subjectFilter !== 'all' && m.subject_id !== subjectFilter) return false;
      if (!q) return true;
      const subjName = subjectMap.get(m.subject_id)?.name.toLowerCase() || '';
      return (
        m.title.toLowerCase().includes(q) ||
        m.chapter.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        subjName.includes(q)
      );
    });
  }, [materials, subjectFilter, search, subjectMap]);

  async function handleDelete(item: Material) {
    if (!window.confirm(`Hapus materi "${item.title}"?`)) return;
    const { error } = await supabase.from('materials').delete().eq('id', item.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Materi dihapus.', 'info');
    setReadingMaterial(null);
    await queryClient.invalidateQueries({ queryKey: ['materials-page', classId] });
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg-primary">Materi Pelajaran</h1>
          <p className="text-xs sm:text-sm text-fg-muted mt-0.5">
            {materials.length} materi tersimpan di {countsBySubject.size} mata pelajaran aktif.
          </p>
        </div>

        {canManageActiveClassContent && (
          <Button
            size="sm"
            onClick={() => {
              setEditingMaterial(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Tambah Materi
          </Button>
        )}
      </div>

      {/* Search & Subject Chips */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search_placeholder')}
            className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2.5 text-sm text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSubjectFilter('all')}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              subjectFilter === 'all'
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
            }`}
          >
            {t('all_subjects')} ({materials.length})
          </button>

          {subjects
            .filter((s) => (countsBySubject.get(s.id) || 0) > 0)
            .map((s) => {
              const active = subjectFilter === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSubjectFilter(s.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-accent bg-accent-soft text-accent font-semibold'
                      : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.name}</span>
                  <span className="opacity-70">({countsBySubject.get(s.id) || 0})</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Material Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Materi Tidak Ditemukan"
          description="Belum ada materi pelajaran yang sesuai dengan filter pencarian saat ini."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AnimatePresence mode="popLayout" initial={false}>
            {filtered.map((mat, idx) => {
              const subj = subjectMap.get(mat.subject_id);
              const SubjIcon = getSubjectIcon(subj?.icon);
              const excerpt = mat.summary || stripHtmlToExcerpt(mat.content_html, 150);

              return (
                <motion.article
                  key={mat.id}
                  layout="position"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(idx * 0.025, 0.2),
                    ease: EASE_OUT_EXPO,
                  }}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => setReadingMaterial(mat)}
                  className="group flex flex-col justify-between rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm p-5 transition-colors cursor-pointer shadow-2xs space-y-3"
                >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {subj && (
                        <Link
                          to={`/mapel/${subj.slug}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold hover:opacity-85 truncate"
                          style={{
                            backgroundColor: `${subj.color}16`,
                            color: subj.color,
                          }}
                        >
                          <SubjIcon className="h-3 w-3 shrink-0" />
                          <span className="truncate">{subj.name}</span>
                        </Link>
                      )}
                      {mat.chapter && (
                        <span className="rounded-lg bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-secondary truncate">
                          {mat.chapter}
                        </span>
                      )}
                    </div>

                    {mat.is_pinned && (
                      <Pin className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    )}
                  </div>

                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-fg-primary group-hover:text-accent transition-colors">
                      {mat.title}
                    </h2>
                    {excerpt && (
                      <p className="text-xs text-fg-secondary mt-1 line-clamp-3 leading-relaxed">
                        {excerpt}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border-line/70 text-[11px] text-fg-muted">
                  <span>{formatWibDateTime(mat.created_at, prefs.locale)}</span>
                  <div className="flex items-center gap-2.5">
                    {mat.attachments?.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Paperclip className="h-3 w-3" />
                        {mat.attachments.length}
                      </span>
                    )}
                    {mat.external_links?.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <ExternalLink className="h-3 w-3" />
                        {mat.external_links.length}
                      </span>
                    )}
                  </div>
                </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Reader Modal */}
      <Modal
        open={Boolean(readingMaterial)}
        onClose={() => setReadingMaterial(null)}
        title={readingMaterial?.title || 'Materi Pelajaran'}
        subtitle={
          readingMaterial
            ? [
                subjectMap.get(readingMaterial.subject_id)?.name,
                readingMaterial.chapter,
                formatWibDateTime(readingMaterial.created_at, prefs.locale),
              ]
                .filter(Boolean)
                .join(' • ')
            : undefined
        }
        size="xl"
        footer={
          readingMaterial && canManageActiveClassContent ? (
            <>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void handleDelete(readingMaterial)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = readingMaterial;
                  setReadingMaterial(null);
                  setEditingMaterial(target);
                  setFormOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Materi
              </Button>
            </>
          ) : undefined
        }
      >
        {readingMaterial && (
          <div className="space-y-5">
            <RichContentRenderer html={readingMaterial.content_html} />

            {readingMaterial.external_links?.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border-line">
                <div className="text-xs font-semibold text-fg-secondary">Tautan Referensi</div>
                <div className="flex flex-wrap gap-2">
                  {readingMaterial.external_links.map((lnk, idx) => (
                    <a
                      key={`${lnk.url}-${idx}`}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-subtle hover:border-accent px-3 py-1.5 text-xs font-medium text-accent"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{lnk.label}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <MediaAttachmentStrip attachments={readingMaterial.attachments || []} />
          </div>
        )}
      </Modal>

      <MaterialFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        subjects={subjects}
        defaultSubjectId={subjectFilter === 'all' ? null : subjectFilter}
        editingMaterial={editingMaterial}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['materials-page', classId] });
        }}
      />
    </div>
  );
}
