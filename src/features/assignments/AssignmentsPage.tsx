import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  formatWibDateTime,
  getEffectiveScheduleTarget,
} from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Sheet } from '@/components/ui/Sheet';
import { ActionFab } from '@/components/ui/ActionFab';
import { SegmentedGlider } from '@/components/ui/SegmentedGlider';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import { AssignmentCard } from './AssignmentCard';
import { fetchClassAssignmentStats } from './assignmentProgress';
import { AssignmentFormModal } from './AssignmentFormModal';
import type {
  Assignment,
  AssignmentProgress,
  AssignmentType,
  Material,
  SchedulePeriod,
  Subject,
} from '@/types/database';

type TaskStatusTab = 'pending' | 'done' | 'all';

const TASK_TYPE_LABELS: Record<AssignmentType, string> = {
  individual: 'Mandiri',
  group: 'Kelompok',
  practice: 'Praktikum',
  project: 'Proyek',
};

export function AssignmentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeClass, profile, canManageActiveClassContent } = useAuth();
  const { t, prefs } = useTheme();
  const { toast } = useToast();

  const classId = activeClass?.id ?? null;

  const [statusTab, setStatusTab] = useState<TaskStatusTab>('pending');
  const statusTabsRef = useRef<HTMLDivElement>(null);
  const [subjectFilter, setSubjectFilter] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [detailAssignment, setDetailAssignment] = useState<Assignment | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);

  const scheduleTarget = useMemo(() => getEffectiveScheduleTarget(), []);

  const { data, isLoading } = useQuery({
    queryKey: ['assignments-page', classId, profile?.id],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [subjectsRes, assignmentsRes, materialsRes, periodsRes, progressRes] =
        await Promise.all([
          supabase
            .from('subjects')
            .select('*')
            .eq('class_id', classId!)
            .order('display_order', { ascending: true }),
          supabase
            .from('assignments')
            .select('*')
            .eq('class_id', classId!)
            .order('is_pinned', { ascending: false })
            .order('due_at', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: false }),
          supabase
            .from('materials')
            .select(
              'id, class_id, subject_id, chapter, title, summary, content_html, attachments, external_links, is_pinned, display_order, created_at, updated_at, author_id',
            )
            .eq('class_id', classId!),
          supabase
            .from('schedule_periods')
            .select('subject_id, weekday')
            .eq('class_id', classId!)
            .eq('weekday', scheduleTarget.weekday),
          profile
            ? supabase
                .from('assignment_progress')
                .select('*')
                .eq('user_id', profile.id)
                .eq('is_done', true)
            : Promise.resolve({ data: [] as AssignmentProgress[] }),
        ]);

      const assignmentsList = (assignmentsRes.data || []) as Assignment[];
      const classStats = await fetchClassAssignmentStats(
        classId!,
        assignmentsList.map((a) => a.id),
      );

      const scheduledSubjectIds = new Set<number>();
      ((periodsRes.data || []) as Pick<SchedulePeriod, 'subject_id'>[]).forEach((p) => {
        if (p.subject_id) scheduledSubjectIds.add(p.subject_id);
      });

      const doneIds = new Set<number>(
        ((progressRes.data || []) as AssignmentProgress[]).map((p) => p.assignment_id),
      );

      return {
        subjects: (subjectsRes.data || []) as Subject[],
        assignments: assignmentsList,
        materials: (materialsRes.data || []) as Material[],
        scheduledSubjectIds,
        doneIds,
        studentIdSet: classStats.studentIdSet,
        totalStudents: classStats.totalStudents,
        classDoneCounts: classStats.classDoneCounts,
      };
    },
  });

  const subjects = data?.subjects || [];
  const assignments = data?.assignments || [];
  const materials = data?.materials || [];
  const scheduledSubjectIds = data?.scheduledSubjectIds || new Set<number>();
  const doneIds = data?.doneIds || new Set<number>();
  const totalStudents = data?.totalStudents || 0;
  const classDoneCounts = data?.classDoneCounts || {};

  const subjectMap = useMemo(() => {
    const map = new Map<number, Subject>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const materialMap = useMemo(() => {
    const map = new Map<number, Material>();
    materials.forEach((m) => map.set(m.id, m));
    return map;
  }, [materials]);

  // Optimistic toggle selesai tugas
  const toggleMutation = useMutation({
    mutationFn: async ({ assignmentId, nextDone }: { assignmentId: number; nextDone: boolean }) => {
      if (!profile) {
        throw new Error('NOT_LOGGED_IN');
      }
      const { error } = await supabase.from('assignment_progress').upsert(
        {
          user_id: profile.id,
          assignment_id: assignmentId,
          is_done: nextDone,
          completed_at: nextDone ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id,assignment_id' },
      );
      if (error) throw error;
    },
    onMutate: async ({ assignmentId, nextDone }) => {
      if (!profile) return;
      const key = ['assignments-page', classId, profile.id];
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<typeof data>(key);
      if (prev) {
        const wasDone = prev.doneIds.has(assignmentId);
        const nextSet = new Set(prev.doneIds);
        if (nextDone) nextSet.add(assignmentId);
        else nextSet.delete(assignmentId);

        const nextClassCounts = { ...prev.classDoneCounts };
        if (prev.studentIdSet.has(profile.id) && wasDone !== nextDone) {
          const currentCount = nextClassCounts[assignmentId] || 0;
          nextClassCounts[assignmentId] = Math.max(
            0,
            Math.min(prev.totalStudents, currentCount + (nextDone ? 1 : -1)),
          );
        }

        queryClient.setQueryData(key, {
          ...prev,
          doneIds: nextSet,
          classDoneCounts: nextClassCounts,
        });
      }
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (err instanceof Error && err.message === 'NOT_LOGGED_IN') {
        toast('Masuk akun siswa dulu untuk mencentang progres tugasmu.', 'info');
        navigate('/login');
        return;
      }
      if (ctx?.prev && profile) {
        queryClient.setQueryData(['assignments-page', classId, profile.id], ctx.prev);
      }
      toast(err instanceof Error ? err.message : 'Gagal memperbarui status tugas.', 'error');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['assignments-page', classId, profile?.id] });
      void queryClient.invalidateQueries({
        queryKey: ['pending-tasks-badge', classId, profile?.id],
      });
    },
  });

  const totalCount = assignments.length;
  const completedCount = assignments.filter((a) => doneIds.has(a.id)).length;
  const pendingCount = totalCount - completedCount;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments
      .filter((a) => {
        const isDone = doneIds.has(a.id);
        if (statusTab === 'pending' && isDone) return false;
        if (statusTab === 'done' && !isDone) return false;
        if (subjectFilter !== 'all' && a.subject_id !== subjectFilter) return false;
        if (!q) return true;
        const subjName = subjectMap.get(a.subject_id)?.name.toLowerCase() || '';
        return (
          a.title.toLowerCase().includes(q) ||
          a.submission_note.toLowerCase().includes(q) ||
          subjName.includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const aSched = scheduledSubjectIds.has(a.subject_id) && !doneIds.has(a.id);
        const bSched = scheduledSubjectIds.has(b.subject_id) && !doneIds.has(b.id);
        if (aSched !== bSched) return aSched ? -1 : 1;
        return 0;
      });
  }, [assignments, doneIds, statusTab, subjectFilter, search, subjectMap, scheduledSubjectIds]);

  async function handleDelete(item: Assignment) {
    if (!window.confirm(`Hapus tugas "${item.title}"?`)) return;
    const { error } = await supabase.from('assignments').delete().eq('id', item.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Tugas dihapus.', 'info');
    setDetailAssignment(null);
    await queryClient.invalidateQueries({ queryKey: ['assignments-page', classId, profile?.id] });
    await queryClient.invalidateQueries({ queryKey: ['pending-tasks-badge', classId, profile?.id] });
  }

  return (
    <div className="space-y-5">
      {/* Header + Quick Add */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg-primary">Daftar Tugas</h1>
          <p className="text-xs sm:text-sm text-fg-muted mt-0.5">
            Pantau tenggat waktu dan tandai tugas yang sudah kamu selesaikan.
          </p>
        </div>

        {canManageActiveClassContent && (
          <Button
            size="sm"
            onClick={() => {
              setEditingAssignment(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Tambah Tugas
          </Button>
        )}
      </div>

      {/* Progress Summary Card */}
      <div className="rounded-2xl border border-border-line bg-bg-surface p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
              Progres Ketuntasan {profile ? `(${profile.nickname || profile.full_name})` : '(Mode Tamu)'}
            </div>
            <div className="text-lg font-bold text-fg-primary mt-0.5">
              {completedCount} dari {totalCount} Tugas Selesai ({percent}%)
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 px-3 py-1 font-semibold">
              {pendingCount} Belum
            </span>
            <span className="rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-3 py-1 font-semibold">
              {completedCount} Tuntas
            </span>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-bg-subtle overflow-hidden">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {/* Filter Bar: 3 Status Tabs dengan Pure-GPU Sliding Pill + Search + Subject Chips */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div
            ref={statusTabsRef}
            className="relative grid grid-cols-3 rounded-xl border border-border-line bg-bg-surface p-1 sm:w-80 shrink-0"
          >
            <SegmentedGlider
              containerRef={statusTabsRef}
              activeKey={statusTab}
              className="rounded-lg bg-accent shadow-2xs"
            />
            {(
              [
                { key: 'pending', label: `${t('tasks_pending')} (${pendingCount})` },
                { key: 'done', label: `${t('tasks_done')} (${completedCount})` },
                { key: 'all', label: `${t('tasks_all')} (${totalCount})` },
              ] as Array<{ key: TaskStatusTab; label: string }>
            ).map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-tab-key={tab.key}
                  onClick={() => setStatusTab(tab.key)}
                  className={`relative z-10 rounded-lg py-1.5 px-2 text-xs font-semibold transition-colors cursor-pointer truncate ${
                    active ? 'text-accent-fg' : 'text-fg-secondary hover:text-fg-primary'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative flex-1">
            <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search_placeholder')}
              className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSubjectFilter('all')}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              subjectFilter === 'all'
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
            }`}
          >
            {t('all_subjects')}
          </button>
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubjectFilter(s.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                subjectFilter === s.id
                  ? 'border-accent bg-accent-soft text-accent font-semibold'
                  : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Task Grid (1 kolom di HP, 2 kolom di desktop) */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
          <SkeletonCard rows={3} />
        </div>
      ) : sortedAndFiltered.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title={
            statusTab === 'pending'
              ? 'Semua Tugas Sudah Beres!'
              : 'Tidak Ada Tugas pada Filter Ini'
          }
          description={
            statusTab === 'pending'
              ? 'Tidak ada tanggungan tugas yang belum selesai saat ini.'
              : 'Coba ubah tab status atau kata kunci pencarian.'
          }
        />
      ) : (
        <div
          key={`${statusTab}-${subjectFilter}`}
          className="grid grid-cols-1 md:grid-cols-2 gap-4 elz-view-enter"
        >
          {sortedAndFiltered.map((task) => {
            const isDone = doneIds.has(task.id);
            const subj = subjectMap.get(task.subject_id);
            const relatedMaterial = task.material_id
              ? materialMap.get(task.material_id)
              : undefined;
            const isSchedulePriority = scheduledSubjectIds.has(task.subject_id) && !isDone;

            return (
              <AssignmentCard
                key={task.id}
                task={task}
                subject={subj}
                relatedMaterial={relatedMaterial}
                isDone={isDone}
                isSchedulePriority={isSchedulePriority}
                classDoneCount={classDoneCounts[task.id] || 0}
                totalStudents={totalStudents}
                onOpenDetail={() => setDetailAssignment(task)}
                onToggleDone={() =>
                  toggleMutation.mutate({ assignmentId: task.id, nextDone: !isDone })
                }
              />
            );
          })}
        </div>
      )}

      {/* Detail Tugas Sheet */}
      <Sheet
        open={Boolean(detailAssignment)}
        onClose={() => setDetailAssignment(null)}
        title={detailAssignment?.title || 'Detail Tugas'}
        subtitle={
          detailAssignment
            ? [
                subjectMap.get(detailAssignment.subject_id)?.name,
                TASK_TYPE_LABELS[detailAssignment.task_type],
                detailAssignment.due_at
                  ? `Tenggat: ${formatWibDateTime(detailAssignment.due_at, prefs.locale)}`
                  : 'Tanpa tenggat waktu',
              ]
                .filter(Boolean)
                .join(' • ')
            : undefined
        }
        icon={CheckSquare}
        badge={
          detailAssignment
            ? doneIds.has(detailAssignment.id)
              ? 'Tuntas'
              : TASK_TYPE_LABELS[detailAssignment.task_type]
            : null
        }
        badgeTone="info"
        size="wide"
        selectable
        footer={
          detailAssignment ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <Button
                variant={doneIds.has(detailAssignment.id) ? 'secondary' : 'primary'}
                size="sm"
                onClick={() =>
                  toggleMutation.mutate({
                    assignmentId: detailAssignment.id,
                    nextDone: !doneIds.has(detailAssignment.id),
                  })
                }
              >
                <CheckCircle2 className="h-4 w-4" />
                {doneIds.has(detailAssignment.id)
                  ? 'Tandai Belum Selesai'
                  : 'Tandai Tugas Selesai'}
              </Button>

              {canManageActiveClassContent && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => void handleDelete(detailAssignment)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const target = detailAssignment;
                      setDetailAssignment(null);
                      setEditingAssignment(target);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </div>
              )}
            </div>
          ) : undefined
        }
      >
        {detailAssignment && (
          <div className="space-y-4">
            {totalStudents > 0 && (() => {
              const doneCount = Math.min(classDoneCounts[detailAssignment.id] || 0, totalStudents);
              const pct = Math.round((doneCount / totalStudents) * 100);
              return (
                <div className="rounded-xl border border-border-line bg-bg-canvas/70 px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-fg-primary">
                      <Users className="h-3.5 w-3.5 text-accent" />
                      <span>Progres Sekelas</span>
                    </span>
                    <span className="font-mono font-semibold text-fg-secondary tabular-nums">
                      {doneCount}/{totalStudents} siswa ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-bg-subtle overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        pct >= 100 ? 'bg-emerald-500' : 'bg-accent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            {detailAssignment.submission_note && (
              <div className="rounded-xl border border-border-line bg-bg-subtle/60 px-3.5 py-2.5 text-xs text-fg-secondary">
                <strong className="text-fg-primary">Catatan Pengumpulan:</strong>{' '}
                {detailAssignment.submission_note}
              </div>
            )}

            {detailAssignment.material_id && materialMap.get(detailAssignment.material_id) && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent-soft/50 px-3.5 py-2.5 text-xs">
                <span className="flex items-center gap-2 font-medium text-fg-primary">
                  <BookOpen className="h-4 w-4 text-accent shrink-0" />
                  <span>
                    Materi Terkait:{' '}
                    <strong>{materialMap.get(detailAssignment.material_id)?.title}</strong>
                  </span>
                </span>
                <Link
                  to={`/mapel/${subjectMap.get(detailAssignment.subject_id)?.slug || ''}`}
                  onClick={() => setDetailAssignment(null)}
                  className="font-semibold text-accent hover:underline shrink-0"
                >
                  Buka Mapel →
                </Link>
              </div>
            )}

            <RichContentRenderer html={detailAssignment.content_html} />
            <MediaAttachmentStrip attachments={detailAssignment.attachments || []} />
          </div>
        )}
      </Sheet>

      <AssignmentFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        subjects={subjects}
        materials={materials}
        defaultSubjectId={subjectFilter === 'all' ? null : subjectFilter}
        editingAssignment={editingAssignment}
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: ['assignments-page', classId, profile?.id],
          });
          void queryClient.invalidateQueries({
            queryKey: ['pending-tasks-badge', classId, profile?.id],
          });
        }}
      />

      <ActionFab
        actions={[
          {
            id: 'add-task',
            label: 'Tambah Tugas',
            icon: Plus,
            primary: true,
            hidden: !canManageActiveClassContent,
            onClick: () => {
              setEditingAssignment(null);
              setFormOpen(true);
            },
          },
        ]}
      />
    </div>
  );
}
