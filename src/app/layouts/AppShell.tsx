import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  CheckSquare,
  Compass,
  Eye,
  GraduationCap,
  Home,
  LayoutDashboard,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  UserCircle2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectIcon } from '@/lib/icons';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { MobileBottomNav, type MobileNavTab } from '@/components/ui/MobileBottomNav';
import { HeaderMoreMenu } from './HeaderMoreMenu';
import type { Subject } from '@/types/database';

export function AppShell() {
  const location = useLocation();
  const {
    activeClass,
    profile,
    isStaff,
    studentPreview,
    setStudentPreview,
  } = useAuth();
  const { prefs, t } = useTheme();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [drawerRendered, setDrawerRendered] = useState(false);
  const [drawerShown, setDrawerShown] = useState(false);
  const drawerPanelRef = useRef<HTMLElement>(null);

  // Tombol Back HP nutup Mobile Drawer
  useOverlayBackClose(mobileDrawerOpen, () => setMobileDrawerOpen(false));

  // 2-fase mount/unmount drawer 60fps (persis Sidebar di osistarpanone)
  useEffect(() => {
    if (mobileDrawerOpen) {
      setDrawerRendered(true);
      return;
    }
    setDrawerShown(false);
    const timer = window.setTimeout(() => setDrawerRendered(false), 240);
    return () => window.clearTimeout(timer);
  }, [mobileDrawerOpen]);

  useLayoutEffect(() => {
    if (!drawerRendered || !mobileDrawerOpen) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      if (drawerPanelRef.current) void drawerPanelRef.current.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => setDrawerShown(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [drawerRendered, mobileDrawerOpen]);

  // Esc menutup drawer mobile
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen]);

  const classId = activeClass?.id ?? null;

  const { data: subjects = [] } = useQuery({
    queryKey: ['subjects', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data } = await supabase
        .from('subjects')
        .select('*')
        .eq('class_id', classId!)
        .order('display_order', { ascending: true });
      return (data || []) as Subject[];
    },
  });

  const { data: pendingTasksCount = 0 } = useQuery({
    queryKey: ['pending-tasks-badge', classId, profile?.id],
    enabled: Boolean(classId),
    queryFn: async () => {
      const { data: tasks } = await supabase
        .from('assignments')
        .select('id')
        .eq('class_id', classId!);
      if (!tasks || tasks.length === 0) return 0;

      if (!profile) return tasks.length;

      const { data: doneRows } = await supabase
        .from('assignment_progress')
        .select('assignment_id')
        .eq('user_id', profile.id)
        .eq('is_done', true);

      const doneSet = new Set((doneRows || []).map((r) => r.assignment_id));
      return tasks.filter((item) => !doneSet.has(item.id)).length;
    },
  });

  const navItems = [
    { to: '/', label: t('nav_home'), icon: Home, end: true },
    {
      to: '/tugas',
      label: t('nav_assignments'),
      icon: CheckSquare,
      badge: pendingTasksCount > 0 ? pendingTasksCount : undefined,
    },
    { to: '/materi', label: t('nav_materials'), icon: BookOpen },
    { to: '/mapel', label: t('nav_subjects'), icon: Compass },
    { to: '/tampilan', label: t('nav_personalization'), icon: Palette },
  ];

  const mobileTabs = useMemo<MobileNavTab[]>(
    () => [
      { key: 'home', to: '/', label: t('nav_home'), icon: Home, end: true },
      {
        key: 'tugas',
        to: '/tugas',
        label: prefs.locale === 'en' ? 'Tasks' : 'Tugas',
        icon: CheckSquare,
        badge: pendingTasksCount > 0 ? pendingTasksCount : undefined,
      },
      { key: 'materi', to: '/materi', label: t('nav_materials'), icon: BookOpen },
      {
        key: 'mapel',
        to: '/mapel',
        label: prefs.locale === 'en' ? 'Subjects' : 'Mapel',
        icon: Compass,
      },
      {
        key: 'akun',
        to: profile ? '/akun' : '/login',
        label: profile
          ? prefs.locale === 'en'
            ? 'Account'
            : 'Akun'
          : prefs.locale === 'en'
            ? 'Sign In'
            : 'Masuk',
        icon: UserCircle2,
      },
    ],
    [pendingTasksCount, profile, prefs.locale, t],
  );

  const renderSidebarLinks = (isMobileDrawer: boolean, onClickItem?: () => void) => (
    <div className="flex flex-col h-full">
      <div className="p-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClickItem}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors active:scale-[0.98] ${
                  isActive
                    ? 'bg-accent-soft text-accent font-semibold'
                    : 'text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
                }`
              }
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                {(!collapsed || isMobileDrawer) && <span className="truncate">{item.label}</span>}
              </span>
              {(!collapsed || isMobileDrawer) && item.badge !== undefined && (
                <span className="rounded-full bg-accent text-accent-fg px-1.5 py-0.5 text-[10px] font-bold">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}

        {isStaff && (
          <NavLink
            to="/admin"
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-all mt-2 border active:scale-[0.98] ${
                isActive
                  ? 'border-accent bg-accent text-accent-fg shadow-xs'
                  : 'border-border-line bg-bg-subtle/60 text-fg-primary hover:bg-bg-subtle'
              }`
            }
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            {(!collapsed || isMobileDrawer) && <span>{t('nav_admin')}</span>}
          </NavLink>
        )}
      </div>

      {/* Daftar Pintas Mapel */}
      {(!collapsed || isMobileDrawer) && subjects.length > 0 && (
        <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4 border-t border-border-line">
          <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            {t('nav_subjects')}
          </div>
          <div className="space-y-0.5">
            {subjects.map((subj) => {
              const Icon = getSubjectIcon(subj.icon);
              return (
                <NavLink
                  key={subj.id}
                  to={`/mapel/${subj.slug}`}
                  onClick={onClickItem}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-all ${
                      isActive
                        ? 'bg-bg-subtle text-fg-primary font-semibold translate-x-0.5'
                        : 'text-fg-secondary hover:bg-bg-subtle/70 hover:text-fg-primary hover:translate-x-0.5'
                    }`
                  }
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: subj.color }}
                  />
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{subj.name}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-dvh flex flex-col bg-bg-canvas text-fg-primary">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 h-14 border-b border-border-line bg-bg-surface/95 px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden rounded-xl p-1.5 sm:p-2 text-fg-secondary hover:bg-bg-subtle active:scale-95 transition-transform cursor-pointer shrink-0"
            aria-label="Buka Menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex rounded-xl p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary active:scale-95 transition-transform cursor-pointer shrink-0"
            title={collapsed ? 'Perlebar Sidebar' : 'Kecilkan Sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          <Link to="/" className="flex items-center gap-2 group shrink-0 whitespace-nowrap">
            <div className="h-8 w-8 rounded-xl bg-accent text-accent-fg flex items-center justify-center shadow-2xs shrink-0 transition-transform duration-150 group-hover:-rotate-6 group-hover:scale-105 group-active:scale-95">
              <GraduationCap className="h-4.5 w-4.5" />
            </div>
            <span className="font-bold text-sm sm:text-base tracking-tight whitespace-nowrap">
              E-Learniz{' '}
              <span className="hidden sm:inline text-xs font-medium text-fg-muted">v4</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <HeaderMoreMenu />
        </div>
      </header>

      {/* Body Layout */}
      <div className="flex-1 flex">
        {/* Desktop Collapsible Sidebar (Pure CSS transition — 0 JS layout thrashing) */}
        <aside
          className={`hidden lg:block shrink-0 border-r border-border-line bg-bg-surface/60 sticky top-14 h-[calc(100dvh-3.5rem)] overflow-hidden transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          {renderSidebarLinks(false)}
        </aside>

        {/* Mobile Drawer Sidebar (Pure GPU 2-fase translate3d) */}
        {drawerRendered && (
          <div
            className={`lg:hidden elz-drawer-wrap ${drawerShown ? 'open' : ''}`}
            onClick={() => setMobileDrawerOpen(false)}
          >
            <div className="elz-drawer-bg" aria-hidden="true" />
            <aside
              ref={drawerPanelRef}
              className="elz-drawer-panel w-72 max-w-[82vw] h-full bg-bg-surface border-r border-border-line flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border-line px-4 py-3">
                <span className="font-bold text-sm">Navigasi Kelas</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle active:scale-95 cursor-pointer"
                  aria-label="Tutup Menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                {renderSidebarLinks(true, () => setMobileDrawerOpen(false))}
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Viewport (Pure CSS GPU route enter — 0.18s) */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-10">
          {isStaff && studentPreview && (
            <div className="max-w-6xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="h-4 w-4 shrink-0" />
                <span>
                  <strong>Mode Pratinjau Siswa</strong> aktif — tombol edit dan kontrol admin sedang disembunyikan.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setStudentPreview(false)}
                  className="rounded-lg border border-amber-500/35 bg-bg-surface/80 hover:bg-bg-surface px-2.5 py-1 text-[11px] font-semibold text-fg-primary transition-colors cursor-pointer"
                >
                  Matikan Pratinjau
                </button>
                <Link
                  to="/admin"
                  onClick={() => setStudentPreview(false)}
                  className="rounded-lg bg-accent text-accent-fg hover:bg-accent-hover px-2.5 py-1 text-[11px] font-semibold transition-colors"
                >
                  Kembali ke Studio Admin
                </Link>
              </div>
            </div>
          )}
          <div key={location.pathname} className="max-w-6xl mx-auto elz-view-enter">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Floating Command Pill Bottom Nav (GPU Scroll-to-Compact + Glider + Hold-Scrub) */}
      <MobileBottomNav tabs={mobileTabs} />
    </div>
  );
}
