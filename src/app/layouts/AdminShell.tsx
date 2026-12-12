import { useEffect, useMemo, useRef } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  CalendarClock,
  Eye,
  FileStack,
  Grid3X3,
  HardDrive,
  LayoutDashboard,
  School,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { SegmentedGlider } from '@/components/ui/SegmentedGlider';
import { Dropdown } from '@/components/ui/Dropdown';

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  class_admin: 'Pengurus Kelas',
  teacher: 'Guru',
  student: 'Siswa',
} as const;

export function AdminShell() {
  const {
    loading,
    profile,
    classes,
    isStaff,
    isClassAdmin,
    isSuperAdmin,
    activeClass,
    setActiveClassBySlug,
    studentPreview,
    setStudentPreview,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const tabsRef = useRef<HTMLDivElement>(null);

  // Memasuki Studio Admin otomatis mematikan Mode Pratinjau Siswa agar seluruh kontrol kembali aktif
  useEffect(() => {
    if (studentPreview) {
      setStudentPreview(false);
    }
  }, [studentPreview, setStudentPreview]);

  const classOptions = useMemo(
    () =>
      classes.map((cls) => ({
        value: cls.slug,
        label: `${cls.name} (${cls.academic_year})`,
      })),
    [classes],
  );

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
    { to: '/admin/content', label: 'Konten', icon: FileStack, show: true },
    { to: '/admin/matrix', label: 'Matriks Tugas', icon: Grid3X3, show: true },
    { to: '/admin/subjects', label: 'Mapel', icon: BookOpen, show: true },
    { to: '/admin/schedule', label: 'Jadwal & Piket', icon: CalendarClock, show: isClassAdmin },
    { to: '/admin/users', label: 'Siswa & Staf', icon: Users, show: isClassAdmin },
    { to: '/admin/notices', label: 'System Notice', icon: Bell, show: isClassAdmin },
    { to: '/admin/storage', label: 'Storage R2', icon: HardDrive, show: isClassAdmin },
    { to: '/admin/classes', label: 'Daftar Kelas', icon: School, show: isSuperAdmin },
  ].filter((t) => t.show);

  const cleanPath = location.pathname.replace(/\/+$/, '') || '/admin';
  const activeTabTo =
    tabs.find((tab) => (tab.end ? cleanPath === tab.to : cleanPath.startsWith(tab.to)))?.to ||
    '/admin';

  const roleLabel = profile ? ROLE_LABELS[profile.role] : 'Staf';

  return (
    <div className="space-y-6">
      {/* Studio Admin Header */}
      <div className="rounded-2xl border border-border-line bg-bg-surface p-4 sm:p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-accent-soft text-accent px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                <ShieldCheck className="h-3 w-3" />
                Studio Admin
              </span>
              <span className="rounded-lg border border-border-line bg-bg-subtle/70 px-2 py-0.5 text-[11px] font-semibold text-fg-secondary">
                {roleLabel}
              </span>
              {!isSuperAdmin && activeClass && (
                <span className="text-xs text-fg-muted">
                  Cakupan: <strong className="text-fg-primary">{activeClass.name}</strong>
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-fg-primary">
              Pusat Kendali Kelas & Akademik
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && classes.length > 1 && (
              <Dropdown
                value={activeClass?.slug || ''}
                onChange={setActiveClassBySlug}
                options={classOptions}
                size="sm"
                searchable={classes.length > 6}
                ariaLabel="Pilih cakupan kelas aktif"
                className="w-44 sm:w-52"
              />
            )}

            <button
              type="button"
              onClick={() => {
                setStudentPreview(true);
                navigate('/');
              }}
              title="Lihat tampilan portal persis seperti siswa tanpa tombol edit admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-canvas hover:bg-bg-subtle active:scale-[0.97] px-3 py-1.5 text-xs font-semibold text-fg-secondary hover:text-fg-primary transition-all cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-accent" />
              <span className="hidden sm:inline">Pratinjau Siswa</span>
              <span className="sm:hidden">Pratinjau</span>
            </button>

            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-subtle/70 hover:bg-bg-subtle active:scale-[0.97] px-3 py-1.5 text-xs font-semibold text-fg-primary transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Halaman Kelas</span>
            </Link>
          </div>
        </div>

        {/* Sub-Navigation dengan Pure-GPU Sliding Pill */}
        <div ref={tabsRef} className="relative flex items-center gap-1.5 overflow-x-auto pb-1">
          <SegmentedGlider
            containerRef={tabsRef}
            activeKey={activeTabTo}
            className="rounded-xl bg-accent shadow-2xs"
          />
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                data-tab-key={tab.to}
                className={({ isActive }) =>
                  `relative z-10 shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'text-accent-fg'
                      : 'border border-border-line bg-bg-canvas/70 text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* Active Admin Subpage */}
      <div key={location.pathname} className="elz-view-enter">
        <Outlet />
      </div>
    </div>
  );
}
