import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Camera, KeyRound, Lock, LogOut, Save, ShieldAlert, Unlock, User } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { updateOwnStudentSecret, uploadFileToR2 } from '@/lib/worker-api';
import { useAuth } from './AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Avatar, Button } from '@/components/ui/Primitives';

export function AccountPage() {
  const { profile, activeClass, loading, refreshProfile, signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [quote, setQuote] = useState('');
  const [wa, setWa] = useState('');
  const [ig, setIg] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [newSecret, setNewSecret] = useState('');
  const [savingSecret, setSavingSecret] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setNickname(profile.nickname || '');
    setBio(profile.bio || '');
    setQuote(profile.quote || '');
    setWa(profile.socials?.wa || '');
    setIg(profile.socials?.ig || '');
  }, [profile]);

  if (!loading && !profile) {
    return <Navigate to="/login" replace />;
  }

  if (!profile) {
    return null;
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    if (!file.type.startsWith('image/')) {
      toast('Pilih berkas gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('Ukuran foto profil maksimal 5 MB.', 'error');
      return;
    }

    setUploadingAvatar(true);
    try {
      const uploaded = await uploadFileToR2({
        subfolder: 'avatars',
        scopeId: profile.id,
        file,
      });
      const { error } = await supabase
        .from('users')
        .update({ avatar_url: uploaded.url })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      toast('Foto profil berhasil diperbarui!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengunggah foto profil.', 'error');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    try {
      const { error } = await supabase
        .from('users')
        .update({
          nickname: nickname.trim() || profile.full_name.split(' ')[0],
          bio: bio.trim(),
          quote: quote.trim(),
          socials: {
            ...profile.socials,
            wa: wa.trim(),
            ig: ig.trim(),
          },
        })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      toast('Profil berhasil disimpan.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveSecret(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;

    if (profile.role === 'student') {
      if (newSecret.trim().length < 4) {
        toast('PIN / Password minimal 4 karakter.', 'error');
        return;
      }
      setSavingSecret(true);
      try {
        await updateOwnStudentSecret('set', newSecret);
        await refreshProfile();
        setNewSecret('');
        toast('PIN / Password akun berhasil diperbarui!', 'success');
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Gagal memperbarui PIN.', 'error');
      } finally {
        setSavingSecret(false);
      }
      return;
    }

    // Staff password update via Supabase Auth langsung
    if (newSecret.trim().length < 6) {
      toast('Password akun staf minimal 6 karakter.', 'error');
      return;
    }
    setSavingSecret(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newSecret.trim() });
      if (error) throw error;
      setNewSecret('');
      toast('Password akun staf berhasil diperbarui.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengubah password staf.', 'error');
    } finally {
      setSavingSecret(false);
    }
  }

  async function handleRemoveStudentSecret() {
    if (!profile || profile.role !== 'student') return;
    setSavingSecret(true);
    try {
      await updateOwnStudentSecret('remove');
      await refreshProfile();
      toast('PIN dilepas. Sekarang kamu bisa masuk instan 1 klik.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal melepas PIN.', 'error');
    } finally {
      setSavingSecret(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg-primary">Pengaturan Akun</h1>
          <p className="text-sm text-fg-muted mt-0.5">
            Kelola profil warga kelas dan keamanan akses akun kamu.
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={async () => {
            await signOut();
            toast('Kamu telah keluar dari akun.', 'info');
            navigate('/login');
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Keluar Akun
        </Button>
      </div>

      {/* Kartu Identitas & Avatar */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative">
            <Avatar name={profile.full_name} src={profile.avatar_url} size="lg" />
            <label
              title="Ubah Foto Profil"
              className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-accent text-accent-fg flex items-center justify-center shadow-sm cursor-pointer hover:bg-accent-hover"
            >
              <Camera className="h-3.5 w-3.5" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploadingAvatar}
                onChange={(e) => void handleAvatarChange(e)}
              />
            </label>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-fg-primary">{profile.full_name}</h2>
              <span className="rounded-full bg-accent-soft text-accent px-2.5 py-0.5 text-[11px] font-semibold uppercase">
                {profile.role.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-fg-muted mt-0.5">
              {activeClass?.name || 'Lintas Kelas'}
              {profile.absence_no ? ` • Absen #${profile.absence_no}` : ''}
              {uploadingAvatar ? ' • Mengunggah foto...' : ''}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 pt-2 border-t border-border-line">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
            <User className="h-4 w-4 text-accent" />
            <span>Informasi Profil</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-fg-secondary mb-1">
                Nama Panggilan
              </label>
              <input
                type="text"
                maxLength={32}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-secondary mb-1">
                Kutipan Singkat (Quote)
              </label>
              <input
                type="text"
                maxLength={100}
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Motto singkat kamu..."
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-fg-secondary mb-1">Bio</label>
            <textarea
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Ceritakan sedikit tentang kamu (disiapkan juga untuk halaman Profil Kelas Fase 2)..."
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-fg-secondary mb-1">
                Nomor WhatsApp (Opsional)
              </label>
              <input
                type="text"
                maxLength={24}
                value={wa}
                onChange={(e) => setWa(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-secondary mb-1">
                Username Instagram (Opsional)
              </label>
              <input
                type="text"
                maxLength={40}
                value={ig}
                onChange={(e) => setIg(e.target.value)}
                placeholder="@username"
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={savingProfile}>
              <Save className="h-4 w-4" />
              {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
            </Button>
          </div>
        </form>
      </section>

      {/* Kartu Keamanan PIN / Password */}
      <section className="rounded-2xl border border-border-line bg-bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-fg-primary">
            <KeyRound className="h-4 w-4 text-accent" />
            <span>
              {profile.role === 'student' ? 'Kunci PIN / Password Akun (Opsional)' : 'Password Akun Staf'}
            </span>
          </div>

          {profile.role === 'student' && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                profile.has_secret
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }`}
            >
              {profile.has_secret ? (
                <>
                  <Lock className="h-3 w-3" /> Dilindungi PIN
                </>
              ) : (
                <>
                  <Unlock className="h-3 w-3" /> Masuk Instan (Tanpa PIN)
                </>
              )}
            </span>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveSecret(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-fg-secondary mb-1">
              {profile.has_secret ? 'Ganti PIN / Password Baru' : 'Pasang PIN / Password Baru'}
            </label>
            <input
              type="password"
              value={newSecret}
              onChange={(e) => setNewSecret(e.target.value)}
              placeholder={
                profile.role === 'student'
                  ? 'Minimal 4 karakter (angka PIN atau teks)...'
                  : 'Password baru minimal 6 karakter...'
              }
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {profile.role === 'student' && profile.has_secret ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleRemoveStudentSecret()}
                disabled={savingSecret}
              >
                <ShieldAlert className="h-4 w-4 text-amber-500" />
                Lepas PIN (Aktifkan Masuk Instan)
              </Button>
            ) : (
              <span className="text-xs text-fg-muted">
                {profile.role === 'student'
                  ? 'Pasang PIN jika tidak ingin teman sekelas membuka akunmu.'
                  : 'Gunakan password kuat untuk menjaga akses Studio Admin.'}
              </span>
            )}

            <Button type="submit" size="sm" disabled={savingSecret || !newSecret.trim()}>
              <Lock className="h-3.5 w-3.5" />
              {savingSecret ? 'Memproses...' : profile.has_secret ? 'Perbarui PIN' : 'Pasang PIN'}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
