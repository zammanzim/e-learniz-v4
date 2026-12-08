import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { BookOpen, CheckSquare, Compass, Search, Settings2, User } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO } from '@/components/ui/MotionPrimitives';
import type { Assignment, Material, Subject } from '@/types/database';

export function SubjectsCatalogPage() {
  const { activeClass, canManageActiveClassContent } = useAuth();
  const classId = activeClass?.id ?? null;
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['subjects-catalog', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [subjectsRes, materialsRes, assignmentsRes] = await Promise.all([
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true }),
        supabase.from('materials').select('id, subject_id').eq('class_id', classId!),
        supabase.from('assignments').select('id, subject_id').eq('class_id', classId!),
      ]);

      const materialCounts = new Map<number, number>();
      ((materialsRes.data || []) as Pick<Material, 'subject_id'>[]).forEach((m) => {
        materialCounts.set(m.subject_id, (materialCounts.get(m.subject_id) || 0) + 1);
      });

      const assignmentCounts = new Map<number, number>();
      ((assignmentsRes.data || []) as Pick<Assignment, 'subject_id'>[]).forEach((a) => {
        assignmentCounts.set(a.subject_id, (assignmentCounts.get(a.subject_id) || 0) + 1);
      });

      return {
        subjects: (subjectsRes.data || []) as Subject[],
        materialCounts,
        assignmentCounts,
      };
    },
  });

  const subjects = data?.subjects || [];
  const materialCounts = data?.materialCounts || new Map<number, number>();
  const assignmentCounts = data?.assignmentCounts || new Map<number, number>();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.teacher_name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q),
    );
  }, [subjects, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg-primary">
            Mata Pelajaran Kelas
          </h1>
          <p className="text-xs sm:text-sm text-fg-muted mt-0.5">
            {subjects.length} mata pelajaran terdaftar di {activeClass?.name}.
          </p>
        </div>

        {canManageActiveClassContent && (
          <Link
            to="/admin/subjects"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-surface hover:bg-bg-subtle px-3 py-1.5 text-xs font-semibold text-fg-primary transition-colors"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Kelola Mapel
          </Link>
        )}
      </div>

      <div className="relative">
        <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama mata pelajaran atau nama pengajar..."
          className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2.5 text-sm text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
        />
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <SkeletonCard rows={2} />
          <SkeletonCard rows={2} />
          <SkeletonCard rows={2} />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="Mata Pelajaran Tidak Ditemukan"
          description="Tidak ada mata pelajaran yang sesuai dengan kata kunci pencarian."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((subj, idx) => {
            const Icon = getSubjectIcon(subj.icon);
            const matCount = materialCounts.get(subj.id) || 0;
            const taskCount = assignmentCounts.get(subj.id) || 0;

            return (
              <motion.div
                key={subj.id}
                layout="position"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.025, 0.25),
                  ease: EASE_OUT_EXPO,
                }}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.99 }}
              >
                <Link
                  to={`/mapel/${subj.slug}`}
                  className="group flex flex-col justify-between h-full rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong hover:shadow-sm p-5 transition-colors shadow-2xs space-y-4"
                >
                <div className="flex items-start gap-3.5">
                  <div
                    className="h-11 w-11 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${subj.color}18`,
                      color: subj.color,
                    }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-fg-primary group-hover:text-accent transition-colors line-clamp-2">
                      {subj.name}
                    </h2>
                    <div className="flex items-center gap-1.5 text-xs text-fg-muted mt-1 truncate">
                      <User className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {subj.teacher_name || 'Pengajar belum diatur'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-border-line/70 text-xs text-fg-secondary">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-fg-muted" />
                    {matCount} Materi
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CheckSquare className="h-3.5 w-3.5 text-fg-muted" />
                    {taskCount} Tugas
                  </span>
                </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
