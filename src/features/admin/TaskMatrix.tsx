import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Grid3X3, Minus, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import type {
  Assignment,
  AssignmentProgress,
  Subject,
  UserProfile,
} from '@/types/database';

export function TaskMatrix() {
  const { activeClass, canManageActiveClassContent } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [subjectFilter, setSubjectFilter] = useState<number | 'all'>('all');
  const [studentSearch, setStudentSearch] = useState('');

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

      const doneKeySet = new Set<string>();
      progressRows.forEach((p) => {
        doneKeySet.add(`${p.user_id}:${p.assignment_id}`);
      });

      return {
        students: (studentsRes.data || []) as UserProfile[],
        subjects: (subjectsRes.data || []) as Subject[],
        assignments,
        doneKeySet,
      };
    },
  });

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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-task-matrix', classId] });
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    },
  });

  const students = data?.students || [];
  const subjects = data?.subjects || [];
  const allAssignments = data?.assignments || [];
  const doneKeySet = data?.doneKeySet || new Set<string>();

  const subjectMap = useMemo(() => {
    const m = new Map<number, Subject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  const visibleAssignments = useMemo(
    () =>
      subjectFilter === 'all'
        ? allAssignments
        : allAssignments.filter((a) => a.subject_id === subjectFilter),
    [allAssignments, subjectFilter],
  );

  const visibleStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.nickname.toLowerCase().includes(q) ||
        String(s.absence_no || '').includes(q),
    );
  }, [students, studentSearch]);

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
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={studentSearch}
            onChange={(e) => setStudentSearch(e.target.value)}
            placeholder="Cari nama siswa..."
            className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
          />
        </div>

        <select
          value={subjectFilter}
          onChange={(e) =>
            setSubjectFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
          }
          className="rounded-xl border border-border-line bg-bg-surface px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
        >
          <option value="all">Semua Mapel ({allAssignments.length} Tugas)</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Matrix Table */}
      <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border-line bg-bg-subtle/60">
                <th className="sticky left-0 z-10 bg-bg-subtle px-4 py-3 font-semibold text-fg-primary min-w-52">
                  Nama Siswa
                </th>
                <th className="px-3 py-3 font-semibold text-fg-secondary text-center w-24">
                  Ketuntasan
                </th>
                {visibleAssignments.map((task) => {
                  const subj = subjectMap.get(task.subject_id);
                  return (
                    <th
                      key={task.id}
                      className="px-3 py-2.5 font-semibold text-fg-primary min-w-36 max-w-44 align-top"
                    >
                      <div className="truncate" title={task.title}>
                        {task.title}
                      </div>
                      <div className="text-[10px] font-normal text-fg-muted truncate mt-0.5">
                        {subj?.name || '-'}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-line">
              {visibleStudents.map((st) => {
                const doneCount = visibleAssignments.filter((a) =>
                  doneKeySet.has(`${st.id}:${a.id}`),
                ).length;
                const pct =
                  visibleAssignments.length > 0
                    ? Math.round((doneCount / visibleAssignments.length) * 100)
                    : 0;

                return (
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
                      const done = doneKeySet.has(`${st.id}:${task.id}`);
                      return (
                        <td key={task.id} className="px-3 py-2 text-center">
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
                            title={done ? 'Tuntas (klik untuk batalkan)' : 'Belum (klik untuk tandai tuntas)'}
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                              done
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-bg-subtle text-fg-muted hover:text-fg-primary'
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
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
