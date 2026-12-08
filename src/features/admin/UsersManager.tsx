import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { adminProvisionStaffAuth, adminResetStudentSecret } from '@/lib/worker-api';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Avatar, Button, SkeletonCard } from '@/components/ui/Primitives';
import type { UserProfile, UserRole } from '@/types/database';

export function UsersManager() {
  const { activeClass, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'staff'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [absenceNo, setAbsenceNo] = useState('');
  const [orgRole, setOrgRole] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [saving, setSaving] = useState(false);

  const [staffCredModal, setStaffCredModal] = useState<UserProfile | null>(null);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['admin-users', classId, isSuperAdmin],
    enabled: Boolean(classId),
    queryFn: async () => {
      let query = supabase
        .from('users')
        .select('*')
        .order('role', { ascending: true })
        .order('absence_no', { ascending: true, nullsFirst: false })
        .order('full_name', { ascending: true });

      if (isSuperAdmin) {
        query = query.or(`class_id.eq.${classId},class_id.is.null`);
      } else {
        query = query.eq('class_id', classId!);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as UserProfile[];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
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
  }, [users, roleFilter, search]);

  function openCreate() {
    setEditing(null);
    setFullName('');
    setNickname('');
    setAbsenceNo('');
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
      await queryClient.invalidateQueries({ queryKey: ['admin-users', classId, isSuperAdmin] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetStudentPin(u: UserProfile) {
    if (
      !window.confirm(
        `Reset PIN/Password milik "${u.full_name}"? Akun siswa akan kembali ke status belum diklaim agar bisa masuk ulang.`,
      )
    ) {
      return;
    }
    try {
      await adminResetStudentSecret(u.id);
      toast(`PIN akun ${u.nickname || u.full_name} berhasil direset!`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['admin-users', classId, isSuperAdmin] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mereset PIN siswa.', 'error');
    }
  }

  async function handleDeleteUser(u: UserProfile) {
    if (!window.confirm(`Hapus "${u.full_name}" dari kelas?`)) return;
    const { error } = await supabase.from('users').delete().eq('id', u.id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast('Pengguna dihapus.', 'info');
    await queryClient.invalidateQueries({ queryKey: ['admin-users', classId, isSuperAdmin] });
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
      await queryClient.invalidateQueries({ queryKey: ['admin-users', classId, isSuperAdmin] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengatur kredensial staf.', 'error');
    } finally {
      setSavingCred(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-64">
          <div className="relative flex-1 min-w-52">
            <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, panggilan, jabatan, atau absen..."
              className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
            className="rounded-xl border border-border-line bg-bg-surface px-3 py-2 text-xs font-semibold text-fg-primary"
          >
            <option value="all">Semua ({users.length})</option>
            <option value="student">Siswa</option>
            <option value="staff">Guru & Admin</option>
          </select>
        </div>

        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Tambah Warga Kelas
        </Button>
      </div>

      {/* Table */}
      {isLoading ? (
        <SkeletonCard rows={5} />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border-line bg-bg-subtle/60 text-fg-secondary">
                  <th className="px-4 py-3 font-semibold">Warga Kelas</th>
                  <th className="px-3 py-3 font-semibold">Peran / Jabatan</th>
                  <th className="px-3 py-3 font-semibold">Status Keamanan</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-line">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u.full_name} src={u.avatar_url} size="sm" />
                        <div>
                          <div className="font-semibold text-fg-primary">
                            {u.absence_no ? `${u.absence_no}. ` : ''}
                            {u.full_name}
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
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {u.role === 'student' && (u.has_secret || u.is_claimed) && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => void handleResetStudentPin(u)}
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

                        {(isSuperAdmin || u.role === 'student') && (
                          <>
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
                              onClick={() => void handleDeleteUser(u)}
                              className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah/Edit User */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Warga Kelas' : 'Tambah Warga Kelas'}
        subtitle={activeClass?.name}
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
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-sm text-fg-primary"
                >
                  <option value="student">Siswa (student)</option>
                  <option value="class_admin">Pengurus Kelas (class_admin)</option>
                  <option value="teacher">Guru (teacher)</option>
                  <option value="super_admin">Super Admin (lintas kelas)</option>
                </select>
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal Kredensial Login Staf (Khusus super_admin) */}
      <Modal
        open={Boolean(staffCredModal)}
        onClose={() => setStaffCredModal(null)}
        title={`Set Login Staf: ${staffCredModal?.full_name || ''}`}
        subtitle="Menghubungkan profil staf ke akun Supabase Auth"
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
    </div>
  );
}
