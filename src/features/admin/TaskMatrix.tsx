import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCheck,
  Copy,
  Download,
  Grid3X3,
  Minus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime } from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type {
  Assignment,
  AssignmentProgress,
  Subject,
  UserProfile,
} from '@/types/database';

type CompletionFilter = 'all' | 'incomplete' | 'complete';
type StudentSort = 'absen' | 'lowest' | 'highest';

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function TaskMatrix() {
  const { activeClass, canManageActiveClassContent } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>('all');
  const [sortBy, setSortBy] = useState<StudentSort>('absen');
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-task-matrix', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [studentsRes, subjectsRes, assignmentsRes] = await Promise.all([
        supabase
          .from('users')
          .select('*')
          .eq('class_id', classId!)
          .eq('role', 'student')
          .eq('is_active', true)
          .order('absence_no', { ascending: true, nullsFirst: false })
          .order('full_name', { ascending: true }),
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true }),
        supabase
          .from('assignments')
          .select('*')
          .eq('class_id', classId!)
          .order('created_at', { ascending: false }),
      ]);

      const assignments = (assignmentsRes.data || []) as Assignment[];
      const assignmentIds = assignments.map((a) => a.id);

      let progressRows: AssignmentProgress[] = [];
      if (assignmentIds.length > 0) {
        const { data: pData } = await supabase
          .from('assignment_progress')
          .select('*')
          .in('assignment_id', assignmentIds)
          .eq('is_done', true);
        progressRows = (pData || []) as AssignmentProgress[];
      }

      const doneAtMap = new Map<string, string | null>();
      progressRows.forEach((p) => {
        doneAtMap.set(`${p.user_id}:${p.assignment_id}`, p.completed_at || p.updated_at || null);
      });

      return {
        students: (studentsRes.data || []) as UserProfile[],
        subjects: (subjectsRes.data || []) as Subject[],
        assignments,
        doneAtMap,
      };
    },
  });

  // Optimistic toggle agar klik beruntun terasa instan tanpa delay
  const toggleCell = useMutation({
    mutationFn: async ({
      userId,
      assignmentId,
      nextDone,
    }: {
      userId: number;
      assignmentId: number;
      nextDone: boolean;
    }) => {
      const { error } = await supabase.from('assignment_progress').upsert(
        {
          user_id: userId,
          assignment_id: assignmentId,
          is_done: nextDone,
          completed_at: nextDone ? new Date().toISOString() : null,
        },
        { onConflict: 'user_id,assignment_id' },
      );
      if (error) throw error;
    },
    onMutate: async ({ userId, assignmentId, nextDone }) => {
      const key = ['admin-task-matrix', classId];
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<typeof data>(key);
      if (prev) {
        const nextMap = new Map(prev.doneAtMap);
        const cellKey = `${userId}:${assignmentId}`;
        if (nextDone) nextMap.set(cellKey, new Date().toISOString());
        else nextMap.delete(cellKey);
        queryClient.setQueryData(key, { ...prev, doneAtMap: nextMap });
      }
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['admin-task-matrix', classId], ctx.prev);
      }
      toast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-task-matrix', classId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] });
    },
  });

  const students = data?.students || [];
  const subjects = data?.subjects || [];
  const allAssignments = data?.assignments || [];
  const doneAtMap = data?.doneAtMap || new Map<string, string | null>();

  const subjectMap = useMemo(() => {
    const m = new Map<number, Subject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  const visibleAssignments = useMemo(
    () =>
      subjectFilter === 'all'
        ? allAssignments
        : allAssignments.filter((a) => a.subject_id === Number(subjectFilter)),
    [allAssignments, subjectFilter],
  );

  const studentRows = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const mapped = students
      .filter((s) => {
        if (!q) return true;
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.nickname.toLowerCase().includes(q) ||
          String(s.absence_no || '').includes(q)
        );
      })
      .map((st) => {
        const doneCount = visibleAssignments.filter((a) =>
          doneAtMap.has(`${st.id}:${a.id}`),
        ).length;
        const pct =
          visibleAssignments.length > 0
            ? Math.round((doneCount / visibleAssignments.length) * 100)
            : 100;
        return { student: st, doneCount, pct };
      })
      .filter((row) => {
        if (completionFilter === 'incomplete') return row.doneCount < visibleAssignments.length;
        if (completionFilter === 'complete') return row.doneCount === visibleAssignments.length;
        return true;
      });

    if (sortBy === 'lowest') {
      mapped.sort((a, b) => a.pct - b.pct || a.doneCount - b.doneCount);
    } else if (sortBy === 'highest') {
      mapped.sort((a, b) => b.pct - a.pct || b.doneCount - a.doneCount);
    }
    return mapped;
  }, [students, studentSearch, visibleAssignments, doneAtMap, completionFilter, sortBy]);

  const summary = useMemo(() => {
    const totalStudents = students.length;
    const totalTasks = visibleAssignments.length;
    if (totalStudents === 0 || totalTasks === 0) {
      return { avgPct: 0, fullyDoneStudents: 0 };
    }
    let doneCells = 0;
    let fullyDoneStudents = 0;
    students.forEach((st) => {
      let c = 0;
      visibleAssignments.forEach((a) => {
        if (doneAtMap.has(`${st.id}:${a.id}`)) c++;
      });
      doneCells += c;
      if (c === totalTasks) fullyDoneStudents++;
    });
    return {
      avgPct: Math.round((doneCells / (totalStudents * totalTasks)) * 100),
      fullyDoneStudents,
    };
  }, [students, visibleAssignments, doneAtMap]);

  async function copyTaskWaRecap(task: Assignment) {
    const pending = students.filter((st) => !doneAtMap.has(`${st.id}:${task.id}`));
    const subjName = subjectMap.get(task.subject_id)?.name || '-';

    if (pending.length === 0) {
      toast(`Semua siswa sudah menuntaskan "${task.title}"!`, 'success');
      return;
    }

    const lines = [
      `*Rekap Tugas — ${activeClass?.name || 'Kelas'}*`,
      `Mapel: ${subjName}`,
      `Tugas: *${task.title}*`,
      task.due_at ? `Tenggat: ${formatWibDateTime(task.due_at)} WIB` : null,
      '',
      `Belum selesai (${pending.length}/${students.length} siswa):`,
      ...pending.map(
        (st, idx) => `${idx + 1}. ${st.absence_no ? `[#${st.absence_no}] ` : ''}${st.full_name}`,
      ),
      '',
      'Mohon segera dikerjakan & centang di E-Learniz v4.',
    ].filter((l): l is string => l !== null);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast(`Rekap WA (${pending.length} siswa belum tuntas) disalin!`, 'success');
    } catch {
      toast('Gagal menyalin ke clipboard.', 'error');
    }
  }

  async function copyOverallWaRecap() {
    if (visibleAssignments.length === 0) return;
    const filterLabel =
      subjectFilter === 'all'
        ? 'Semua Mapel'
        : subjectMap.get(Number(subjectFilter))?.name || 'Mapel';

    const incompleteList = students
      .map((st) => {
        const missing = visibleAssignments.filter((a) => !doneAtMap.has(`${st.id}:${a.id}`));
        return { student: st, missing };
      })
      .filter((x) => x.missing.length > 0)
      .sort((a, b) => b.missing.length - a.missing.length);

    if (incompleteList.length === 0) {
      toast('Seluruh siswa sudah 100% tuntas pada filter ini!', 'success');
      return;
    }

    const lines = [
      `*Rekap Ketuntasan Tugas — ${activeClass?.name || 'Kelas'}*`,
      `Filter: ${filterLabel} (${visibleAssignments.length} tugas)`,
      `Rata-rata kelas: ${summary.avgPct}% (${summary.fullyDoneStudents}/${students.length} tuntas semua)`,
      '',
      `Daftar siswa dengan tanggungan (${incompleteList.length} orang):`,
      ...incompleteList.map(
        (x, idx) =>
          `${idx + 1}. ${x.student.absence_no ? `[#${x.student.absence_no}] ` : ''}${x.student.full_name} — kurang ${x.missing.length} tugas`,
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast('Rekap ketuntasan keseluruhan siap ditempel ke WhatsApp!', 'success');
    } catch {
      toast('Gagal menyalin ke clipboard.', 'error');
    }
  }

  function handleExportCsv() {
    if (studentRows.length === 0 || visibleAssignments.length === 0) return;
    const header = [
      'No Absen',
      'Nama Lengkap',
      'Tuntas',
      'Total Tugas',
      'Persentase',
      ...visibleAssignments.map((a) => {
        const subj = subjectMap.get(a.subject_id)?.name;
        return subj ? `[${subj}] ${a.title}` : a.title;
      }),
    ];

    const rows = studentRows.map(({ student, doneCount, pct }) => [
      student.absence_no ?? '',
      student.full_name,
      doneCount,
      visibleAssignments.length,
      `${pct}%`,
      ...visibleAssignments.map((a) => (doneAtMap.has(`${student.id}:${a.id}`) ? 'Selesai' : 'Belum')),
    ]);

    const csv = [header, ...rows]
      .map((r) => r.map(escapeCsvCell).join(','))
      .join('\r\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `rekap-tugas-${activeClass?.slug || 'kelas'}-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast('File CSV rekap tugas berhasil diunduh.', 'success');
  }

  function requestBulkColumnAction(task: Assignment, markDone: boolean) {
    const targetStudents = studentRows.map((r) => r.student);
    if (targetStudents.length === 0) return;

    setConfirmState({
      title: markDone ? 'Tandai Semua Tuntas?' : 'Reset Progres Tugas Ini?',
      description: (
        <p>
          {markDone ? 'Tandai' : 'Batalkan status tuntas'} tugas{' '}
          <strong>&ldquo;{task.title}&rdquo;</strong> untuk{' '}
          <strong>{targetStudents.length} siswa</strong> yang tampil saat ini?
        </p>
      ),
      confirmLabel: markDone ? 'Tandai Semua Tuntas' : 'Reset Kolom',
      tone: markDone ? 'primary' : 'warning',
      onConfirm: async () => {
        const nowIso = new Date().toISOString();
        const rows = targetStudents.map((st) => ({
          user_id: st.id,
          assignment_id: task.id,
          is_done: markDone,
          completed_at: markDone ? nowIso : null,
        }));
        const { error } = await supabase
          .from('assignment_progress')
          .upsert(rows, { onConflict: 'user_id,assignment_id' });
        if (error) {
          toast(error.message, 'error');
          return;
        }
        toast(
          markDone
            ? `${targetStudents.length} siswa ditandai tuntas.`
            : `Progres ${targetStudents.length} siswa direset.`,
          'success',
        );
        await queryClient.invalidateQueries({ queryKey: ['admin-task-matrix', classId] });
        await queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] });
      },
    });
  }

  const subjectOptions = useMemo(
    () => [
      { value: 'all', label: `Semua Mapel (${allAssignments.length} Tugas)` },
      ...subjects.map((s) => ({
        value: String(s.id),
        label: `${s.name} (${allAssignments.filter((a) => a.subject_id === s.id).length})`,
      })),
    ],
    [subjects, allAssignments],
  );

  if (isLoading) {
    return <SkeletonCard rows={6} />;
  }

  if (allAssignments.length === 0 || students.length === 0) {
    return (
      <EmptyState
        icon={Grid3X3}
        title="Data Matriks Belum Tersedia"
        description="Pastikan kelas ini sudah memiliki data siswa dan minimal 1 tugas aktif."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Ringkasan & Aksi Ekspor */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-line bg-bg-surface px-4 py-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-fg-muted">Rata-rata Kelas: </span>
            <strong className="text-fg-primary">{summary.avgPct}%</strong>
          </div>
          <div>
            <span className="text-fg-muted">Tuntas 100%: </span>
            <strong className="text-emerald-600 dark:text-emerald-400">
              {summary.fullyDoneStudents}/{students.length} siswa
            </strong>
          </div>
          <div>
            <span className="text-fg-muted">Ditampilkan: </span>
            <strong className="text-fg-primary">
              {studentRows.length} siswa × {visibleAssignments.length} tugas
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void copyOverallWaRecap()}
            disabled={visibleAssignments.length === 0}
          >
            <Copy className="h-3.5 w-3.5" />
            Salin Rekap WA
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={handleExportCsv}
            disabled={studentRows.length === 0 || visibleAssignments.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor CSV
          </Button>
        </div>
      </div>

      {/* Toolbar Pencarian, Mapel, Filter & Sortir */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Cari nama siswa atau nomor absen..."
              className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <Dropdown
            value={subjectFilter}
            onChange={setSubjectFilter}
            options={subjectOptions}
            size="sm"
            className="sm:w-60"
          />

          <Dropdown
            value={sortBy}
            onChange={(v) => setSortBy(v as StudentSort)}
            options={[
              { value: 'absen', label: 'Urut: No. Absen' },
              { value: 'lowest', label: 'Urut: Ketuntasan Terendah' },
              { value: 'highest', label: 'Urut: Ketuntasan Tertinggi' },
            ]}
            size="sm"
            searchable={false}
            className="sm:w-52"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: `Semua Siswa (${students.length})` },
              { key: 'incomplete', label: 'Masih Ada Tanggungan' },
              { key: 'complete', label: 'Sudah 100% Tuntas' },
            ] as const
          ).map((chip) => {
            const active = completionFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setCompletionFilter(chip.key)}
                className={`rounded-xl border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Matrix Table */}
      {visibleAssignments.length === 0 || studentRows.length === 0 ? (
        <EmptyState
          icon={Grid3X3}
          title="Tidak Ada Data Cocok"
          description="Coba ubah filter mata pelajaran, pencarian, atau status ketuntasan."
        />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-line bg-bg-subtle/60">
                  <th className="sticky left-0 z-10 bg-bg-subtle px-4 py-3 font-semibold text-fg-primary min-w-52">
                    Nama Siswa
                  </th>
                  <th className="px-3 py-3 font-semibold text-fg-secondary text-center w-28">
                    Ketuntasan
                  </th>
                  {visibleAssignments.map((task) => {
                    const subj = subjectMap.get(task.subject_id);
                    const taskDoneCount = students.filter((st) =>
                      doneAtMap.has(`${st.id}:${task.id}`),
                    ).length;
                    const taskPct =
                      students.length > 0 ? Math.round((taskDoneCount / students.length) * 100) : 0;

                    return (
                      <th
                        key={task.id}
                        className="px-3 py-2.5 font-semibold text-fg-primary min-w-44 max-w-52 align-top border-l border-border-line/50"
                      >
                        <div className="truncate" title={task.title}>
                          {task.title}
                        </div>
                        <div className="text-[10px] font-normal text-fg-muted truncate mt-0.5">
                          {subj?.name || '-'}
                        </div>

                        {/* Progress Bar & Quick Actions per Kolom */}
                        <div className="mt-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-semibold text-fg-secondary">
                              {taskDoneCount}/{students.length} ({taskPct}%)
                            </span>
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => void copyTaskWaRecap(task)}
                                title="Salin rekap siswa belum tuntas (format WA)"
                                className="rounded p-1 text-fg-muted hover:bg-bg-surface hover:text-accent cursor-pointer"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              {canManageActiveClassContent && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => requestBulkColumnAction(task, true)}
                                    title="Tandai semua siswa tampil = Tuntas"
                                    className="rounded p-1 text-fg-muted hover:bg-bg-surface hover:text-emerald-600 cursor-pointer"
                                  >
                                    <CheckCheck className="h-3 w-3" />
                                  </button>
                                  {taskDoneCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => requestBulkColumnAction(task, false)}
                                      title="Reset status kolom ini menjadi Belum"
                                      className="rounded p-1 text-fg-muted hover:bg-bg-surface hover:text-rose-500 cursor-pointer"
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                          <div className="h-1 w-full rounded-full bg-bg-canvas overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                taskPct === 100
                                  ? 'bg-emerald-500'
                                  : taskPct >= 50
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{ width: `${taskPct}%` }}
                            />
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-line">
                {studentRows.map(({ student: st, doneCount, pct }) => (
                  <tr key={st.id} className="hover:bg-bg-subtle/30">
                    <td className="sticky left-0 z-10 bg-bg-surface px-4 py-2.5 font-medium text-fg-primary">
                      <div className="truncate">
                        {st.absence_no ? `${st.absence_no}. ` : ''}
                        {st.full_name}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] ${
                          pct === 100
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : pct >= 50
                              ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                              : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {doneCount}/{visibleAssignments.length} ({pct}%)
                      </span>
                    </td>
                    {visibleAssignments.map((task) => {
                      const cellKey = `${st.id}:${task.id}`;
                      const done = doneAtMap.has(cellKey);
                      const completedAt = doneAtMap.get(cellKey);
                      return (
                        <td
                          key={task.id}
                          className="px-3 py-2 text-center border-l border-border-line/35"
                        >
                          <button
                            type="button"
                            disabled={!canManageActiveClassContent}
                            onClick={() =>
                              toggleCell.mutate({
                                userId: st.id,
                                assignmentId: task.id,
                                nextDone: !done,
                              })
                            }
                            title={
                              done
                                ? `Tuntas${completedAt ? ` (${formatWibDateTime(completedAt)})` : ''} — klik untuk batalkan`
                                : 'Belum selesai — klik untuk tandai tuntas'
                            }
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all active:scale-90 cursor-pointer disabled:opacity-50 ${
                              done
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                                : 'bg-bg-subtle text-fg-muted hover:text-fg-primary hover:bg-bg-subtle/90'
                            }`}
                          >
                            {done ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Minus className="h-3 w-3 opacity-50" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          await confirmState?.onConfirm();
        }}
        title={confirmState?.title || 'Konfirmasi'}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel || 'Lanjutkan'}
        tone={confirmState?.tone || 'primary'}
      />
    </div>
  );
}
