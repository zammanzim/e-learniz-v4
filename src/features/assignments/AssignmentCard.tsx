import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  FlaskConical,
  FolderKanban,
  Paperclip,
  Pin,
  Send,
  User,
  Users,
  Zap,
} from 'lucide-react';
import {
  formatRelativeWibTime,
  formatWibDateTime,
  getDeadlineStatus,
} from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { getSubjectIcon } from '@/lib/icons';
import { useTheme } from '@/features/personalization/ThemeContext';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import type {
  Assignment,
  AssignmentType,
  Material,
  Subject,
} from '@/types/database';

export const TASK_TYPE_META: Record<
  AssignmentType,
  { labelId: string; labelEn: string; icon: typeof User }
> = {
  individual: { labelId: 'Mandiri', labelEn: 'Individual', icon: User },
  group: { labelId: 'Kelompok', labelEn: 'Group', icon: Users },
  practice: { labelId: 'Praktikum', labelEn: 'Practice', icon: FlaskConical },
  project: { labelId: 'Proyek', labelEn: 'Project', icon: FolderKanban },
};

interface AssignmentCardProps {
  task: Assignment;
  subject?: Subject;
  relatedMaterial?: Material;
  isDone: boolean;
  isSchedulePriority: boolean;
  classDoneCount: number;
  totalStudents: number;
  showSubjectBadge?: boolean;
  onOpenDetail: () => void;
  onToggleDone: () => void;
  onOpenRelatedMaterial?: (material: Material) => void;
}

