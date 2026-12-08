import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { deleteFileFromR2, listR2Objects } from '@/lib/worker-api';
import { formatBytes, formatWibDateTime } from '@/lib/time-wib';
import { useToast } from '@/components/ui/ToastContext';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import type { MediaAttachment } from '@/types/database';

export function StorageManager() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [onlyOrphans, setOnlyOrphans] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['admin-r2-storage'],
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
        inUse: referencedPaths.has(obj.key) || referencedUrls.has(obj.publicUrl),
      }));
    },
    retry: false,
  });

  const items = data || [];
  const visible = useMemo(
    () => (onlyOrphans ? items.filter((i) => !i.inUse) : items),
    [items, onlyOrphans],
  );

  const totalBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.size, 0),
    [items],
  );
  const orphanCount = useMemo(
    () => items.filter((i) => !i.inUse).length,
    [items],
  );

  async function handleDelete(key: string) {
    if (!window.confirm(`Hapus permanen objek "${key}" dari Cloudflare R2?`)) return;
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
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-fg-primary">
            Manajemen Penyimpanan Cloudflare R2 (`v4/`)
          </h2>
          <p className="text-xs text-fg-muted">
            {items.length} berkas ({formatBytes(totalBytes)}) • {orphanCount} berkas tidak terpakai
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary cursor-pointer mr-2">
            <input
              type="checkbox"
              checked={onlyOrphans}
              onChange={(e) => setOnlyOrphans(e.target.checked)}
              className="rounded accent-accent"
            />
            <span>Hanya Tak Terpakai ({orphanCount})</span>
          </label>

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
              : 'Belum ada berkas yang diunggah ke namespace v4/.'
          }
        />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border-line bg-bg-subtle/60 text-fg-secondary">
                  <th className="px-4 py-3 font-semibold">Path Berkas</th>
                  <th className="px-3 py-3 font-semibold">Ukuran</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Diunggah</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-line">
                {visible.map((obj) => (
                  <tr key={obj.key} className="hover:bg-bg-subtle/30">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-fg-primary max-w-md truncate">
                      {obj.key}
                    </td>
                    <td className="px-3 py-2.5 text-fg-secondary">{formatBytes(obj.size)}</td>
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
                    <td className="px-3 py-2.5 text-fg-muted">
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
                          onClick={() => void handleDelete(obj.key)}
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
    </div>
  );
}
