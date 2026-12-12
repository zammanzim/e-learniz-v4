import { useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  FileText,
  HardDrive,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { deleteFileFromR2, listR2Objects } from '@/lib/worker-api';
import { formatBytes, formatWibDateTime } from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import type { MediaAttachment } from '@/types/database';

const FOLDER_META: Record<string, { label: string; colorClass: string }> = {
  materials: { label: 'Materi', colorClass: 'bg-blue-500' },
  assignments: { label: 'Tugas', colorClass: 'bg-emerald-500' },
  announcements: { label: 'Pengumuman', colorClass: 'bg-amber-500' },
  avatars: { label: 'Avatar', colorClass: 'bg-violet-500' },
  transfers: { label: 'Transfer', colorClass: 'bg-cyan-500' },
};

function isImageKey(key: string): boolean {
  return /\.(jpe?g|png|webp|gif|svg|avif)$/i.test(key);
}

function extractFolder(key: string): string {
  const parts = key.split('/');
  return parts[1] || 'other';
}

export function StorageManager() {
  const { isClassAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [onlyOrphans, setOnlyOrphans] = useState(false);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [cleaningAll, setCleaningAll] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['admin-r2-storage'],
    enabled: isClassAdmin,
    queryFn: async () => {
      const [objects, annRes, matRes, assRes, usersRes] = await Promise.all([
        listR2Objects('v4/'),
        supabase.from('announcements').select('attachments'),
        supabase.from('materials').select('attachments'),
        supabase.from('assignments').select('attachments'),
        supabase.from('users').select('avatar_url'),
      ]);

      const referencedUrls = new Set<string>();
      const referencedPaths = new Set<string>();

      const collect = (rows: Array<{ attachments?: MediaAttachment[] }> | null) => {
        (rows || []).forEach((r) => {
          (r.attachments || []).forEach((a) => {
            if (a.url) referencedUrls.add(a.url);
            if (a.path) referencedPaths.add(a.path);
          });
        });
      };

      collect(annRes.data as Array<{ attachments?: MediaAttachment[] }> | null);
      collect(matRes.data as Array<{ attachments?: MediaAttachment[] }> | null);
      collect(assRes.data as Array<{ attachments?: MediaAttachment[] }> | null);

      (usersRes.data || []).forEach((u: { avatar_url?: string }) => {
        if (u.avatar_url) referencedUrls.add(u.avatar_url);
      });

      return objects.map((obj) => ({
        ...obj,
        folder: extractFolder(obj.key),
        isImage: isImageKey(obj.key),
        inUse: referencedPaths.has(obj.key) || referencedUrls.has(obj.publicUrl),
      }));
    },
    retry: false,
  });

  const items = data || [];

  const breakdown = useMemo(() => {
    const byFolder = new Map<string, { count: number; bytes: number }>();
    let totalBytes = 0;
    let orphanCount = 0;
    let orphanBytes = 0;

    items.forEach((item) => {
      totalBytes += item.size;
      if (!item.inUse) {
        orphanCount++;
        orphanBytes += item.size;
      }
      const prev = byFolder.get(item.folder) || { count: 0, bytes: 0 };
      byFolder.set(item.folder, { count: prev.count + 1, bytes: prev.bytes + item.size });
    });

    return { byFolder, totalBytes, orphanCount, orphanBytes };
  }, [items]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (onlyOrphans && item.inUse) return false;
      if (folderFilter !== 'all' && item.folder !== folderFilter) return false;
      if (!q) return true;
      return item.key.toLowerCase().includes(q);
    });
  }, [items, onlyOrphans, folderFilter, search]);

  const orphanItems = useMemo(() => items.filter((i) => !i.inUse), [items]);

  if (!isClassAdmin) {
    return <Navigate to="/admin" replace />;
  }

  function requestDeleteOne(key: string) {
    setConfirmState({
      title: 'Hapus Berkas dari R2?',
      description: (
        <p>
          Objek <code className="text-xs bg-bg-subtle px-1.5 py-0.5 rounded">{key}</code> akan
          dihapus permanen dari Cloudflare R2.
        </p>
      ),
      confirmLabel: 'Hapus Permanen',
      onConfirm: async () => {
        setDeletingKey(key);
        try {
          await deleteFileFromR2(key);
          toast('Berkas dihapus dari R2.', 'success');
          await queryClient.invalidateQueries({ queryKey: ['admin-r2-storage'] });
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Gagal menghapus objek R2.', 'error');
        } finally {
          setDeletingKey(null);
        }
      },
    });
  }

  function requestCleanAllOrphans() {
    if (orphanItems.length === 0) return;
    setConfirmState({
      title: `Bersihkan ${orphanItems.length} Berkas Tak Terpakai?`,
      description: (
        <p>
          Sebanyak <strong>{orphanItems.length} berkas</strong> (total{' '}
          <strong>{formatBytes(breakdown.orphanBytes)}</strong>) yang sudah tidak terhubung ke
          materi, tugas, pengumuman, atau profil akan dihapus permanen dari Cloudflare R2.
        </p>
      ),
      confirmLabel: `Hapus ${orphanItems.length} Berkas`,
      onConfirm: async () => {
        setCleaningAll(true);
        let ok = 0;
        let fail = 0;
        try {
          for (const obj of orphanItems) {
            try {
              await deleteFileFromR2(obj.key);
              ok++;
            } catch {
              fail++;
            }
          }
          toast(
            fail === 0
              ? `${ok} berkas tak terpakai berhasil dibersihkan!`
              : `${ok} berkas dihapus, ${fail} gagal dihapus.`,
            fail === 0 ? 'success' : 'info',
          );
          await queryClient.invalidateQueries({ queryKey: ['admin-r2-storage'] });
        } finally {
          setCleaningAll(false);
        }
      },
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">
            Manajemen Penyimpanan Cloudflare R2 (`v4/`)
          </h2>
          <p className="text-xs text-fg-muted">
            {items.length} berkas ({formatBytes(breakdown.totalBytes)}) • {breakdown.orphanCount}{' '}
            tak terpakai ({formatBytes(breakdown.orphanBytes)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {breakdown.orphanCount > 0 && (
            <Button
              variant="danger"
              size="xs"
              disabled={cleaningAll}
              onClick={requestCleanAllOrphans}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {cleaningAll
                ? 'Membersihkan...'
                : `Bersihkan ${breakdown.orphanCount} Tak Terpakai`}
            </Button>
          )}

          <Button
            variant="secondary"
            size="xs"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Segarkan
          </Button>
        </div>
      </div>

      {/* Breakdown Bar per Kategori Folder */}
      {items.length > 0 && breakdown.totalBytes > 0 && (
        <div className="rounded-2xl border border-border-line bg-bg-surface p-4 space-y-2.5 shadow-2xs">
          <div className="flex h-2 w-full rounded-full bg-bg-subtle overflow-hidden gap-0.5">
            {Object.entries(FOLDER_META).map(([key, meta]) => {
              const stat = breakdown.byFolder.get(key);
              if (!stat || stat.bytes === 0) return null;
              const widthPct = Math.max(2, (stat.bytes / breakdown.totalBytes) * 100);
              return (
                <div
                  key={key}
                  className={`h-full ${meta.colorClass}`}
                  style={{ width: `${widthPct}%` }}
                  title={`${meta.label}: ${formatBytes(stat.bytes)} (${stat.count} berkas)`}
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-secondary">
            {Object.entries(FOLDER_META).map(([key, meta]) => {
              const stat = breakdown.byFolder.get(key);
              if (!stat) return null;
              return (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${meta.colorClass}`} />
                  <span>
                    {meta.label}: <strong>{formatBytes(stat.bytes)}</strong> ({stat.count})
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Search + Folder Filter Chips + Orphan Toggle */}
      {!error && (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama file atau path di R2..."
                className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 rounded-xl border border-border-line bg-bg-surface px-3.5 py-2 text-xs font-semibold text-fg-secondary cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={onlyOrphans}
                onChange={(e) => setOnlyOrphans(e.target.checked)}
                className="rounded accent-accent"
              />
              <span>Hanya Tak Terpakai ({breakdown.orphanCount})</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFolderFilter('all')}
              className={`shrink-0 rounded-xl border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                folderFilter === 'all'
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
              }`}
            >
              Semua ({items.length})
            </button>
            {Object.entries(FOLDER_META).map(([key, meta]) => {
              const count = breakdown.byFolder.get(key)?.count || 0;
              if (count === 0) return null;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFolderFilter(key)}
                  className={`shrink-0 rounded-xl border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    folderFilter === key
                      ? 'border-accent bg-accent-soft text-accent font-semibold'
                      : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
                  }`}
                >
                  {meta.label} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isLoading ? (
        <SkeletonCard rows={4} />
      ) : error ? (
        <EmptyState
          icon={HardDrive}
          title="Worker R2 Belum Terhubung"
          description={
            error instanceof Error
              ? error.message
              : 'Deploy worker di folder worker/ terlebih dahulu untuk memindai objek R2.'
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={HardDrive}
          title="Tidak Ada Berkas"
          description={
            onlyOrphans
              ? 'Semua berkas di R2 sedang terhubung ke materi, tugas, pengumuman, atau foto profil.'
              : 'Tidak ada berkas yang cocok dengan filter saat ini.'
          }
        />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border-line bg-bg-subtle/60 text-fg-secondary">
                  <th className="px-4 py-3 font-semibold">Berkas & Path</th>
                  <th className="px-3 py-3 font-semibold">Ukuran</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Diunggah</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-line">
                {visible.map((obj) => (
                  <tr key={obj.key} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5 max-w-md">
                        {obj.isImage ? (
                          <img
                            src={obj.publicUrl}
                            alt=""
                            loading="lazy"
                            className="h-8 w-8 rounded-lg object-cover border border-border-line bg-bg-canvas shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-lg border border-border-line bg-bg-subtle/70 flex items-center justify-center shrink-0">
                            <FileText className="h-3.5 w-3.5 text-fg-muted" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div
                            className="font-mono text-[11px] text-fg-primary truncate"
                            title={obj.key}
                          >
                            {obj.key}
                          </div>
                          <span className="text-[10px] text-fg-muted">
                            {FOLDER_META[obj.folder]?.label || obj.folder}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-fg-secondary whitespace-nowrap">
                      {formatBytes(obj.size)}
                    </td>
                    <td className="px-3 py-2.5">
                      {obj.inUse ? (
                        <span className="rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                          Dipakai
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-semibold">
                          Tak Terpakai
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-fg-muted whitespace-nowrap">
                      {formatWibDateTime(obj.lastModified)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <a
                          href={obj.publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg p-1.5 text-fg-muted hover:text-accent"
                          title="Buka Berkas"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          disabled={deletingKey === obj.key}
                          onClick={() => requestDeleteOne(obj.key)}
                          className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title="Hapus dari R2"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        onConfirm={async () => {
          await confirmState?.onConfirm();
        }}
        title={confirmState?.title || 'Konfirmasi'}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel || 'Hapus'}
        tone="danger"
      />
    </div>
  );
}
