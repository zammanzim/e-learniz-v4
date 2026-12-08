import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  CheckSquare,
  Compass,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogIn,
  Menu,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getSubjectIcon } from '@/lib/icons';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { VisitorHeaderPill } from '@/features/visitors/VisitorContext';
import { Avatar } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO, SPRING_GENTLE, SPRING_SNAPPY } from '@/components/ui/MotionPrimitives';
import type { Subject } from '@/types/database';

export function AppShell() {
  const location = useLocation();
  const {
    classes,
    activeClass,
    profile,
    isGuest,
    isStaff,
    isSuperAdmin,
    setActiveClassBySlug,
  } = useAuth();
  const { prefs, resolvedDark, setMode, t } = useTheme();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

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

  const canSwitchClass = isSuperAdmin || isGuest;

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
                `relative flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-accent font-semibold'
                    : 'text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={isMobileDrawer ? 'mobile-drawer-nav-pill' : 'desktop-sidebar-nav-pill'}
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-xl bg-accent-soft pointer-events-none"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    {(!collapsed || isMobileDrawer) && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </span>
                  {(!collapsed || isMobileDrawer) && item.badge !== undefined && (
                    <span className="relative z-10 rounded-full bg-accent text-accent-fg px-1.5 py-0.5 text-[10px] font-bold">
                      {item.badge}
                    </span>
                  )}
                </>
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
      <header className="sticky top-0 z-40 h-14 border-b border-border-line bg-bg-surface/85 backdrop-blur-md px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden rounded-xl p-2 text-fg-secondary hover:bg-bg-subtle active:scale-95 transition-transform cursor-pointer"
            aria-label="Buka Menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex rounded-xl p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary active:scale-95 transition-transform cursor-pointer"
            title={collapsed ? 'Perlebar Sidebar' : 'Kecilkan Sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          <Link to="/" className="flex items-center gap-2 group">
            <motion.div
              whileHover={{ rotate: -6, scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              className="h-8 w-8 rounded-xl bg-accent text-accent-fg flex items-center justify-center shadow-2xs"
            >
              <GraduationCap className="h-4.5 w-4.5" />
            </motion.div>
            <span className="font-bold text-sm sm:text-base tracking-tight">
              E-Learniz <span className="text-xs font-medium text-fg-muted">v4</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          {canSwitchClass && classes.length > 1 ? (
            <select
              value={activeClass?.slug || ''}
              onChange={(e) => setActiveClassBySlug(e.target.value)}
              className="rounded-xl border border-border-line bg-bg-surface px-2.5 py-1.5 text-xs font-semibold text-fg-primary focus:border-accent focus:outline-none"
              aria-label={t('switch_class')}
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.slug}>
                  {cls.name}
                </option>
              ))}
            </select>
          ) : (
            activeClass && (
              <span className="hidden sm:inline-flex rounded-xl border border-border-line bg-bg-subtle/70 px-2.5 py-1 text-xs font-semibold text-fg-secondary">
                {activeClass.name}
              </span>
            )
          )}

          <VisitorHeaderPill />

          {/* Quick Dark/Light Toggle dengan animasi putar halus */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setMode(resolvedDark ? 'light' : 'dark')}
            className="rounded-xl border border-border-line bg-bg-surface hover:bg-bg-subtle p-1.5 text-fg-secondary cursor-pointer overflow-hidden"
            title={`Tema saat ini: ${prefs.mode}`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={resolvedDark ? 'sun' : 'moon'}
                initial={{ rotate: -45, opacity: 0, scale: 0.7 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 45, opacity: 0, scale: 0.7 }}
                transition={{ duration: 0.18 }}
                className="block"
              >
                {resolvedDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </motion.span>
            </AnimatePresence>
          </motion.button>

          {profile ? (
            <Link
              to="/akun"
              className="flex items-center gap-2 rounded-xl border border-border-line bg-bg-surface hover:bg-bg-subtle active:scale-[0.98] pl-1.5 pr-2.5 py-1 transition-all"
            >
              <Avatar name={profile.full_name} src={profile.avatar_url} size="xs" />
              <span className="hidden sm:inline text-xs font-semibold text-fg-primary max-w-28 truncate">
                {profile.nickname || profile.full_name}
              </span>
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent text-accent-fg hover:bg-accent-hover active:scale-[0.97] px-3 py-1.5 text-xs font-semibold transition-all"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Masuk</span>
            </Link>
          )}
        </div>
      </header>

      {/* Body Layout */}
      <div className="flex-1 flex">
        {/* Desktop Collapsible Sidebar */}
        <motion.aside
          animate={{ width: collapsed ? 64 : 240 }}
          transition={SPRING_GENTLE}
          className="hidden lg:block shrink-0 border-r border-border-line bg-bg-surface/60 sticky top-14 h-[calc(100dvh-3.5rem)] overflow-hidden"
        >
          {renderSidebarLinks(false)}
        </motion.aside>

        {/* Mobile Drawer Sidebar dengan AnimatePresence */}
        <AnimatePresence>
          {mobileDrawerOpen && (
            <motion.div
              key="mobile-drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]"
              onClick={() => setMobileDrawerOpen(false)}
            >
              <motion.aside
                key="mobile-drawer-panel"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={SPRING_GENTLE}
                className="w-72 max-w-[82vw] h-full bg-bg-surface border-r border-border-line flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-border-line px-4 py-3">
                  <span className="font-bold text-sm">Navigasi Kelas</span>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle active:scale-95"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {renderSidebarLinks(true, () => setMobileDrawerOpen(false))}
                </div>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content Viewport dengan Route Fade + Slide halus */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="max-w-6xl mx-auto"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar dengan Sliding Pill */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border-line bg-bg-surface/95 backdrop-blur-md px-2 py-1.5 grid grid-cols-5">
        {[
          { to: '/', label: 'Beranda', icon: Home, end: true },
          {
            to: '/tugas',
            label: 'Tugas',
            icon: CheckSquare,
            badge: pendingTasksCount > 0 ? pendingTasksCount : undefined,
          },
          { to: '/materi', label: 'Materi', icon: BookOpen },
          { to: '/mapel', label: 'Mapel', icon: Compass },
          {
            to: profile ? '/akun' : '/login',
            label: profile ? 'Akun' : 'Masuk',
            icon: UserCircle2,
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95 ${
                  isActive ? 'text-accent font-semibold' : 'text-fg-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="mobile-bottom-nav-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-x-1.5 inset-y-0.5 rounded-xl bg-accent-soft pointer-events-none"
                    />
                  )}
                  <Icon className="relative z-10 h-4.5 w-4.5" />
                  <span className="relative z-10">{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="z-20 absolute top-0.5 right-3 rounded-full bg-accent text-accent-fg px-1 text-[9px] font-bold">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
