import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Eye,
  Grid3X3,
  Lock,
  Megaphone,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/features/auth/AuthContext';
import { useVisitors } from '@/features/visitors/VisitorContext';
import { SkeletonCard } from '@/components/ui/Primitives';

export function AdminOverview() {
  const { activeClass, isClassAdmin } = useAuth();
  const { visitors, onlineKeys, openVisitorModal } = useVisitors();
  const classId = activeClass?.id ?? null;

  const { data, isLoading } = useQuery({
    queryKey: ['admin-overview', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [studentsRes, subjectsRes, materialsRes, assignmentsRes, announcementsRes] =
        await Promise.all([
          supabase
            .from('users')
            .select('id, is_claimed, has_secret')
            .eq('class_id', classId!)
            .eq('role', 'student')
            .eq('is_active', true),
          supabase.from('subjects').select('id').eq('class_id', classId!),
          supabase.from('materials').select('id').eq('class_id', classId!),
          supabase.from('assignments').select('id').eq('class_id', classId!),
          supabase.from('announcements').select('id').eq('class_id', classId!),
        ]);

      const students = studentsRes.data || [];
      return {
        totalStudents: students.length,
        claimedStudents: students.filter((s) => s.is_claimed).length,
        pinProtectedStudents: students.filter((s) => s.has_secret).length,
        totalSubjects: (subjectsRes.data || []).length,
        totalMaterials: (materialsRes.data || []).length,
        totalAssignments: (assignmentsRes.data || []).length,
        totalAnnouncements: (announcementsRes.data || []).length,
      };
    },
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SkeletonCard rows={1} />
        <SkeletonCard rows={1} />
        <SkeletonCard rows={1} />
        <SkeletonCard rows={1} />
      </div>
    );
  }

  const cards = [
    {
      label: 'Siswa Terdaftar',
      value: data?.totalStudents ?? 0,
      sub: `${data?.claimedStudents ?? 0} aktif • ${data?.pinProtectedStudents ?? 0} pasang PIN`,
      icon: Users,
      to: isClassAdmin ? '/admin/users' : undefined,
    },
    {
      label: 'Mata Pelajaran',
      value: data?.totalSubjects ?? 0,
      sub: `${data?.totalMaterials ?? 0} materi pembelajaran`,
      icon: BookOpen,
      to: '/admin/subjects',
    },
    {
      label: 'Tugas Kelas',
      value: data?.totalAssignments ?? 0,
      sub: 'Pantau ketuntasan di Matriks Tugas',
      icon: CheckSquare,
      to: '/admin/matrix',
    },
    {
      label: 'Pengunjung Tercatat',
      value: visitors.length,
      sub: `${onlineKeys.size} perangkat sedang online`,
      icon: Eye,
      onClick: openVisitorModal,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          const inner = (
            <div className="rounded-2xl border border-border-line bg-bg-surface hover:border-border-strong p-4 transition-all h-full flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <div className="h-9 w-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                {(c.to || c.onClick) && <ArrowUpRight className="h-4 w-4 text-fg-muted" />}
              </div>
              <div>
                <div className="text-2xl font-bold text-fg-primary">{c.value}</div>
                <div className="text-xs font-semibold text-fg-secondary mt-0.5">{c.label}</div>
                <div className="text-[11px] text-fg-muted mt-0.5">{c.sub}</div>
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

      {/* Quick Action Shortcuts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/admin/matrix"
          className="rounded-2xl border border-border-line bg-bg-surface hover:border-accent p-5 transition-colors space-y-1.5"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-fg-primary">
            <Grid3X3 className="h-4 w-4 text-accent" />
            <span>Cek Matriks Progres Tugas</span>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed">
            Lihat tabel lengkap siapa saja siswa sekelas yang sudah dan belum menuntaskan setiap tugas.
          </p>
        </Link>

        {isClassAdmin && (
          <Link
            to="/admin/schedule"
            className="rounded-2xl border border-border-line bg-bg-surface hover:border-accent p-5 transition-colors space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-fg-primary">
              <CalendarClock className="h-4 w-4 text-accent" />
              <span>Editor Jadwal & Piket Harian</span>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">
              Atur jam pelajaran Senin–Minggu, seragam, piket kelas, serta catatan harian Daily Card.
            </p>
          </Link>
        )}

        {isClassAdmin && (
          <Link
            to="/admin/users"
            className="rounded-2xl border border-border-line bg-bg-surface hover:border-accent p-5 transition-colors space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-fg-primary">
              <Lock className="h-4 w-4 text-accent" />
              <span>Kelola Siswa & Reset PIN</span>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">
              Tambah anggota kelas baru, atur nomor absen, atau buka kunci PIN siswa yang lupa password dalam 1 klik.
            </p>
          </Link>
        )}

        {!isClassAdmin && (
          <Link
            to="/"
            className="rounded-2xl border border-border-line bg-bg-surface hover:border-accent p-5 transition-colors space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-fg-primary">
              <Megaphone className="h-4 w-4 text-accent" />
              <span>Pengumuman ({data?.totalAnnouncements ?? 0})</span>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">
              Kelola informasi dan pengumuman kelas langsung dari halaman Beranda.
            </p>
          </Link>
        )}
      </div>
    </div>
  );
}
