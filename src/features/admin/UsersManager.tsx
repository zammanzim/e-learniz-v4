import React, { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  ArrowUpAZ,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime } from '@/lib/time-wib';
import { adminProvisionStaffAuth, adminResetStudentSecret } from '@/lib/worker-api';
import { useAuth } from '@/features/auth/AuthContext';
import { useVisitors } from '@/features/visitors/VisitorContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Sheet } from '@/components/ui/Sheet';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Avatar, Button, SkeletonCard } from '@/components/ui/Primitives';
import type { UserProfile, UserRole, VisitorEntry } from '@/types/database';

interface ParsedImportRow {
  full_name: string;
  nickname: string;
  absence_no: number | null;
  org_role: string;
}

function parseBulkStudentLines(
  raw: string,
  autoNumber: boolean,
  startNumber: number,
): ParsedImportRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const result: ParsedImportRow[] = [];
  let nextNum = Math.max(1, startNumber);

  for (const line of lines) {
    // Deteksi nomor absen di awal baris (mis. "1. Budi Santoso" atau "01) Budi Santoso")
    let cleaned = line;
    let explicitNo: number | null = null;
    const prefixMatch = cleaned.match(/^(\d{1,2})\s*[.)\-:]\s+(.+)$/);
    if (prefixMatch) {
      explicitNo = Number(prefixMatch[1]);
      cleaned = prefixMatch[2].trim();
    }

    // Dukung pemisah tab, koma, atau titik koma: Nama Lengkap, Panggilan, Jabatan
    const parts = cleaned
      .split(/[\t,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const fullName = parts[0];
    if (!fullName) continue;

    const nickname = parts[1] || fullName.split(/\s+/)[0] || fullName;
    const orgRole = parts[2] || '';
    const absenceNo = explicitNo ?? (autoNumber ? nextNum++ : null);
    if (explicitNo !== null && autoNumber) {
      nextNum = Math.max(nextNum, explicitNo + 1);
    }

    result.push({
      full_name: fullName,
      nickname,
      absence_no: absenceNo,
      org_role: orgRole,
    });
  }

  return result;
}

