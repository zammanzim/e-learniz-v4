import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Eye,
  GraduationCap,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  formatProtectedStudentPassword,
  getStudentInternalEmail,
  supabase,
} from '@/lib/supabase';
import { resolveStaffEmail } from '@/lib/env';
import {
  claimStudentWithSecret,
  openUnprotectedStudentSession,
} from '@/lib/worker-api';
import { useAuth } from './AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Avatar, Button } from '@/components/ui/Primitives';
import { EASE_OUT_EXPO, SlidingTabPill } from '@/components/ui/MotionPrimitives';
import type { UserProfile } from '@/types/database';

type LoginTab = 'student' | 'staff' | 'guest';

export function LoginPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const {
    classes,
    activeClass,
    setActiveClassBySlug,
    setGuestName,
    guestName,
    refreshProfile,
  } = useAuth();

  const [tab, setTab] = useState<LoginTab>('student');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [wantPinOnClaim, setWantPinOnClaim] = useState(false);
  const [studentSecret, setStudentSecret] = useState('');
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [guestInput, setGuestInput] = useState(guestName);
  const [submitting, setSubmitting] = useState(false);

  const selectedClassId = activeClass?.id ?? null;

  const { data: classStudents = [], isLoading: loadingStudents } = useQuery({
    queryKey: ['login-students', selectedClassId],
    enabled: Boolean(selectedClassId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('class_id', selectedClassId!)
        .eq('role', 'student')
        .eq('is_active', true)
        .order('absence_no', { ascending: true, nullsFirst: false })
        .order('full_name', { ascending: true });
      if (error) throw error;
      return (data || []) as UserProfile[];
    },
  });

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.nickname.toLowerCase().includes(q) ||
        String(s.absence_no || '').includes(q),
    );
  }, [classStudents, searchQuery]);

  async function handleSelectStudent(student: UserProfile) {
    // Jika siswa sudah pernah memilih mode tanpa PIN (is_claimed && !has_secret), langsung masuk 1 klik!
    if (student.is_claimed && !student.has_secret) {
      setSubmitting(true);
      try {
        await openUnprotectedStudentSession(student.id, false);
        await refreshProfile();
        toast(`Selamat datang kembali, ${student.nickname || student.full_name}!`, 'success');
        navigate('/');
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Gagal membuka sesi siswa.', 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSelectedStudent(student);
    setStudentSecret('');
    setWantPinOnClaim(false);
  }

  async function handleClaimWithoutSecret() {
    if (!selectedStudent) return;
    setSubmitting(true);
    try {
      await openUnprotectedStudentSession(selectedStudent.id, true);
      await refreshProfile();
      toast(`Halo ${selectedStudent.nickname || selectedStudent.full_name}! Kamu masuk tanpa PIN.`, 'success');
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal masuk ke akun siswa.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClaimWithSecret(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent) return;
    if (studentSecret.trim().length < 4) {
      toast('PIN atau Password minimal 4 karakter.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await claimStudentWithSecret(selectedStudent.id, studentSecret);
      await refreshProfile();
      toast('PIN/Password berhasil dipasang & akun aktif!', 'success');
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengaktifkan PIN/Password.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProtectedStudentLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent) return;
    setSubmitting(true);
    try {
      const email = getStudentInternalEmail(selectedStudent.id);
      const password = formatProtectedStudentPassword(selectedStudent.id, studentSecret);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        throw new Error('PIN atau Password salah. Coba lagi atau minta Pengurus Kelas reset.');
      }
      await refreshProfile();
      toast(`Selamat datang, ${selectedStudent.nickname || selectedStudent.full_name}!`, 'success');
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal masuk.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStaffLogin(e: React.FormEvent) {
    e.preventDefault();
    const email = resolveStaffEmail(staffIdentifier);
    if (!email || !staffPassword.trim()) {
      toast('Masukkan email/username staf dan password.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: staffPassword.trim(),
      });
      if (error || !data.user) {
        throw new Error('Email/username atau password staf salah.');
      }

      const { data: staffRow } = await supabase
        .from('users')
        .select('role, nickname, full_name')
        .eq('auth_user_id', data.user.id)
        .maybeSingle();

      if (!staffRow || staffRow.role === 'student') {
        await supabase.auth.signOut();
        throw new Error('Akun ini belum terdaftar sebagai Guru / Pengurus Kelas di schema v4.');
      }

      await refreshProfile();
      toast(`Login staf berhasil sebagai ${staffRow.nickname || staffRow.full_name}.`, 'success');
      navigate('/');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal login staf.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnterGuest(e: React.FormEvent) {
    e.preventDefault();
    await supabase.auth.signOut();
    setGuestName(guestInput);
    toast('Masuk dalam Mode Tamu (Read-Only).', 'info');
    navigate('/');
  }

  return (
    <div className="min-h-dvh bg-bg-canvas flex flex-col justify-center py-8 px-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="w-full max-w-md mx-auto space-y-5"
      >
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg shadow-sm">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-fg-primary">E-Learniz v4</h1>
            <p className="text-sm text-fg-muted">Portal Belajar & Ekosistem Kelas Digital</p>
          </div>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-border-line bg-bg-surface shadow-sm overflow-hidden">
          {/* Role Switcher Tabs dengan Sliding Pill */}
          <div className="grid grid-cols-3 border-b border-border-line bg-bg-subtle/60 p-1.5 gap-1">
            {(
              [
                { key: 'student', label: 'Siswa', icon: Users },
                { key: 'staff', label: 'Guru / Admin', icon: ShieldCheck },
                { key: 'guest', label: 'Mode Tamu', icon: Eye },
              ] as Array<{ key: LoginTab; label: string; icon: typeof Users }>
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTab(item.key);
                    setSelectedStudent(null);
                  }}
                  className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'text-fg-primary' : 'text-fg-muted hover:text-fg-primary'
                  }`}
                >
                  {active && (
                    <SlidingTabPill
                      layoutId="login-role-tab-pill"
                      className="rounded-xl bg-bg-surface border border-border-line shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${tab}-${selectedStudent?.id ?? 'list'}-${wantPinOnClaim ? 'pin' : 'choice'}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="p-5 space-y-4"
            >
            {/* Pemilih Kelas untuk Siswa & Tamu */}
            {tab !== 'staff' && (
              <div>
                <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                  Pilih Kelas
                </label>
                <select
                  value={activeClass?.slug || ''}
                  onChange={(e) => {
                    setActiveClassBySlug(e.target.value);
                    setSelectedStudent(null);
                  }}
                  className="w-full rounded-xl border border-border-line bg-bg-subtle/50 px-3.5 py-2.5 text-sm font-medium text-fg-primary focus:border-accent focus:outline-none"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.slug}>
                      {cls.name} ({cls.academic_year})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* TAB 1: SISWA */}
            {tab === 'student' && !selectedStudent && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama atau nomor absen..."
                    className="w-full rounded-xl border border-border-line bg-bg-canvas pl-9 pr-3.5 py-2 text-sm text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {loadingStudents ? (
                    <div className="py-8 text-center text-xs text-fg-muted">
                      Memuat daftar siswa kelas...
                    </div>
                  ) : filteredStudents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-fg-muted">
                      Belum ada data siswa yang cocok di kelas ini.
                    </div>
                  ) : (
                    filteredStudents.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleSelectStudent(st)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-border-line bg-bg-canvas/60 hover:bg-bg-subtle hover:border-border-strong px-3 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={st.full_name} src={st.avatar_url} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-fg-primary truncate">
                              {st.full_name}
                            </div>
                            <div className="text-[11px] text-fg-muted flex items-center gap-1.5">
                              {st.absence_no ? <span>Absen #{st.absence_no}</span> : null}
                              {st.nickname ? <span>• {st.nickname}</span> : null}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {st.has_secret ? (
                            <span
                              title="Dilindungi PIN / Password"
                              className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[11px] font-medium"
                            >
                              <Lock className="h-3 w-3" />
                              PIN
                            </span>
                          ) : st.is_claimed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-medium">
                              <Unlock className="h-3 w-3" />
                              Instan
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft text-accent px-2 py-0.5 text-[11px] font-medium">
                              <Sparkles className="h-3 w-3" />
                              Baru
                            </span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* DETAIL KLAIM / PIN SISWA */}
            {tab === 'student' && selectedStudent && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg-primary cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Ganti nama siswa
                </button>

                <div className="flex items-center gap-3 rounded-xl border border-border-line bg-bg-subtle/60 p-3">
                  <Avatar name={selectedStudent.full_name} src={selectedStudent.avatar_url} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-fg-primary truncate">
                      {selectedStudent.full_name}
                    </div>
                    <div className="text-xs text-fg-muted">{activeClass?.name}</div>
                  </div>
                </div>

                {selectedStudent.has_secret ? (
                  <form onSubmit={(e) => void handleProtectedStudentLogin(e)} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                        Masukkan PIN / Password Kamu
                      </label>
                      <input
                        type="password"
                        autoFocus
                        required
                        value={studentSecret}
                        onChange={(e) => setStudentSecret(e.target.value)}
                        placeholder="Ketik PIN atau Password..."
                        className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2.5 text-sm text-fg-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={submitting}>
                      <KeyRound className="h-4 w-4" />
                      {submitting ? 'Memverifikasi...' : 'Masuk ke Akun'}
                    </Button>
                    <p className="text-[11px] text-center text-fg-muted">
                      Lupa PIN/Password? Minta Pengurus Kelas atau Admin mereset akunmu di Studio Admin.
                    </p>
                  </form>
                ) : !wantPinOnClaim ? (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-border-line bg-bg-canvas p-3.5 space-y-1">
                      <div className="text-xs font-semibold text-fg-primary">
                        Aktivasi Akun Pertama Kali
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Kamu bebas memilih: mau pasang PIN/Password supaya akunmu terkunci dari teman lain, atau langsung masuk tanpa PIN.
                      </p>
                    </div>

                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => setWantPinOnClaim(true)}
                      disabled={submitting}
                    >
                      <Lock className="h-4 w-4" />
                      Pasang PIN / Password Sendiri
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      onClick={() => void handleClaimWithoutSecret()}
                      disabled={submitting}
                    >
                      <UserCheck className="h-4 w-4" />
                      {submitting ? 'Menyiapkan Sesi...' : 'Langsung Masuk Tanpa PIN'}
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleClaimWithSecret(e)} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                        Buat PIN / Password Baru (Min. 4 Karakter)
                      </label>
                      <input
                        type="password"
                        autoFocus
                        required
                        minLength={4}
                        value={studentSecret}
                        onChange={(e) => setStudentSecret(e.target.value)}
                        placeholder="Contoh: 4 digit PIN atau password..."
                        className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2.5 text-sm text-fg-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setWantPinOnClaim(false)}
                        disabled={submitting}
                      >
                        Batal
                      </Button>
                      <Button type="submit" className="flex-1" disabled={submitting}>
                        {submitting ? 'Menyimpan...' : 'Simpan & Masuk'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 2: STAFF */}
            {tab === 'staff' && (
              <form onSubmit={(e) => void handleStaffLogin(e)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                    Email atau Username Staf
                  </label>
                  <input
                    type="text"
                    required
                    value={staffIdentifier}
                    onChange={(e) => setStaffIdentifier(e.target.value)}
                    placeholder="Contoh: nizam atau guru@e-learniz.my.id"
                    className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2.5 text-sm text-fg-primary focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Masukkan password akun staf..."
                    className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2.5 text-sm text-fg-primary focus:border-accent focus:outline-none"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? 'Memverifikasi...' : 'Masuk Mode Guru / Admin'}
                </Button>
              </form>
            )}

            {/* TAB 3: GUEST */}
            {tab === 'guest' && (
              <form onSubmit={(e) => void handleEnterGuest(e)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                    Nama Panggilan Tamu (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={guestInput}
                    onChange={(e) => setGuestInput(e.target.value)}
                    placeholder="Kosongkan untuk otomatis Tamu #..."
                    className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2.5 text-sm text-fg-primary focus:border-accent focus:outline-none"
                  />
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  Mode Tamu dapat melihat jadwal harian, pengumuman, materi, dan daftar tugas, namun tidak bisa mencentang progres tugas.
                </p>
                <Button type="submit" variant="secondary" className="w-full">
                  <Eye className="h-4 w-4" />
                  Lanjut sebagai Tamu
                </Button>
              </form>
            )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
