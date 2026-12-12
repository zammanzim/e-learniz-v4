import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  GraduationCap,
  LogIn,
  LogOut,
  Moon,
  Sun,
  User,
  UserCircle2,
} from 'lucide-react';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/features/personalization/ThemeContext';
import { useVisitors } from '@/features/visitors/VisitorContext';
import { Avatar } from '@/components/ui/Primitives';

interface MenuPos {
  top: number;
  right: number;
}

/**
 * Header kanan atas bergaya legacy v2: "Hai, <Nama> (PP bulat) ⌄"
 * Membuka menu dropdown GPU berisi Akun/Masuk, Tema Gelap/Terang, Class Switcher, dan Visitor.
 */
export function HeaderMoreMenu() {
  const {
    classes,
    activeClass,
    profile,
    guestName,
    isGuest,
    isSuperAdmin,
    setActiveClassBySlug,
    signOut,
  } = useAuth();
  const { resolvedDark, setMode, prefs, t } = useTheme();
  const { visitors, onlineKeys, openVisitorModal } = useVisitors();

  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [shown, setShown] = useState(false);
  const [pos, setPos] = useState<MenuPos>({ top: 56, right: 12 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const canSwitchClass = (isSuperAdmin || isGuest) && classes.length > 1;
  const isId = prefs.locale === 'id';

  const shortDisplayName = useMemo(() => {
    if (profile) {
      const raw = profile.nickname || profile.full_name.split(/\s+/)[0] || 'Siswa';
      return raw.trim() || 'Siswa';
    }
    const cleanGuest = guestName.trim();
    return cleanGuest || (isId ? 'Tamu' : 'Guest');
  }, [profile, guestName, isId]);

  const close = useCallback(() => setOpen(false), []);
  useOverlayBackClose(open, close);

  const computePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const right = Math.max(10, window.innerWidth - rect.right);
    const top = Math.min(window.innerHeight - 160, rect.bottom + 8);
    setPos({ top, right });
  }, []);

  useEffect(() => {
    if (open) {
      computePos();
      setRendered(true);
      return;
    }
    setShown(false);
    const timer = window.setTimeout(() => setRendered(false), 160);
    return () => window.clearTimeout(timer);
  }, [open, computePos]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      if (panelRef.current) void panelRef.current.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => setShown(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [rendered, open]);

  // Tutup saat klik di luar, Escape, atau resize viewport
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onResize = () => computePos();

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, computePos]);

  const roleLabel = useMemo(() => {
    if (!profile) return isId ? 'Mode Tamu' : 'Guest Mode';
    if (profile.role === 'super_admin') return 'Super Admin';
    if (profile.role === 'teacher') return isId ? 'Guru' : 'Teacher';
    if (profile.role === 'class_admin') return isId ? 'Pengurus Kelas' : 'Class Admin';
    return isId ? 'Siswa' : 'Student';
  }, [profile, isId]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={isId ? 'Menu akun & pengaturan' : 'Account & settings menu'}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`group inline-flex items-center gap-2 rounded-full border pl-3 pr-2 py-1 transition-all active:scale-[0.98] cursor-pointer shrink-0 ${
          open
            ? 'border-accent bg-accent-soft/65 text-fg-primary'
            : 'border-border-line bg-bg-surface hover:bg-bg-subtle hover:border-border-strong text-fg-primary'
        }`}
      >
        <span className="text-xs font-medium text-fg-secondary whitespace-nowrap flex items-center gap-1">
          <span>{isId ? 'Hai,' : 'Hi,'}</span>
          <strong className="font-semibold text-fg-primary max-w-[92px] sm:max-w-[136px] truncate">
            {shortDisplayName}
          </strong>
        </span>

        {profile ? (
          profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={profile.full_name}
              className="h-7 w-7 rounded-full object-cover border border-border-line bg-bg-subtle shrink-0"
            />
          ) : (
            <span className="h-7 w-7 rounded-full bg-accent-soft text-accent border border-accent/20 text-[11px] font-bold flex items-center justify-center shrink-0">
              {(profile.nickname || profile.full_name || 'U')
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('') || 'U'}
            </span>
          )
        ) : (
          <span className="h-7 w-7 rounded-full bg-accent-soft text-accent border border-accent/20 flex items-center justify-center shrink-0">
            <User className="h-3.5 w-3.5" />
          </span>
        )}

        <ChevronDown
          className={`h-3.5 w-3.5 text-fg-muted transition-transform duration-150 shrink-0 ${
            open ? 'rotate-180 text-accent' : 'group-hover:text-fg-primary'
          }`}
        />
      </button>

      {rendered &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            data-elz-dd-portal={open ? 'open' : 'closing'}
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              right: `${pos.right}px`,
              transformOrigin: 'top right',
            }}
            className={`elz-dd-portal w-72 max-w-[calc(100vw-1.25rem)] rounded-2xl border border-border-line bg-bg-elevated shadow-xl p-2.5 space-y-2.5 ${
              shown ? 'is-shown' : ''
            }`}
          >
            {/* 1. Ringkasan Akun / Aksi Masuk */}
            {profile ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 px-1.5 py-1">
                  <Avatar name={profile.full_name} src={profile.avatar_url} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-fg-primary truncate">
                      {profile.full_name}
                    </div>
                    <div className="text-[11px] text-fg-muted truncate">
                      {roleLabel}
                      {activeClass ? ` · ${activeClass.name}` : ''}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <Link
                    to="/akun"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-line bg-bg-canvas/80 hover:bg-bg-subtle px-2.5 py-1.5 text-xs font-semibold text-fg-primary transition-colors"
                  >
                    <UserCircle2 className="h-3.5 w-3.5 text-accent" />
                    <span>{t('nav_account')}</span>
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      void signOut();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-line bg-bg-canvas/80 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-500 px-2.5 py-1.5 text-xs font-semibold text-fg-secondary transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t('logout_btn')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 px-1.5 py-0.5">
                  <span className="h-8 w-8 rounded-full bg-accent-soft text-accent border border-accent/20 flex items-center justify-center shrink-0">
                    <User className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-fg-primary truncate">
                      {shortDisplayName}
                    </div>
                    <div className="text-[11px] text-fg-muted truncate">
                      {roleLabel}
                      {activeClass ? ` · ${activeClass.name}` : ''}
                    </div>
                  </div>
                </div>
                <Link
                  to="/login"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent text-accent-fg hover:bg-accent-hover active:scale-[0.98] px-3 py-2 text-xs font-semibold shadow-xs transition-all"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>{isId ? 'Masuk Akun' : 'Sign In'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {/* 2. Tema Gelap / Terang */}
            <div className="border-t border-border-line pt-2.5 space-y-1.5">
              <div className="px-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
                {isId ? 'Tema Tampilan' : 'Appearance'}
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-bg-subtle p-1">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!resolvedDark}
                  onClick={() => setMode('light')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-semibold transition-all cursor-pointer ${
                    !resolvedDark
                      ? 'bg-bg-surface text-fg-primary border border-border-line shadow-2xs'
                      : 'text-fg-secondary hover:text-fg-primary'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                  <span>{isId ? 'Terang' : 'Light'}</span>
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={resolvedDark}
                  onClick={() => setMode('dark')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 px-2 text-xs font-semibold transition-all cursor-pointer ${
                    resolvedDark
                      ? 'bg-bg-surface text-fg-primary border border-border-line shadow-2xs'
                      : 'text-fg-secondary hover:text-fg-primary'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 text-accent" />
                  <span>{isId ? 'Gelap' : 'Dark'}</span>
                </button>
              </div>
            </div>

            {/* 3. Class Switcher / Kelas Aktif */}
            {activeClass && (
              <div className="border-t border-border-line pt-2.5 space-y-1.5">
                <div className="px-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
                  <span>
                    {canSwitchClass ? t('switch_class') : isId ? 'Kelas Aktif' : 'Active Class'}
                  </span>
                  {activeClass.academic_year && (
                    <span className="font-mono text-[10px] font-medium normal-case">
                      {activeClass.academic_year}
                    </span>
                  )}
                </div>

                {canSwitchClass ? (
                  <div className="max-h-40 overflow-y-auto space-y-0.5 pr-0.5">
                    {classes.map((cls) => {
                      const active = cls.slug === activeClass.slug;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            setActiveClassBySlug(cls.slug);
                            setOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors cursor-pointer text-left ${
                            active
                              ? 'bg-accent-soft text-accent font-semibold'
                              : 'text-fg-primary hover:bg-bg-subtle font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <GraduationCap
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-accent' : 'text-fg-muted'
                              }`}
                            />
                            <span className="truncate">{cls.name}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-border-line bg-bg-subtle/60 px-2.5 py-2 text-xs font-semibold text-fg-primary">
                    <GraduationCap className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span className="truncate">{activeClass.name}</span>
                  </div>
                )}
              </div>
            )}

            {/* 4. Statistik Pengunjung Kelas (Visitor) */}
            <div className="border-t border-border-line pt-2.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  openVisitorModal();
                }}
                className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-border-line bg-bg-canvas/70 hover:bg-bg-subtle hover:border-border-strong px-2.5 py-2 transition-all cursor-pointer text-left group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 shrink-0">
                    <Eye className="h-4 w-4" />
                    <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 animate-pulse ring-2 ring-bg-elevated" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-fg-primary truncate">
                      {isId ? 'Pengunjung Kelas' : 'Class Visitors'}
                    </div>
                    <div className="text-[11px] text-fg-muted truncate">
                      {visitors.length} {isId ? 'tercatat' : 'logged'}
                      {onlineKeys.size > 0
                        ? ` · ${onlineKeys.size} ${isId ? 'online' : 'online'}`
                        : ''}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-fg-muted group-hover:translate-x-0.5 group-hover:text-fg-primary transition-all shrink-0" />
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
