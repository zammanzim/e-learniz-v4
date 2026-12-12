import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime } from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Sheet } from '@/components/ui/Sheet';
import { ActionFab } from '@/components/ui/ActionFab';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import { MaterialCard } from './MaterialCard';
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
        <div key={String(subjectFilter)} className="grid grid-cols-1 md:grid-cols-2 gap-4 elz-view-enter">
          {filtered.map((mat) => (
            <MaterialCard
              key={mat.id}
              material={mat}
              subject={subjectMap.get(mat.subject_id)}
              onOpenDetail={() => setReadingMaterial(mat)}
            />
          ))}
        </div>
      )}

      {/* Reader Sheet */}
      <Sheet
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
        icon={BookOpen}
        badge={readingMaterial?.chapter || null}
        badgeTone="info"
        size="wide"
        selectable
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
      </Sheet>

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

      <ActionFab
        actions={[
          {
            id: 'add-material',
            label: 'Tambah Materi',
            icon: Plus,
            primary: true,
            hidden: !canManageActiveClassContent,
            onClick: () => {
              setEditingMaterial(null);
              setFormOpen(true);
            },
          },
        ]}
      />
    </div>
  );
}
