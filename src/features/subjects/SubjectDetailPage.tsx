import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime, getDeadlineStatus } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO, SPRING_POP, SlidingTabPill } from '@/components/ui/MotionPrimitives';
import { RichContentRenderer } from '@/components/editor/RichContentRenderer';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import { MaterialFormModal } from '@/features/materials/MaterialFormModal';
import { AssignmentFormModal } from '@/features/assignments/AssignmentFormModal';
import type { DictKey } from '@/lib/i18n';
import type {
  Assignment,
  AssignmentProgress,
  Material,
  SchedulePeriod,
  Subject,
} from '@/types/database';

function formatWhatsappLink(phone: string): string | null {
  const digits = phone.replace(/\D+/g, '');
  if (!digits) return null;
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : `62${digits}`;
  return `https://wa.me/${normalized}`;
}

export function SubjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeClass, profile, canManageActiveClassContent } = useAuth();
  const { t, prefs } = useTheme();
  const { toast } = useToast();

  const classId = activeClass?.id ?? null;

  const [tab, setTab] = useState<'all' | 'materials' | 'assignments'>('all');
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [materialFormOpen, setMaterialFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [assignmentFormOpen, setAssignmentFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['subject-detail', classId, slug, profile?.id],
    enabled: Boolean(classId && slug),
    queryFn: async () => {
      const { data: allSubjects } = await supabase
        .from('subjects')
        .select('*')
        .eq('class_id', classId!)
        .order('display_order', { ascending: true });

      const subjects = (allSubjects || []) as Subject[];
      const subject = subjects.find((s) => s.slug === slug) || null;
      if (!subject) {
        return {
          subjects,
          subject: null,
          materials: [] as Material[],
          assignments: [] as Assignment[],
          weekdays: [] as number[],
          doneIds: new Set<number>(),
        };
      }

      const [materialsRes, assignmentsRes, periodsRes, progressRes] = await Promise.all([
        supabase
          .from('materials')
          .select('*')
          .eq('subject_id', subject.id)
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('assignments')
          .select('*')
          .eq('subject_id', subject.id)
          .order('is_pinned', { ascending: false })
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('schedule_periods')
          .select('weekday')
          .eq('class_id', classId!)
          .eq('subject_id', subject.id),
        profile
          ? supabase
              .from('assignment_progress')
              .select('*')
              .eq('user_id', profile.id)
              .eq('is_done', true)
          : Promise.resolve({ data: [] as AssignmentProgress[] }),
      ]);

      const weekdays = Array.from(
        new Set(((periodsRes.data || []) as Pick<SchedulePeriod, 'weekday'>[]).map((p) => p.weekday)),
      ).sort();

      const doneIds = new Set<number>(
        ((progressRes.data || []) as AssignmentProgress[]).map((p) => p.assignment_id),
      );

      return {
        subjects,
        subject,
        materials: (materialsRes.data || []) as Material[],
        assignments: (assignmentsRes.data || []) as Assignment[],
        weekdays,
        doneIds,
      };
    },
  });

  const toggleTask = useMutation({
    mutationFn: async ({ assignmentId, nextDone }: { assignmentId: number; nextDone: boolean }) => {
      if (!profile) {
        toast('Masuk akun siswa dulu untuk mencentang tugas.', 'info');
        navigate('/login');
        return;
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
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['subject-detail', classId, slug, profile?.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ['pending-tasks-badge', classId, profile?.id],
      });
    },
  });

  const subject = data?.subject ?? null;
  const materials = data?.materials || [];
  const assignments = data?.assignments || [];
  const doneIds = data?.doneIds || new Set<number>();

  const doneInSubject = useMemo(
    () => assignments.filter((a) => doneIds.has(a.id)).length,
    [assignments, doneIds],
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCard rows={3} />
        <SkeletonCard rows={3} />
      </div>
    );
  }

  if (!subject) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Mata Pelajaran Tidak Ditemukan"
        description="Mata pelajaran yang kamu tuju tidak terdaftar pada kelas aktif saat ini."
        action={
          <Link to="/mapel" className="text-xs font-semibold text-accent hover:underline">
            ← Kembali ke Semua Mapel
          </Link>
        }
      />
    );
  }

  const Icon = getSubjectIcon(subject.icon);
  const waUrl = subject.teacher_whatsapp ? formatWhatsappLink(subject.teacher_whatsapp) : null;
  const scheduleNames = (data?.weekdays || [])
    .map((d) => t(`day_short_${d}` as DictKey))
    .join(', ');

  return (
    <div className="space-y-6">
      <Link
        to="/mapel"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Semua Mata Pelajaran
      </Link>

      {/* Subject Hero Card */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div
              className="h-13 w-13 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${subject.color}18`, color: subject.color }}
            >
              <Icon className="h-6 w-6" />
            </div>

            <div className="space-y-1">
              <h1 className="text-xl font-bold text-fg-primary">{subject.name}</h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-fg-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-fg-muted" />
                  {subject.teacher_name || 'Pengajar belum diatur'}
                </span>
                {scheduleNames && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-fg-muted" />
                    Jadwal: {scheduleNames}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Chat WhatsApp Guru
              </a>
            )}

            {canManageActiveClassContent && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditingMaterial(null);
                    setMaterialFormOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Materi
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingAssignment(null);
                    setAssignmentFormOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tugas
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Quick Stats */}
        <div className="grid grid-cols-3 gap-3 pt-2 border-t border-border-line">
          <div className="rounded-xl bg-bg-subtle/60 px-3 py-2">
            <div className="text-[11px] text-fg-muted">Total Materi</div>
            <div className="text-sm font-bold text-fg-primary mt-0.5">{materials.length}</div>
          </div>
          <div className="rounded-xl bg-bg-subtle/60 px-3 py-2">
            <div className="text-[11px] text-fg-muted">Total Tugas</div>
            <div className="text-sm font-bold text-fg-primary mt-0.5">{assignments.length}</div>
          </div>
          <div className="rounded-xl bg-bg-subtle/60 px-3 py-2">
            <div className="text-[11px] text-fg-muted">Tugas Tuntas</div>
            <div className="text-sm font-bold text-fg-primary mt-0.5">
              {doneInSubject}/{assignments.length}
            </div>
          </div>
        </div>
      </section>

      {/* Content Filter Tabs dengan Sliding Pill */}
      <div className="inline-flex rounded-xl border border-border-line bg-bg-surface p-1 gap-1">
        {(
          [
            { key: 'all', label: `Semua (${materials.length + assignments.length})` },
            { key: 'materials', label: `Materi (${materials.length})` },
            { key: 'assignments', label: `Tugas (${assignments.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`relative rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                active ? 'text-accent-fg' : 'text-fg-secondary hover:text-fg-primary'
              }`}
            >
              {active && (
                <SlidingTabPill
                  layoutId="subject-detail-tab-pill"
                  className="bg-accent shadow-2xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Assignments Block */}
      {(tab === 'all' || tab === 'assignments') && assignments.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-fg-primary">Tugas Mata Pelajaran</h2>
          <div className="space-y-2.5">
            {assignments.map((task, idx) => {
              const isDone = doneIds.has(task.id);
              const deadline = getDeadlineStatus(task.due_at, isDone, prefs.locale);
              return (
                <motion.article
                  key={task.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(idx * 0.025, 0.2),
                    ease: EASE_OUT_EXPO,
                  }}
                  whileHover={{ y: -2 }}
                  onClick={() => setSelectedAssignment(task)}
                  className="flex items-start gap-3.5 rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm p-4 transition-colors cursor-pointer"
                >
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.78 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleTask.mutate({ assignmentId: task.id, nextDone: !isDone });
                    }}
                    className={`mt-0.5 cursor-pointer ${
                      isDone ? 'text-emerald-500' : 'text-fg-muted hover:text-accent'
                    }`}
                  >
                    <motion.span
                      key={isDone ? 'done' : 'todo'}
                      initial={{ scale: 0.55, rotate: -18 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={SPRING_POP}
                      className="block"
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </motion.span>
                  </motion.button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3
                        className={`text-sm font-bold ${
                          isDone ? 'line-through text-fg-muted' : 'text-fg-primary'
                        }`}
                      >
                        {task.title}
                      </h3>
                      {deadline.label && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            deadline.urgency === 'overdue'
                              ? 'text-rose-500'
                              : deadline.urgency === 'soon'
                                ? 'text-amber-500'
                                : 'text-fg-muted'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {deadline.label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-fg-secondary mt-1 line-clamp-2">
                      {stripHtmlToExcerpt(task.content_html, 150) || task.submission_note}
                    </p>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </section>
      )}

      {/* Materials Block */}
      {(tab === 'all' || tab === 'materials') && materials.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-fg-primary">Materi Pembelajaran</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {materials.map((mat, idx) => (
              <motion.article
                key={mat.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.025, 0.2),
                  ease: EASE_OUT_EXPO,
                }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => setSelectedMaterial(mat)}
                className="rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm p-4 transition-colors cursor-pointer space-y-2"
              >
                {mat.chapter && (
                  <span className="inline-block rounded-lg bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-secondary">
                    {mat.chapter}
                  </span>
                )}
                <h3 className="text-sm font-bold text-fg-primary">{mat.title}</h3>
                <p className="text-xs text-fg-secondary line-clamp-3">
                  {mat.summary || stripHtmlToExcerpt(mat.content_html, 140)}
                </p>
                <div className="text-[11px] text-fg-muted pt-1">
                  {formatWibDateTime(mat.created_at, prefs.locale)}
                </div>
              </motion.article>
            ))}
          </div>
        </section>
      )}

      {materials.length === 0 && assignments.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="Belum Ada Materi atau Tugas"
          description="Konten untuk mata pelajaran ini belum ditambahkan."
        />
      )}

      {/* Material Detail Modal */}
      <Modal
        open={Boolean(selectedMaterial)}
        onClose={() => setSelectedMaterial(null)}
        title={selectedMaterial?.title || 'Materi'}
        subtitle={selectedMaterial?.chapter || subject.name}
        size="xl"
        footer={
          selectedMaterial && canManageActiveClassContent ? (
            <>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  if (!window.confirm('Hapus materi ini?')) return;
                  await supabase.from('materials').delete().eq('id', selectedMaterial.id);
                  setSelectedMaterial(null);
                  void queryClient.invalidateQueries({
                    queryKey: ['subject-detail', classId, slug, profile?.id],
                  });
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = selectedMaterial;
                  setSelectedMaterial(null);
                  setEditingMaterial(target);
                  setMaterialFormOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            </>
          ) : undefined
        }
      >
        {selectedMaterial && (
          <div className="space-y-4">
            <RichContentRenderer html={selectedMaterial.content_html} />
            {selectedMaterial.external_links?.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {selectedMaterial.external_links.map((l, idx) => (
                  <a
                    key={idx}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-subtle px-3 py-1.5 text-xs font-medium text-accent"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {l.label}
                  </a>
                ))}
              </div>
            )}
            <MediaAttachmentStrip attachments={selectedMaterial.attachments || []} />
          </div>
        )}
      </Modal>

      {/* Assignment Detail Modal */}
      <Modal
        open={Boolean(selectedAssignment)}
        onClose={() => setSelectedAssignment(null)}
        title={selectedAssignment?.title || 'Tugas'}
        subtitle={
          selectedAssignment?.due_at
            ? `Tenggat: ${formatWibDateTime(selectedAssignment.due_at, prefs.locale)}`
            : subject.name
        }
        size="xl"
        footer={
          selectedAssignment && canManageActiveClassContent ? (
            <>
              <Button
                variant="danger"
                size="sm"
                onClick={async () => {
                  if (!window.confirm('Hapus tugas ini?')) return;
                  await supabase.from('assignments').delete().eq('id', selectedAssignment.id);
                  setSelectedAssignment(null);
                  void queryClient.invalidateQueries({
                    queryKey: ['subject-detail', classId, slug, profile?.id],
                  });
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = selectedAssignment;
                  setSelectedAssignment(null);
                  setEditingAssignment(target);
                  setAssignmentFormOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            </>
          ) : undefined
        }
      >
        {selectedAssignment && (
          <div className="space-y-4">
            {selectedAssignment.submission_note && (
              <div className="rounded-xl border border-border-line bg-bg-subtle/60 px-3.5 py-2.5 text-xs">
                <strong>Catatan Pengumpulan:</strong> {selectedAssignment.submission_note}
              </div>
            )}
            <RichContentRenderer html={selectedAssignment.content_html} />
            <MediaAttachmentStrip attachments={selectedAssignment.attachments || []} />
          </div>
        )}
      </Modal>

      <MaterialFormModal
        open={materialFormOpen}
        onClose={() => setMaterialFormOpen(false)}
        subjects={data?.subjects || [subject]}
        defaultSubjectId={subject.id}
        editingMaterial={editingMaterial}
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: ['subject-detail', classId, slug, profile?.id],
          });
        }}
      />

      <AssignmentFormModal
        open={assignmentFormOpen}
        onClose={() => setAssignmentFormOpen(false)}
        subjects={data?.subjects || [subject]}
        materials={materials}
        defaultSubjectId={subject.id}
        editingAssignment={editingAssignment}
        onSaved={() => {
          void queryClient.invalidateQueries({
            queryKey: ['subject-detail', classId, slug, profile?.id],
          });
        }}
      />
    </div>
  );
}