export function UsersManager() {
  const { activeClass, classes, isClassAdmin, isSuperAdmin } = useAuth();
  const { onlineKeys } = useVisitors();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'staff'>('all');
  const [activeFilter, setActiveFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [busyBulk, setBusyBulk] = useState(false);

  // Modal Tambah / Edit Satuan
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [absenceNo, setAbsenceNo] = useState('');
  const [orgRole, setOrgRole] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [saving, setSaving] = useState(false);

  // Modal Import Massal Siswa
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importAutoAbsen, setImportAutoAbsen] = useState(true);
  const [importing, setImporting] = useState(false);

  // Modal Pindah Kelas Massal (super_admin)
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTargetClassId, setMoveTargetClassId] = useState('');
  const [moving, setMoving] = useState(false);

  // Modal Set Login Staf (super_admin)
  const [staffCredModal, setStaffCredModal] = useState<UserProfile | null>(null);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  // Confirm Dialog
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [classId, activeFilter, roleFilter]);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users-v2', classId, isSuperAdmin],
    enabled: Boolean(classId && isClassAdmin),
    queryFn: async () => {
      let userQuery = supabase
        .from('users')
        .select('*')
        .order('role', { ascending: true })
        .order('absence_no', { ascending: true, nullsFirst: false })
        .order('full_name', { ascending: true });

      if (isSuperAdmin) {
        userQuery = userQuery.or(`class_id.eq.${classId},class_id.is.null`);
      } else {
        userQuery = userQuery.eq('class_id', classId!);
      }

      const [usersRes, visitorsRes] = await Promise.all([
        userQuery,
        supabase
          .from('visitors')
          .select('user_id, visited_at, last_page')
          .eq('class_id', classId!)
          .not('user_id', 'is', null),
      ]);

      if (usersRes.error) throw usersRes.error;

      const lastVisitMap = new Map<number, Pick<VisitorEntry, 'visited_at' | 'last_page'>>();
      ((visitorsRes.data || []) as Pick<VisitorEntry, 'user_id' | 'visited_at' | 'last_page'>[]).forEach(
        (v) => {
          if (v.user_id) {
            lastVisitMap.set(v.user_id, { visited_at: v.visited_at, last_page: v.last_page });
          }
        },
      );

      return {
        users: (usersRes.data || []) as UserProfile[],
        lastVisitMap,
      };
    },
  });

  const users = data?.users || [];
  const lastVisitMap = data?.lastVisitMap || new Map<number, Pick<VisitorEntry, 'visited_at' | 'last_page'>>();

  const activeCount = useMemo(() => users.filter((u) => u.is_active).length, [users]);
  const inactiveCount = useMemo(() => users.filter((u) => !u.is_active).length, [users]);

  const maxExistingAbsen = useMemo(() => {
    let max = 0;
    users.forEach((u) => {
      if (u.role === 'student' && u.is_active && u.absence_no && u.absence_no > max) {
        max = u.absence_no;
      }
    });
    return max;
  }, [users]);

  const parsedImportRows = useMemo(
    () => parseBulkStudentLines(importText, importAutoAbsen, maxExistingAbsen + 1),
    [importText, importAutoAbsen, maxExistingAbsen],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (activeFilter === 'active' && !u.is_active) return false;
      if (activeFilter === 'inactive' && u.is_active) return false;
      if (roleFilter === 'student' && u.role !== 'student') return false;
      if (roleFilter === 'staff' && u.role === 'student') return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.nickname.toLowerCase().includes(q) ||
        u.org_role.toLowerCase().includes(q) ||
        String(u.absence_no || '').includes(q)
      );
    });
  }, [users, activeFilter, roleFilter, search]);

  const manageableVisibleUsers = useMemo(
    () => filtered.filter((u) => isSuperAdmin || u.role === 'student'),
    [filtered, isSuperAdmin],
  );

  const allSelected =
    manageableVisibleUsers.length > 0 &&
    manageableVisibleUsers.every((u) => selectedIds.has(u.id));

  const selectedUsers = useMemo(
    () => users.filter((u) => selectedIds.has(u.id)),
    [users, selectedIds],
  );

  const selectedStudentsWithResettablePin = useMemo(
    () => selectedUsers.filter((u) => u.role === 'student' && (u.has_secret || u.is_claimed)),
    [selectedUsers],
  );

  const otherClassOptions = useMemo(
    () =>
      classes
        .filter((c) => c.id !== classId)
        .map((c) => ({ value: String(c.id), label: `${c.name} (${c.academic_year})` })),
    [classes, classId],
  );

  if (!isClassAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const invalidateUsers = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-users-v2', classId, isSuperAdmin] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-task-matrix', classId] }),
      queryClient.invalidateQueries({ queryKey: ['login-students', classId] }),
    ]);
  };

  function toggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(manageableVisibleUsers.map((u) => u.id)));
    }
  }

  function openCreate() {
    setEditing(null);
    setFullName('');
    setNickname('');
    setAbsenceNo(maxExistingAbsen > 0 ? String(maxExistingAbsen + 1) : '1');
    setOrgRole('');
    setRole('student');
    setFormOpen(true);
  }

  function openEdit(u: UserProfile) {
    setEditing(u);
    setFullName(u.full_name);
    setNickname(u.nickname);
    setAbsenceNo(u.absence_no ? String(u.absence_no) : '');
    setOrgRole(u.org_role || '');
    setRole(u.role);
    setFormOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !fullName.trim()) return;
    setSaving(true);
    try {
      const payload = {
        class_id: role === 'super_admin' ? null : classId,
        full_name: fullName.trim(),
        nickname: nickname.trim() || fullName.trim().split(/\s+/)[0],
        absence_no: absenceNo.trim() ? Number(absenceNo) : null,
        org_role: orgRole.trim(),
        role: isSuperAdmin ? role : 'student',
      };

      if (editing) {
        const { error } = await supabase.from('users').update(payload).eq('id', editing.id);
        if (error) throw error;
        toast('Data pengguna diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('users').insert(payload);
        if (error) throw error;
        toast('Pengguna baru berhasil ditambahkan.', 'success');
      }

      setFormOpen(false);
      await invalidateUsers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || parsedImportRows.length === 0) return;
    setImporting(true);
    try {
      const rows = parsedImportRows.map((r) => ({
        class_id: classId,
        full_name: r.full_name,
        nickname: r.nickname,
        absence_no: r.absence_no,
        org_role: r.org_role,
        role: 'student' as const,
        is_active: true,
      }));
      const { error } = await supabase.from('users').insert(rows);
      if (error) throw error;
      toast(`${rows.length} siswa baru berhasil diimpor ke ${activeClass?.name}!`, 'success');
      setImportText('');
      setImportOpen(false);
      await invalidateUsers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengimpor siswa.', 'error');
    } finally {
      setImporting(false);
    }
  }

  function requestAutoNumberAz() {
    const activeStudents = users
      .filter((u) => u.role === 'student' && u.is_active)
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id', { sensitivity: 'base' }));

    if (activeStudents.length === 0) {
      toast('Belum ada siswa aktif untuk diurutkan.', 'info');
      return;
    }

    setConfirmState({
      title: 'Urutkan Nomor Absen A–Z?',
      description: (
        <p>
          Nomor absen untuk <strong>{activeStudents.length} siswa aktif</strong> di{' '}
          <strong>{activeClass?.name}</strong> akan diatur ulang 1 sampai {activeStudents.length}{' '}
          sesuai urutan abjad nama lengkap.
        </p>
      ),
      confirmLabel: 'Urutkan Sekarang',
      tone: 'primary',
      onConfirm: async () => {
        const results = await Promise.all(
          activeStudents.map((st, idx) =>
            supabase
              .from('users')
              .update({ absence_no: idx + 1 })
              .eq('id', st.id),
          ),
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) {
          toast(failed.error.message, 'error');
          return;
        }
        toast(`Nomor absen ${activeStudents.length} siswa berhasil diurutkan A–Z!`, 'success');
        await invalidateUsers();
      },
    });
  }

  function requestResetStudentPin(u: UserProfile) {
    setConfirmState({
      title: `Reset PIN ${u.nickname || u.full_name}?`,
      description: (
        <p>
          PIN/Password milik <strong>{u.full_name}</strong> akan dihapus dan akun dikembalikan ke
          status belum diklaim agar siswa bisa masuk ulang.
        </p>
      ),
      confirmLabel: 'Reset PIN',
      tone: 'warning',
      onConfirm: async () => {
        try {
          await adminResetStudentSecret(u.id);
          toast(`PIN akun ${u.nickname || u.full_name} berhasil direset!`, 'success');
          await invalidateUsers();
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Gagal mereset PIN siswa.', 'error');
        }
      },
    });
  }

  function requestBulkResetPin() {
    if (selectedStudentsWithResettablePin.length === 0) return;
    setConfirmState({
      title: `Reset PIN ${selectedStudentsWithResettablePin.length} Siswa?`,
      description: (
        <p>
          Seluruh <strong>{selectedStudentsWithResettablePin.length} siswa terpilih</strong> akan
          direset PIN-nya dan kembali ke status belum diklaim.
        </p>
      ),
      confirmLabel: `Reset ${selectedStudentsWithResettablePin.length} PIN`,
      tone: 'warning',
      onConfirm: async () => {
        setBusyBulk(true);
        try {
          let okCount = 0;
          for (const st of selectedStudentsWithResettablePin) {
            await adminResetStudentSecret(st.id);
            okCount++;
          }
          toast(`${okCount} akun siswa berhasil direset PIN-nya.`, 'success');
          setSelectedIds(new Set());
          await invalidateUsers();
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Sebagian reset PIN gagal.', 'error');
        } finally {
          setBusyBulk(false);
        }
      },
    });
  }

  async function handleToggleActive(u: UserProfile) {
    const nextActive = !u.is_active;
    const { error } = await supabase
      .from('users')
      .update({ is_active: nextActive })
      .eq('id', u.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(
      nextActive
        ? `${u.full_name} diaktifkan kembali.`
        : `${u.full_name} diarsipkan (disembunyikan dari daftar login).`,
      'info',
    );
    await invalidateUsers();
  }

  async function handleBulkToggleActive(nextActive: boolean) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBusyBulk(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: nextActive })
        .in('id', ids);
      if (error) throw error;
      toast(
        `${ids.length} akun berhasil ${nextActive ? 'diaktifkan kembali' : 'diarsipkan'}.`,
        'success',
      );
      setSelectedIds(new Set());
      await invalidateUsers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memperbarui status akun.', 'error');
    } finally {
      setBusyBulk(false);
    }
  }

  async function handleBulkMoveClass(e: React.FormEvent) {
    e.preventDefault();
    const ids = selectedUsers.filter((u) => u.role !== 'super_admin').map((u) => u.id);
    if (ids.length === 0 || !moveTargetClassId) return;
    setMoving(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({ class_id: Number(moveTargetClassId) })
        .in('id', ids);
      if (error) throw error;
      const targetName =
        classes.find((c) => c.id === Number(moveTargetClassId))?.name || 'kelas tujuan';
      toast(`${ids.length} pengguna dipindahkan ke ${targetName}.`, 'success');
      setMoveOpen(false);
      setSelectedIds(new Set());
      await invalidateUsers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memindahkan kelas.', 'error');
    } finally {
      setMoving(false);
    }
  }

  function requestDeleteUser(u: UserProfile) {
    setConfirmState({
      title: `Hapus permanen "${u.full_name}"?`,
      description: (
        <div className="space-y-1.5">
          <p>
            Akun dan seluruh progres tugas milik <strong>{u.full_name}</strong> akan dihapus
            permanen.
          </p>
          <p className="text-xs text-fg-muted">
            Tips: Jika siswa hanya pindah/keluar, lebih aman gunakan tombol <strong>Arsipkan</strong>{' '}
            agar riwayat progres tetap tersimpan.
          </p>
        </div>
      ),
      confirmLabel: 'Hapus Permanen',
      tone: 'danger',
      onConfirm: async () => {
        const { error } = await supabase.from('users').delete().eq('id', u.id);
        if (error) {
          toast(error.message, 'error');
          return;
        }
        toast('Pengguna dihapus permanen.', 'info');
        await invalidateUsers();
      },
    });
  }

  async function handleProvisionStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!staffCredModal) return;
    setSavingCred(true);
    try {
      await adminProvisionStaffAuth(staffCredModal.id, staffEmail, staffPassword);
      toast('Email & password login staf berhasil diatur!', 'success');
      setStaffCredModal(null);
      setStaffEmail('');
      setStaffPassword('');
      await invalidateUsers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengatur kredensial staf.', 'error');
    } finally {
      setSavingCred(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar Utama */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'active', label: `Aktif (${activeCount})` },
              { key: 'inactive', label: `Arsip (${inactiveCount})` },
              { key: 'all', label: `Semua (${users.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setActiveFilter(f.key)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeFilter === f.key
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={requestAutoNumberAz}
            title="Urutkan nomor absen 1..N sesuai abjad nama siswa aktif"
          >
            <ArrowUpAZ className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Urut Absen A–Z</span>
            <span className="sm:hidden">A–Z</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setImportText('');
              setImportOpen(true);
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            Import Massal
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Tambah Warga
          </Button>
        </div>
      </div>

      {/* Pencarian & Filter Peran */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, panggilan, jabatan, atau absen..."
            className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
          />
        </div>

        <Dropdown
          value={roleFilter}
          onChange={(v) => setRoleFilter(v as typeof roleFilter)}
          options={[
            { value: 'all', label: 'Semua Peran' },
            { value: 'student', label: 'Khusus Siswa' },
            { value: 'staff', label: 'Guru & Pengurus' },
          ]}
          size="sm"
          searchable={false}
          className="sm:w-48"
        />
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-accent/35 bg-accent-soft/60 px-4 py-2.5">
          <span className="text-xs font-semibold text-accent">
            {selectedIds.size} warga kelas dipilih
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedStudentsWithResettablePin.length > 0 && (
              <Button
                variant="secondary"
                size="xs"
                disabled={busyBulk}
                onClick={requestBulkResetPin}
              >
                <RotateCcw className="h-3 w-3" />
                Reset PIN ({selectedStudentsWithResettablePin.length})
              </Button>
            )}
            {isSuperAdmin && otherClassOptions.length > 0 && (
              <Button
                variant="secondary"
                size="xs"
                disabled={busyBulk}
                onClick={() => {
                  setMoveTargetClassId(otherClassOptions[0]?.value || '');
                  setMoveOpen(true);
                }}
              >
                <ArrowRightLeft className="h-3 w-3" />
                Pindah Kelas
              </Button>
            )}
            {activeFilter !== 'inactive' ? (
              <Button
                variant="secondary"
                size="xs"
                disabled={busyBulk}
                onClick={() => void handleBulkToggleActive(false)}
              >
                <UserX className="h-3 w-3" />
                Arsipkan
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="xs"
                disabled={busyBulk}
                onClick={() => void handleBulkToggleActive(true)}
              >
                <UserCheck className="h-3 w-3" />
                Aktifkan Kembali
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              disabled={busyBulk}
              onClick={() => setSelectedIds(new Set())}
            >
              Batal
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {isLoading ? (
        <SkeletonCard rows={5} />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border-line bg-bg-subtle/60 text-fg-secondary">
                  <th className="pl-4 pr-2 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      disabled={manageableVisibleUsers.length === 0}
                      className="rounded accent-accent"
                      aria-label="Pilih semua"
                    />
                  </th>
                  <th className="px-3 py-3 font-semibold">Warga Kelas</th>
                  <th className="px-3 py-3 font-semibold">Peran / Jabatan</th>
                  <th className="px-3 py-3 font-semibold">Status & Aktivitas</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-line">
                {filtered.map((u) => {
                  const canManageRow = isSuperAdmin || u.role === 'student';
                  const checked = selectedIds.has(u.id);
                  const isOnline = onlineKeys.has(`u:${u.id}`);
                  const lastVisit = lastVisitMap.get(u.id);

                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors ${
                        !u.is_active
                          ? 'opacity-60 bg-bg-subtle/20'
                          : checked
                            ? 'bg-accent-soft/25'
                            : 'hover:bg-bg-subtle/30'
                      }`}
                    >
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          disabled={!canManageRow}
                          checked={checked}
                          onChange={() => toggleSelect(u.id)}
                          className="rounded accent-accent disabled:opacity-30"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="relative shrink-0">
                            <Avatar name={u.full_name} src={u.avatar_url} size="sm" />
                            {isOnline && (
                              <span
                                title="Sedang Online"
                                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-bg-surface"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-fg-primary flex items-center gap-1.5">
                              <span className="truncate">
                                {u.absence_no ? `${u.absence_no}. ` : ''}
                                {u.full_name}
                              </span>
                              {!u.is_active && (
                                <span className="rounded bg-bg-subtle px-1.5 py-0.2 text-[9px] uppercase font-bold text-fg-muted">
                                  Arsip
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-fg-muted">{u.nickname}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              u.role === 'student'
                                ? 'bg-bg-subtle text-fg-secondary'
                                : 'bg-accent-soft text-accent'
                            }`}
                          >
                            {u.role.replace('_', ' ')}
                          </span>
                          {u.org_role && (
                            <span className="rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 px-2 py-0.5 text-[10px] font-semibold">
                              {u.org_role}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <div className="space-y-0.5">
                          {u.role !== 'student' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {u.auth_user_id ? 'Auth Terhubung' : 'Belum Set Login'}
                            </span>
                          ) : u.has_secret ? (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                              <Lock className="h-3.5 w-3.5" />
                              Terkunci PIN
                            </span>
                          ) : u.is_claimed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                              <Unlock className="h-3.5 w-3.5" />
                              Aktif (Tanpa PIN)
                            </span>
                          ) : (
                            <span className="text-fg-muted">Belum Diklaim</span>
                          )}

                          <div className="text-[10px] text-fg-muted">
                            {isOnline ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                Online sekarang
                              </span>
                            ) : lastVisit ? (
                              <span>Terakhir: {formatWibDateTime(lastVisit.visited_at)}</span>
                            ) : (
                              <span>Belum tercatat online</span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {u.role === 'student' && (u.has_secret || u.is_claimed) && (
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => requestResetStudentPin(u)}
                              title="Reset PIN / Buka Kunci Akun"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Reset PIN
                            </Button>
                          )}

                          {isSuperAdmin && u.role !== 'student' && (
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => {
                                setStaffCredModal(u);
                                setStaffEmail('');
                                setStaffPassword('');
                              }}
                              title="Atur Email & Password Login Staf"
                            >
                              <KeyRound className="h-3 w-3" />
                              Set Login
                            </Button>
                          )}

                          {canManageRow && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(u)}
                                className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                                title={u.is_active ? 'Arsipkan / Nonaktifkan' : 'Aktifkan Kembali'}
                              >
                                {u.is_active ? (
                                  <UserX className="h-3.5 w-3.5" />
                                ) : (
                                  <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(u)}
                                className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                                title="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteUser(u)}
                                className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                                title="Hapus Permanen"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-fg-muted">
                      Tidak ada warga kelas yang sesuai filter saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sheet Tambah/Edit User */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Warga Kelas' : 'Tambah Warga Kelas'}
        subtitle={activeClass?.name}
        badge={editing ? 'Edit' : 'Baru'}
        showShortcutHint
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={saving || !fullName.trim()}
              onClick={(e) => void handleSaveUser(e)}
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Muhammad Nizam"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nama Panggilan
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Nizam"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Nomor Absen (Siswa)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={absenceNo}
                onChange={(e) => setAbsenceNo(e.target.value)}
                placeholder="1"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Jabatan Organisasi Kelas (Opsional)
              </label>
              <input
                type="text"
                value={orgRole}
                onChange={(e) => setOrgRole(e.target.value)}
                placeholder="Ketua Kelas / Sekretaris / Bendahara"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            {isSuperAdmin && (
              <div>
                <label className="block text-xs font-semibold text-fg-secondary mb-1">
                  Peran Sistem (Role)
                </label>
                <Dropdown
                  value={role}
                  onChange={(v) => setRole(v as UserRole)}
                  options={[
                    { value: 'student', label: 'Siswa (student)' },
                    { value: 'class_admin', label: 'Pengurus Kelas (class_admin)' },
                    { value: 'teacher', label: 'Guru (teacher)' },
                    { value: 'super_admin', label: 'Super Admin (lintas kelas)' },
                  ]}
                  searchable={false}
                />
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Sheet Import Massal Siswa */}
      <Sheet
        open={importOpen}
        onClose={() => {
          if (!importing) setImportOpen(false);
        }}
        title="Import Massal Siswa"
        subtitle={`Tambahkan banyak siswa sekaligus ke ${activeClass?.name || 'kelas'}`}
        icon={Upload}
        badge="Bulk"
        badgeTone="info"
        size="wide"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={importing}
              onClick={() => setImportOpen(false)}
            >
              Batal
            </Button>
            <Button
              size="sm"
              disabled={importing || parsedImportRows.length === 0}
              onClick={(e) => void handleBulkImport(e)}
            >
              {importing
                ? 'Mengimpor...'
                : `Impor ${parsedImportRows.length} Siswa`}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleBulkImport(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-fg-secondary">
              Tempel Daftar Nama Siswa (1 siswa per baris)
            </label>
            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`Contoh format yang didukung:\n1. Alena Al Zahra\n2. Bintang Alim, Bintang, Ketua Kelas\nCitra Lestari`}
              className="w-full rounded-xl border border-border-line bg-bg-canvas p-3.5 text-xs sm:text-sm font-mono text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
              <span>Format opsional: &ldquo;No. Nama Lengkap, Panggilan, Jabatan&rdquo;</span>
              <label className="inline-flex items-center gap-1.5 text-fg-primary font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={importAutoAbsen}
                  onChange={(e) => setImportAutoAbsen(e.target.checked)}
                  className="rounded accent-accent"
                />
                <span>Otomatis lanjutkan nomor absen (mulai #{maxExistingAbsen + 1})</span>
              </label>
            </div>
          </div>

          {parsedImportRows.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-fg-primary">
                Pratinjau ({parsedImportRows.length} siswa siap diimpor)
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-border-line bg-bg-canvas">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-border-line bg-bg-subtle/60 text-fg-secondary">
                      <th className="px-3 py-2 w-14">Absen</th>
                      <th className="px-3 py-2">Nama Lengkap</th>
                      <th className="px-3 py-2">Panggilan</th>
                      <th className="px-3 py-2">Jabatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-line">
                    {parsedImportRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-1.5 font-mono text-fg-muted">
                          {row.absence_no ?? '-'}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-fg-primary">
                          {row.full_name}
                        </td>
                        <td className="px-3 py-1.5 text-fg-secondary">{row.nickname}</td>
                        <td className="px-3 py-1.5 text-fg-muted">{row.org_role || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </form>
      </Sheet>

      {/* Sheet Pindah Kelas Massal (super_admin) */}
      <Sheet
        open={moveOpen}
        onClose={() => {
          if (!moving) setMoveOpen(false);
        }}
        title="Pindah Kelas Massal"
        subtitle={`Memindahkan ${selectedUsers.filter((u) => u.role !== 'super_admin').length} warga kelas terpilih`}
        icon={ArrowRightLeft}
        badge="Super Admin"
        badgeTone="info"
        size="compact"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={moving} onClick={() => setMoveOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={moving || !moveTargetClassId}
              onClick={(e) => void handleBulkMoveClass(e)}
            >
              {moving ? 'Memindahkan...' : 'Pindahkan Sekarang'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleBulkMoveClass(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
              Pilih Kelas Tujuan
            </label>
            <Dropdown
              value={moveTargetClassId}
              onChange={setMoveTargetClassId}
              options={otherClassOptions}
              placeholder="Pilih kelas tujuan..."
            />
          </div>
          <p className="text-[11px] text-fg-muted leading-relaxed">
            Cocok saat kenaikan kelas atau mutasi siswa antar kelas paralel. Akun PIN siswa tetap
            aman dan otomatis tersinkron ke kelas baru.
          </p>
        </form>
      </Sheet>

      {/* Sheet Kredensial Login Staf (Khusus super_admin) */}
      <Modal
        open={Boolean(staffCredModal)}
        onClose={() => setStaffCredModal(null)}
        title={`Set Login Staf: ${staffCredModal?.full_name || ''}`}
        subtitle="Menghubungkan profil staf ke akun Supabase Auth"
        icon={KeyRound}
        badge="Auth"
        badgeTone="info"
        showShortcutHint
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setStaffCredModal(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={savingCred || !staffEmail.includes('@') || staffPassword.length < 6}
              onClick={(e) => void handleProvisionStaff(e)}
            >
              {savingCred ? 'Menyimpan...' : 'Simpan Login Staf'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleProvisionStaff(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Email Login Staf
            </label>
            <input
              type="email"
              required
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              placeholder="guru@e-learniz.my.id"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Password Login (Min. 6 Karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={staffPassword}
              onChange={(e) => setStaffPassword(e.target.value)}
              placeholder="Minimal 6 karakter..."
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          await confirmState?.onConfirm();
        }}
        title={confirmState?.title || 'Konfirmasi'}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel || 'Lanjutkan'}
        tone={confirmState?.tone || 'warning'}
      />
    </div>
  );
}
