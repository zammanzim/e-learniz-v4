import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Eye,
  FileStack,
  Grid3X3,
  HardDrive,
  Lock,
  Sparkles,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime, getDeadlineStatus } from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useVisitors } from '@/features/visitors/VisitorContext';
import { useToast } from '@/components/ui/ToastContext';
import { Button, SkeletonCard } from '@/components/ui/Primitives';
import type {
  Assignment,
  AssignmentProgress,
  Subject,
  SystemNotice,
  UserProfile,
} from '@/types/database';

export function AdminOverview() {
  const { activeClass, isClassAdmin } = useAuth();
  const { visitors, onlineKeys, openVisitorModal } = useVisitors();
  const { toast } = useToast();
  const classId = activeClass?.id ?? null;

  const { data, isLoading } = useQuery({
    queryKey: ['admin-overview-v2', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [
        studentsRes,
        subjectsRes,
        materialsRes,
        assignmentsRes,
        announcementsRes,
        noticesRes,
      ] = await Promise.all([
        supabase
          .from('users')
          .select('id, full_name, nickname, absence_no, is_claimed, has_secret')
          .eq('class_id', classId!)
          .eq('role', 'student')
          .eq('is_active', true)
          .order('absence_no', { ascending: true, nullsFirst: false })
          .order('full_name', { ascending: true }),
        supabase
          .from('subjects')
          .select('id, name, color, slug')
          .eq('class_id', classId!),
        supabase.from('materials').select('id').eq('class_id', classId!),
        supabase
          .from('assignments')
          .select('id, subject_id, title, due_at, is_pinned, created_at')
          .eq('class_id', classId!)
          .order('created_at', { ascending: false }),
        supabase.from('announcements').select('id').eq('class_id', classId!),
        supabase
          .from('system_notices')
          .select('*')
          .eq('is_active', true)
          .or(`class_id.eq.${classId},class_id.is.null`)
          .order('created_at', { ascending: false }),
      ]);

      const students = (studentsRes.data || []) as Pick<
        UserProfile,
        'id' | 'full_name' | 'nickname' | 'absence_no' | 'is_claimed' | 'has_secret'
      >[];
      const subjects = (subjectsRes.data || []) as Pick<Subject, 'id' | 'name' | 'color' | 'slug'>[];
      const assignments = (assignmentsRes.data || []) as Pick<
        Assignment,
        'id' | 'subject_id' | 'title' | 'due_at' | 'is_pinned' | 'created_at'
      >[];

      let progressRows: Pick<AssignmentProgress, 'user_id' | 'assignment_id'>[] = [];
      if (assignments.length > 0 && students.length > 0) {
        const { data: pData } = await supabase
          .from('assignment_progress')
          .select('user_id, assignment_id')
          .in(
            'assignment_id',
            assignments.map((a) => a.id),
          )
          .eq('is_done', true);
        progressRows = (pData || []) as Pick<AssignmentProgress, 'user_id' | 'assignment_id'>[];
      }

      const activeStudentIdSet = new Set(students.map((s) => s.id));
      const doneByAssignment = new Map<number, Set<number>>();
      progressRows.forEach((row) => {
        if (!activeStudentIdSet.has(row.user_id)) return;
        const set = doneByAssignment.get(row.assignment_id) || new Set<number>();
        set.add(row.user_id);
        doneByAssignment.set(row.assignment_id, set);
      });

      const nowIso = new Date().toISOString();
      const activeNotices = ((noticesRes.data || []) as SystemNotice[]).filter(
        (n) => !n.expires_at || n.expires_at > nowIso,
      );

      return {
        students,
        subjects,
        assignments,
        doneByAssignment,
        totalMaterials: (materialsRes.data || []).length,
        totalAnnouncements: (announcementsRes.data || []).length,
        activeNotices,
      };
    },
  });

  const analytics = useMemo(() => {
    const students = data?.students || [];
    const assignments = data?.assignments || [];
    const subjects = data?.subjects || [];
    const doneByAssignment = data?.doneByAssignment || new Map<number, Set<number>>();

    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const totalStudents = students.length;
    const claimedStudents = students.filter((s) => s.is_claimed).length;
    const pinProtectedStudents = students.filter((s) => s.has_secret).length;
    const unclaimedStudents = totalStudents - claimedStudents;
    const claimedPct = totalStudents > 0 ? Math.round((claimedStudents / totalStudents) * 100) : 0;

    let totalCells = totalStudents * assignments.length;
    let doneCells = 0;

    const assignmentStats = assignments.map((a) => {
      const doneSet = doneByAssignment.get(a.id) || new Set<number>();
      doneCells += doneSet.size;
      const pct = totalStudents > 0 ? Math.round((doneSet.size / totalStudents) * 100) : 0;
      const deadline = getDeadlineStatus(a.due_at, false, 'id');
      return {
        assignment: a,
        subject: subjectMap.get(a.subject_id),
        doneCount: doneSet.size,
        pendingCount: Math.max(0, totalStudents - doneSet.size),
        doneSet,
        pct,
        deadline,
      };
    });

    const avgCompletionPct = totalCells > 0 ? Math.round((doneCells / totalCells) * 100) : 0;
    const urgentTasksCount = assignmentStats.filter(
      (x) => (x.deadline.urgency === 'soon' || x.deadline.urgency === 'overdue') && x.pct < 100,
    ).length;

    // Prioritaskan tugas yang deadline mendekat/lewat & belum 100%, lalu ketuntasan terendah
    const attentionTasks = [...assignmentStats]
      .filter((x) => x.pct < 100)
      .sort((a, b) => {
        const rank = (u: string) => (u === 'soon' ? 0 : u === 'overdue' ? 1 : 2);
        const ra = rank(a.deadline.urgency);
        const rb = rank(b.deadline.urgency);
        if (ra !== rb) return ra - rb;
        return a.pct - b.pct;
      })
      .slice(0, 5);

    return {
      totalStudents,
      claimedStudents,
      pinProtectedStudents,
      unclaimedStudents,
      claimedPct,
      avgCompletionPct,
      urgentTasksCount,
      attentionTasks,
      totalSubjects: subjects.length,
      totalAssignments: assignments.length,
    };
  }, [data]);

  async function copyPendingReminder(taskId: number) {
    const item = analytics.attentionTasks.find((x) => x.assignment.id === taskId);
    if (!item || !data) return;

    const pendingStudents = data.students.filter((st) => !item.doneSet.has(st.id));
    if (pendingStudents.length === 0) {
      toast('Semua siswa sudah menuntaskan tugas ini!', 'success');
      return;
    }

    const lines = [
      `*Pengingat Tugas — ${activeClass?.name || 'Kelas'}*`,
      `Mapel: ${item.subject?.name || '-'}`,
      `Tugas: *${item.assignment.title}*`,
      item.assignment.due_at
        ? `Tenggat: ${formatWibDateTime(item.assignment.due_at)} WIB`
        : null,
      '',
      `Belum selesai (${pendingStudents.length}/${data.students.length} siswa):`,
      ...pendingStudents.map(
        (st, idx) => `${idx + 1}. ${st.absence_no ? `[#${st.absence_no}] ` : ''}${st.full_name}`,
      ),
      '',
      'Silakan segera dikerjakan & centang progresnya di E-Learniz v4.',
    ].filter((l): l is string => l !== null);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast(`Rekap WA (${pendingStudents.length} siswa belum tuntas) disalin!`, 'success');
    } catch {
      toast('Gagal menyalin ke clipboard browser.', 'error');
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonCard rows={1} />
          <SkeletonCard rows={1} />
          <SkeletonCard rows={1} />
          <SkeletonCard rows={1} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7">
            <SkeletonCard rows={4} />
          </div>
          <div className="lg:col-span-5">
            <SkeletonCard rows={4} />
          </div>
        </div>
      </div>
    );
  }

  const cards = [
    {
      label: 'Siswa & Adopsi Akun',
      value: `${analytics.totalStudents}`,
      sub: `${analytics.claimedStudents} aktif (${analytics.claimedPct}%) • ${analytics.pinProtectedStudents} PIN`,
      progress: analytics.claimedPct,
      icon: Users,
      to: isClassAdmin ? '/admin/users' : undefined,
    },
    {
      label: 'Ketuntasan Tugas Kelas',
      value: `${analytics.avgCompletionPct}%`,
      sub: `${analytics.totalAssignments} tugas aktif${analytics.urgentTasksCount > 0 ? ` • ${analytics.urgentTasksCount} perlu dikejar` : ''}`,
      progress: analytics.avgCompletionPct,
      icon: CheckSquare,
      to: '/admin/matrix',
    },
    {
      label: 'Konten Akademik',
      value: `${(data?.totalMaterials ?? 0) + analytics.totalAssignments + (data?.totalAnnouncements ?? 0)}`,
      sub: `${analytics.totalSubjects} mapel • ${data?.totalMaterials ?? 0} materi • ${data?.totalAnnouncements ?? 0} info`,
      icon: FileStack,
      to: '/admin/content',
    },
    {
      label: 'Pengunjung Tercatat',
      value: `${visitors.length}`,
      sub: `${onlineKeys.size} perangkat sedang online sekarang`,
      icon: Eye,
      onClick: openVisitorModal,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          const inner = (
            <div className="rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong p-4 transition-all h-full flex flex-col justify-between space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="h-9 w-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                {(c.to || c.onClick) && <ArrowUpRight className="h-4 w-4 text-fg-muted" />}
              </div>
              <div>
                <div className="text-2xl font-bold text-fg-primary tracking-tight">{c.value}</div>
                <div className="text-xs font-semibold text-fg-secondary mt-0.5">{c.label}</div>
                <div className="text-[11px] text-fg-muted mt-0.5">{c.sub}</div>
                {c.progress !== undefined && (
                  <div className="h-1.5 w-full rounded-full bg-bg-subtle overflow-hidden mt-2.5">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-300"
                      style={{ width: `${c.progress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          );

          if (c.to) {
            return (
              <Link key={c.label} to={c.to} className="block">
                {inner}
              </Link>
            );
          }
          if (c.onClick) {
            return (
              <button
                key={c.label}
                type="button"
                onClick={c.onClick}
                className="block w-full text-left cursor-pointer"
              >
                {inner}
              </button>
            );
          }
          return <div key={c.label}>{inner}</div>;
        })}
      </div>

      {/* Main Control Center 2-Column Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Kiri: Pantauan Tugas Prioritas */}
        <section className="lg:col-span-7 rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-fg-primary flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-accent" />
                Tugas Perlu Perhatian
              </h2>
              <p className="text-xs text-fg-muted mt-0.5">
                Diurutkan berdasarkan tenggat terdekat & tingkat ketuntasan paling rendah.
              </p>
            </div>
            <Link
              to="/admin/matrix"
              className="text-xs font-semibold text-accent hover:underline shrink-0"
            >
              Buka Matriks →
            </Link>
          </div>

          {analytics.attentionTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-line bg-bg-canvas/60 py-8 px-4 text-center space-y-1">
              <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto" />
              <div className="text-xs font-semibold text-fg-primary">
                Semua Tugas Tuntas 100% atau Belum Ada Tugas Aktif
              </div>
              <p className="text-[11px] text-fg-muted">
                Tidak ada tugas dengan ketuntasan di bawah 100% saat ini.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {analytics.attentionTasks.map((item) => (
                <div
                  key={item.assignment.id}
                  className="rounded-xl border border-border-line bg-bg-canvas/60 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.subject && (
                          <span
                            className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: `${item.subject.color}18`,
                              color: item.subject.color,
                            }}
                          >
                            {item.subject.name}
                          </span>
                        )}
                        {item.deadline.label && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                              item.deadline.urgency === 'overdue'
                                ? 'text-rose-500'
                                : item.deadline.urgency === 'soon'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-fg-muted'
                            }`}
                          >
                            <Clock className="h-3 w-3" />
                            {item.deadline.label}
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-fg-primary truncate">
                        {item.assignment.title}
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => void copyPendingReminder(item.assignment.id)}
                      title="Salin daftar siswa yang belum selesai dalam format WhatsApp"
                      className="shrink-0"
                    >
                      <Copy className="h-3 w-3" />
                      Rekap WA
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-fg-secondary font-medium">
                        {item.doneCount}/{analytics.totalStudents} siswa tuntas ({item.pct}%)
                      </span>
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        {item.pendingCount} belum
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-bg-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ${
                          item.pct >= 75
                            ? 'bg-emerald-500'
                            : item.pct >= 40
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                        }`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Kanan: Kesehatan Kelas, System Notice Aktif & Pintasan */}
        <div className="lg:col-span-5 space-y-4">
          {/* Status Akun & Notice */}
          <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3.5 shadow-2xs">
            <h2 className="text-sm font-bold text-fg-primary flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Ringkasan Operasional
            </h2>

            {analytics.unclaimedStudents > 0 ? (
              <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5 text-xs">
                <div className="text-amber-800 dark:text-amber-300">
                  <strong>{analytics.unclaimedStudents} siswa</strong> belum pernah masuk/mengklaim
                  akun di kelas ini.
                </div>
                {isClassAdmin && (
                  <Link
                    to="/admin/users"
                    className="font-semibold text-amber-700 dark:text-amber-300 underline shrink-0"
                  >
                    Cek
                  </Link>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                Seluruh siswa aktif di kelas ini sudah mengklaim akunnya.
              </div>
            )}

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-fg-secondary flex items-center gap-1.5">
                  <Bell className="h-3.5 w-3.5 text-accent" />
                  Banner Aktif ({data?.activeNotices.length ?? 0})
                </span>
                {isClassAdmin && (
                  <Link to="/admin/notices" className="text-accent font-semibold hover:underline">
                    Kelola →
                  </Link>
                )}
              </div>

              {data?.activeNotices.length ? (
                <div className="space-y-1.5">
                  {data.activeNotices.slice(0, 3).map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border-line bg-bg-canvas/70 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-fg-primary truncate">{n.title}</span>
                      <span className="rounded bg-bg-subtle px-1.5 py-0.5 text-[10px] uppercase font-semibold text-fg-muted shrink-0">
                        {n.variant}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-fg-muted">
                  Tidak ada System Notice yang sedang tampil di Beranda siswa.
                </p>
              )}
            </div>
          </section>

          {/* Aksi Cepat Studio Admin */}
          <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm font-bold text-fg-primary">Pintasan Kontrol</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              <Link
                to="/admin/content"
                className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                  <FileStack className="h-4 w-4 text-accent" />
                  Pusat Kelola Konten (Tugas, Materi, Info)
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
              </Link>

              <Link
                to="/admin/matrix"
                className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                  <Grid3X3 className="h-4 w-4 text-accent" />
                  Matriks Progres & Ekspor CSV/WA
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
              </Link>

              <Link
                to="/admin/subjects"
                className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                  <BookOpen className="h-4 w-4 text-accent" />
                  Atur Mata Pelajaran & Urutan
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
              </Link>

              {isClassAdmin && (
                <>
                  <Link
                    to="/admin/schedule"
                    className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                      <CalendarClock className="h-4 w-4 text-accent" />
                      Editor Jadwal, Seragam & Piket
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
                  </Link>

                  <Link
                    to="/admin/users"
                    className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                      <Lock className="h-4 w-4 text-accent" />
                      Import Siswa, Absen & Reset PIN
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
                  </Link>

                  <Link
                    to="/admin/storage"
                    className="flex items-center justify-between rounded-xl border border-border-line bg-bg-canvas/60 hover:border-accent px-3.5 py-2.5 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-xs font-semibold text-fg-primary">
                      <HardDrive className="h-4 w-4 text-accent" />
                      Monitor & Bersihkan Storage R2
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-fg-muted" />
                  </Link>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
