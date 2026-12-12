import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ENV } from '@/lib/env';
import type { ClassRoom, UserProfile } from '@/types/database';

const ACTIVE_CLASS_STORAGE_KEY = 'elearniz_v4_class_slug';
const GUEST_NAME_STORAGE_KEY = 'elearniz_v4_guest_name';

interface AuthContextValue {
  classes: ClassRoom[];
  activeClass: ClassRoom | null;
  profile: UserProfile | null;
  guestName: string;
  loading: boolean;
  isGuest: boolean;
  isStaff: boolean;
  isClassAdmin: boolean;
  isSuperAdmin: boolean;
  studentPreview: boolean;
  setStudentPreview: (enabled: boolean) => void;
  canManageActiveClassContent: boolean;
  canAdminActiveClass: boolean;
  setActiveClassBySlug: (slug: string) => void;
  setGuestName: (name: string) => void;
  refreshProfile: () => Promise<void>;
  refreshClasses: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const FALLBACK_CLASS: ClassRoom = {
  id: 2,
  slug: ENV.DEFAULT_CLASS_SLUG,
  name: 'XI - RPL 2',
  academic_year: '2026/2027',
  homeroom_teacher: '',
  description: '',
  is_active: true,
  display_order: 1,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedClassSlug, setSelectedClassSlug] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('class');
    if (q) return q.toLowerCase();
    return localStorage.getItem(ACTIVE_CLASS_STORAGE_KEY) || ENV.DEFAULT_CLASS_SLUG;
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [guestName, setGuestNameState] = useState<string>(
    () => localStorage.getItem(GUEST_NAME_STORAGE_KEY) || '',
  );
  const [studentPreview, setStudentPreview] = useState(false);
  const [loading, setLoading] = useState(true);

  const refreshClasses = useCallback(async () => {
    const { data, error } = await supabase
      .from('classes')
      .select('*')
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('id', { ascending: true });

    if (!error && data && data.length > 0) {
      setClasses(data as ClassRoom[]);
    } else {
      setClasses([FALLBACK_CLASS]);
    }
  }, []);

  const fetchProfileForUid = useCallback(async (authUid: string | null) => {
    if (!authUid) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('auth_user_id', authUid)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) {
      setProfile(null);
      return;
    }
    setProfile(data as UserProfile);
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await fetchProfileForUid(data.session?.user?.id ?? null);
  }, [fetchProfileForUid]);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const [, sessionRes] = await Promise.all([refreshClasses(), supabase.auth.getSession()]);
        if (!mounted) return;
        await fetchProfileForUid(sessionRes.data.session?.user?.id ?? null);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    bootstrap();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void fetchProfileForUid(session?.user?.id ?? null);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshClasses, fetchProfileForUid]);

  // Jika user bukan super_admin dan punya class_id sendiri, sinkronkan kelas aktif ke kelasnya
  useEffect(() => {
    if (!profile || profile.role === 'super_admin' || !profile.class_id || classes.length === 0) {
      return;
    }
    const ownClass = classes.find((c) => c.id === profile.class_id);
    if (ownClass && ownClass.slug !== selectedClassSlug) {
      setSelectedClassSlug(ownClass.slug);
      localStorage.setItem(ACTIVE_CLASS_STORAGE_KEY, ownClass.slug);
    }
  }, [profile, classes, selectedClassSlug]);

  const setActiveClassBySlug = useCallback((slug: string) => {
    setSelectedClassSlug(slug);
    localStorage.setItem(ACTIVE_CLASS_STORAGE_KEY, slug);
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim();
    setGuestNameState(trimmed);
    if (trimmed) {
      localStorage.setItem(GUEST_NAME_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(GUEST_NAME_STORAGE_KEY);
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setStudentPreview(false);
  }, []);

  const activeClass = useMemo(() => {
    if (classes.length === 0) return FALLBACK_CLASS;
    return (
      classes.find((c) => c.slug === selectedClassSlug) ||
      classes.find((c) => c.slug === ENV.DEFAULT_CLASS_SLUG) ||
      classes[0]
    );
  }, [classes, selectedClassSlug]);

  const isGuest = !profile;
  const isSuperAdmin = profile?.role === 'super_admin';
  const isClassAdmin = profile?.role === 'class_admin' || isSuperAdmin;
  const isStaff =
    profile?.role === 'teacher' || profile?.role === 'class_admin' || profile?.role === 'super_admin';

  const canManageActiveClassContent = Boolean(
    !studentPreview &&
      (isSuperAdmin || (isStaff && activeClass && profile?.class_id === activeClass.id)),
  );

  const canAdminActiveClass = Boolean(
    !studentPreview &&
      (isSuperAdmin ||
        (profile?.role === 'class_admin' && activeClass && profile.class_id === activeClass.id)),
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      classes,
      activeClass,
      profile,
      guestName,
      loading,
      isGuest,
      isStaff,
      isClassAdmin,
      isSuperAdmin,
      studentPreview,
      setStudentPreview,
      canManageActiveClassContent,
      canAdminActiveClass,
      setActiveClassBySlug,
      setGuestName,
      refreshProfile,
      refreshClasses,
      signOut,
    }),
    [
      classes,
      activeClass,
      profile,
      guestName,
      loading,
      isGuest,
      isStaff,
      isClassAdmin,
      isSuperAdmin,
      studentPreview,
      canManageActiveClassContent,
      canAdminActiveClass,
      setActiveClassBySlug,
      setGuestName,
      refreshProfile,
      refreshClasses,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth wajib dipakai di dalam AuthProvider');
  return ctx;
}