function getUpcomingDaysPill(dueIso: string, isId: boolean): string | null {
  const dueMs = new Date(dueIso).getTime();
  if (Number.isNaN(dueMs)) return null;
  const diffDays = Math.ceil((dueMs - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return null;
  return isId ? `${diffDays} hari lagi` : `${diffDays}d left`;
}

export function AssignmentCard({
  task,
  subject,
  relatedMaterial,
  isDone,
  isSchedulePriority,
  classDoneCount,
  totalStudents,
  showSubjectBadge = true,
  onOpenDetail,
  onToggleDone,
  onOpenRelatedMaterial,
}: AssignmentCardProps) {
  const { t, prefs } = useTheme();
  const isId = prefs.locale === 'id';

  const SubjIcon = getSubjectIcon(subject?.icon);
  const typeMeta = TASK_TYPE_META[task.task_type] || TASK_TYPE_META.individual;
  const TypeIcon = typeMeta.icon;
  const deadline = getDeadlineStatus(task.due_at, isDone, prefs.locale);
  const excerpt = stripHtmlToExcerpt(task.content_html, 155);
  const relativeCreated = formatRelativeWibTime(task.created_at, prefs.locale);
  const exactDue = task.due_at ? formatWibDateTime(task.due_at, prefs.locale) : '';
  const exactCreated = formatWibDateTime(task.created_at, prefs.locale);

  const safeDoneCount = Math.min(classDoneCount, totalStudents);
  const classPercent =
    totalStudents > 0 ? Math.round((safeDoneCount / totalStudents) * 100) : 0;

  // Tentukan warna left accent rail sesuai status / urgensi / warna mapel
  let railClass = '';
  let railStyle: React.CSSProperties | undefined;
  if (isDone) {
    railClass = 'bg-emerald-500';
  } else if (deadline.urgency === 'overdue') {
    railClass = 'bg-rose-500';
  } else if (deadline.urgency === 'soon') {
    railClass = 'bg-amber-500';
  } else if (subject?.color) {
    railStyle = { backgroundColor: subject.color };
  } else {
    railClass = 'bg-accent';
  }

  // Border card mengikuti status urgensi
  const cardToneClass = isDone
    ? 'border-emerald-500/25 bg-bg-surface/85 hover:border-emerald-500/45 hover:shadow-xs'
    : deadline.urgency === 'overdue'
      ? 'border-rose-500/35 bg-bg-surface hover:border-rose-500/55 hover:shadow-sm'
      : isSchedulePriority || task.is_pinned || deadline.urgency === 'soon'
        ? 'border-border-strong bg-bg-surface hover:border-accent/55 hover:shadow-sm'
        : 'border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm';

  // Pill status / tenggat kanan atas (tanpa duplikasi tanggal exact di footer)
  const renderTopStatusPill = () => {
    if (isDone) {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>{isId ? 'Tuntas' : 'Done'}</span>
        </span>
      );
    }

    if (deadline.urgency === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span>{deadline.label}</span>
        </span>
      );
    }

    if (deadline.urgency === 'soon') {
      return (
        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{deadline.label}</span>
        </span>
      );
    }

    if (task.due_at) {
      const daysPill = getUpcomingDaysPill(task.due_at, isId);
      if (daysPill) {
        return (
          <span className="inline-flex items-center gap-1 rounded-lg border border-border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-semibold text-fg-secondary shrink-0">
            <CalendarClock className="h-3 w-3 text-fg-muted shrink-0" />
            <span>{daysPill}</span>
          </span>
        );
      }
    }

    if (relativeCreated) {
      return (
        <span className="rounded-lg bg-bg-subtle px-2 py-0.5 text-[10px] font-semibold text-fg-secondary shrink-0">
          {relativeCreated}
        </span>
      );
    }

    return (
      <span className="rounded-lg bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-fg-muted shrink-0">
        {isId ? 'Tanpa tenggat' : 'No due date'}
      </span>
    );
  };

  return (
    <article
      onClick={onOpenDetail}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-4 sm:p-5 shadow-2xs cursor-pointer elz-card-hover ${cardToneClass}`}
    >
      {/* Colored Left Accent Rail */}
      <span
        className={`absolute left-0 top-0 bottom-0 w-1 ${railClass}`}
        style={railStyle}
      />

      {/* Top Content Area */}
      <div className="pl-2 space-y-3">
        {/* Row 1: Meta Badges + Prominent Deadline / Status Pill */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {showSubjectBadge && subject && (
              <Link
                to={`/mapel/${subject.slug}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold hover:opacity-85 transition-opacity max-w-full"
                style={{
                  backgroundColor: `${subject.color}18`,
                  color: subject.color,
                }}
              >
                <SubjIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">{subject.name}</span>
              </Link>
            )}

            <span className="inline-flex items-center gap-1 rounded-lg bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-secondary">
              <TypeIcon className="h-3 w-3 text-fg-muted shrink-0" />
              <span>{isId ? typeMeta.labelId : typeMeta.labelEn}</span>
            </span>

            {isSchedulePriority && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[11px] font-semibold">
                <Zap className="h-3 w-3 shrink-0" />
                <span>{t('priority_schedule_badge')}</span>
              </span>
            )}

            {task.is_pinned && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-accent-soft text-accent px-2 py-0.5 text-[11px] font-semibold">
                <Pin className="h-3 w-3 shrink-0" />
                <span>{isId ? 'Dipin' : 'Pinned'}</span>
              </span>
            )}
          </div>

          {renderTopStatusPill()}
        </div>

        {/* Row 2: Title & Excerpt */}
        <div>
          <h2
            className={`text-[15px] sm:text-base font-bold leading-snug tracking-[-0.01em] line-clamp-2 transition-colors ${
              isDone
                ? 'line-through text-fg-muted'
                : 'text-fg-primary group-hover:text-accent'
            }`}
          >
            {task.title}
          </h2>
          {excerpt && (
            <p className="text-xs sm:text-[13px] text-fg-secondary mt-1.5 line-clamp-2 leading-relaxed">
              {excerpt}
            </p>
          )}
        </div>

        {/* Row 3: Context Chips (Submission Note & Related Material) */}
        {(task.submission_note || relatedMaterial) && (
          <div className="space-y-1.5">
            {task.submission_note && (
              <div className="flex items-start gap-2 rounded-xl border border-border-line/80 bg-bg-canvas/75 px-2.5 py-1.5 text-[11px] text-fg-secondary">
                <Send className="h-3.5 w-3.5 text-fg-muted shrink-0 mt-0.5" />
                <span className="line-clamp-2 leading-snug">{task.submission_note}</span>
              </div>
            )}

            {relatedMaterial &&
              (onOpenRelatedMaterial ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenRelatedMaterial(relatedMaterial);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-accent/20 bg-accent-soft/45 hover:bg-accent-soft/75 px-2.5 py-1.5 text-[11px] font-medium text-fg-primary transition-colors text-left cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <BookOpen className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span className="truncate">
                      <span className="text-fg-muted">{isId ? 'Materi:' : 'Material:'}</span>{' '}
                      <span className="font-semibold">{relatedMaterial.title}</span>
                    </span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-accent shrink-0" />
                </button>
              ) : showSubjectBadge && subject ? (
                <Link
                  to={`/mapel/${subject.slug}`}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center justify-between gap-2 rounded-xl border border-accent/20 bg-accent-soft/45 hover:bg-accent-soft/75 px-2.5 py-1.5 text-[11px] font-medium text-fg-primary transition-colors"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <BookOpen className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span className="truncate">
                      <span className="text-fg-muted">{isId ? 'Materi:' : 'Material:'}</span>{' '}
                      <span className="font-semibold">{relatedMaterial.title}</span>
                    </span>
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-accent shrink-0" />
                </Link>
              ) : (
                <div className="flex items-center gap-1.5 rounded-xl border border-accent/20 bg-accent-soft/45 px-2.5 py-1.5 text-[11px] font-medium text-fg-primary">
                  <BookOpen className="h-3.5 w-3.5 text-accent shrink-0" />
                  <span className="truncate">
                    <span className="text-fg-muted">{isId ? 'Materi:' : 'Material:'}</span>{' '}
                    <span className="font-semibold">{relatedMaterial.title}</span>
                  </span>
                </div>
              ))}
          </div>
        )}

        {/* Row 4: Inline Compact Media Preview */}
        {task.attachments?.length > 0 && (
          <div onClick={(e) => e.stopPropagation()}>
            <MediaAttachmentStrip attachments={task.attachments} compact />
          </div>
        )}
      </div>

      {/* Bottom Footer Area: Class Progress + Exact Time + Prominent Toggle & CTA */}
      <div className="pl-2 pt-3 mt-4 border-t border-border-line/70 space-y-3">
        {/* Class Completion Progress + Exact Timestamp */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            {totalStudents > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-fg-secondary min-w-0">
                <Users className="h-3.5 w-3.5 text-fg-muted shrink-0" />
                <span className="truncate">
                  <strong className="font-semibold text-fg-primary tabular-nums">
                    {safeDoneCount}/{totalStudents}
                  </strong>{' '}
                  {isId ? 'siswa tuntas' : 'students done'}
                  <span className="text-fg-muted ml-1 tabular-nums">({classPercent}%)</span>
                </span>
              </span>
            ) : (
              <span />
            )}

            <span
              className={`inline-flex items-center gap-1 font-mono text-[10.5px] font-medium tabular-nums shrink-0 ${
                !isDone && deadline.urgency === 'overdue'
                  ? 'text-rose-600 dark:text-rose-400'
                  : !isDone && deadline.urgency === 'soon'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-fg-muted'
              }`}
              title={exactDue ? (isId ? 'Batas Waktu' : 'Due Date') : isId ? 'Dibuat Pada' : 'Posted'}
            >
              <Clock className="h-3 w-3 shrink-0 opacity-80" />
              <span>{exactDue || exactCreated}</span>
            </span>
          </div>

          {totalStudents > 0 && (
            <div
              className="h-1.5 w-full rounded-full bg-bg-subtle overflow-hidden"
              aria-label={`${classPercent}% siswa tuntas`}
            >
              <div
                className={`h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  classPercent >= 100 || isDone ? 'bg-emerald-500' : 'bg-accent'
                }`}
                style={{ width: `${classPercent}%` }}
              />
            </div>
          )}
        </div>

        {/* Action Row: Ergonomic Mark Done Toggle + Attachments + Read More */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDone();
            }}
            title={isDone ? (isId ? 'Batalkan Selesai' : 'Mark as Pending') : t('mark_done')}
            className={`group/btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 min-h-9 text-xs font-semibold transition-all active:scale-[0.96] cursor-pointer ${
              isDone
                ? 'border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                : 'border border-border-strong/90 bg-bg-canvas hover:border-accent hover:bg-accent-soft hover:text-accent text-fg-primary shadow-2xs'
            }`}
          >
            <span key={isDone ? 'checked' : 'unchecked'} className="block elz-check-pop">
              {isDone ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Circle className="h-4 w-4 text-fg-muted group-hover/btn:text-accent transition-colors" />
              )}
            </span>
            <span>{isDone ? (isId ? 'Tuntas' : t('completed_label')) : t('mark_done')}</span>
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {task.attachments?.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-fg-muted">
                <Paperclip className="h-3 w-3" />
                <span>{task.attachments.length}</span>
              </span>
            )}

            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-accent">
              <span>{t('read_more')}</span>
              <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
