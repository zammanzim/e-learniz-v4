import { Navigate, NavLink, Outlet, Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  CalendarClock,
  Grid3X3,
  HardDrive,
  LayoutDashboard,
  School,
  Users,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { SPRING_SNAPPY } from '@/components/ui/MotionPrimitives';

export function AdminShell() {
  const { loading, isStaff, isClassAdmin, isSuperAdmin, activeClass } = useAuth();

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-fg-muted">
        Memuat otorisasi Studio Admin...
      </div>
    );
  }

  if (!isStaff) {
    return <Navigate to="/login" replace />;
  }

  const tabs = [
    { to: '/admin', label: 'Ringkasan', icon: LayoutDashboard, end: true, show: true },
    { to: '/admin/matrix', label: 'Matriks Tugas', icon: Grid3X3, show: true },
    { to: '/admin/subjects', label: 'Mapel', icon: BookOpen, show: true },
    { to: '/admin/schedule', label: 'Jadwal & Piket', icon: CalendarClock, show: isClassAdmin },
    { to: '/admin/users', label: 'Siswa & Staf', icon: Users, show: isClassAdmin },
    { to: '/admin/notices', label: 'System Notice', icon: Bell, show: isClassAdmin },
    { to: '/admin/storage', label: 'Storage R2', icon: HardDrive, show: isClassAdmin },
    { to: '/admin/classes', label: 'Daftar Kelas', icon: School, show: isSuperAdmin },
  ].filter((t) => t.show);

  return (
    <div className="space-y-6">
      {/* Studio Admin Header */}
      <div className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-accent-soft text-accent px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                Studio Admin
              </span>
              <span className="text-xs text-fg-muted">
                Cakupan Aktif: <strong className="text-fg-primary">{activeClass?.name}</strong>
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-fg-primary mt-1">
              Pusat Kendali Kelas & Akademik
            </h1>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-subtle/70 hover:bg-bg-subtle active:scale-[0.97] px-3 py-1.5 text-xs font-semibold text-fg-primary transition-all"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Halaman Kelas
          </Link>
        </div>

        {/* Sub-Navigation dengan Sliding Pill */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `relative shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'text-accent-fg'
                      : 'border border-border-line bg-bg-canvas/70 text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="admin-subnav-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-accent pointer-events-none"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5" />
                    <span className="relative z-10">{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* Active Admin Subpage */}
      <Outlet />
    </div>
  );
}
