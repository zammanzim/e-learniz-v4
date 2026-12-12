import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { deleteFileFromR2, detectMediaKind, uploadFileToR2 } from '@/lib/worker-api';
import { formatBytes } from '@/lib/time-wib';
import { useToast } from '@/components/ui/ToastContext';
import type { MediaAttachment } from '@/types/database';

export type MediaUploadSubfolder = 'announcements' | 'materials' | 'assignments';

export interface PendingMediaFile {
  id: string;
  file: File;
  kind: MediaAttachment['kind'];
  previewUrl?: string;
}

export type DraftUploadStatus = 'uploading' | 'done' | 'error';

export interface UploadProgressState {
  current: number;
  total: number;
  fileName: string;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function revokePreviewUrlsLater(items: PendingMediaFile[], delayMs = 350) {
  const urls = items.map((i) => i.previewUrl).filter((u): u is string => Boolean(u));
  if (urls.length === 0) return;
  if (delayMs <= 0) {
    urls.forEach((u) => URL.revokeObjectURL(u));
    return;
  }
  window.setTimeout(() => {
    urls.forEach((u) => URL.revokeObjectURL(u));
  }, delayMs);
}

/**
 * State & lifecycle lampiran media berbasis draft:
 * - File baru disimpan lokal di `pendingFiles` (belum diunggah ke R2 sampai klik Simpan)
 * - Lampiran lama yang dihapus ditampung di `removedPaths` (baru dihapus dari R2 setelah DB tersimpan)
 * - Jika upload sebagian gagal atau simpan DB gagal, objek yang telanjur terunggah di-rollback otomatis
 */
export function useDeferredMediaAttachments() {
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingMediaFile[]>([]);
  const [removedPaths, setRemovedPaths] = useState<string[]>([]);
  const [uploadStatuses, setUploadStatuses] = useState<Record<string, DraftUploadStatus>>({});
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);

  const attachmentsRef = useRef<MediaAttachment[]>(attachments);
  attachmentsRef.current = attachments;

  const pendingRef = useRef<PendingMediaFile[]>(pendingFiles);
  pendingRef.current = pendingFiles;

  const removedRef = useRef<string[]>(removedPaths);
  removedRef.current = removedPaths;

  useEffect(() => {
    return () => {
      revokePreviewUrlsLater(pendingRef.current, 0);
    };
  }, []);

  const reset = useCallback((initialAttachments: MediaAttachment[] = []) => {
    revokePreviewUrlsLater(pendingRef.current, 350);
    setAttachments(initialAttachments);
    setPendingFiles([]);
    setRemovedPaths([]);
    setUploadStatuses({});
    setUploadProgress(null);
  }, []);

  const addPendingFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;
    const created: PendingMediaFile[] = files.map((file) => {
      const kind = detectMediaKind(file.type || '', file.name);
      const rand = Math.random().toString(36).slice(2, 8);
      return {
        id: `draft_${Date.now()}_${rand}`,
        file,
        kind,
        previewUrl: kind === 'image' ? URL.createObjectURL(file) : undefined,
      };
    });
    setPendingFiles((prev) => [...prev, ...created]);
  }, []);

  const removePendingFile = useCallback((id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
    setUploadStatuses((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const removeAttachment = useCallback((index: number) => {
    const target = attachmentsRef.current[index];
    setAttachments((prev) => prev.filter((_, i) => i !== index));
    if (target?.path?.startsWith('v4/')) {
      setRemovedPaths((prev) => (prev.includes(target.path) ? prev : [...prev, target.path]));
    }
  }, []);

  const rollbackUploaded = useCallback(async (paths: string[]) => {
    const targets = paths.filter((p) => p.startsWith('v4/'));
    if (targets.length === 0) return;
    await Promise.allSettled(targets.map((p) => deleteFileFromR2(p)));
  }, []);

  const uploadPending = useCallback(
    async (
      subfolder: MediaUploadSubfolder,
      classId: number,
    ): Promise<{ finalAttachments: MediaAttachment[]; uploadedPaths: string[] }> => {
      const baseAttachments = attachmentsRef.current;
      const queue = pendingRef.current;
      if (queue.length === 0) {
        return { finalAttachments: baseAttachments, uploadedPaths: [] };
      }

      const newlyUploaded: MediaAttachment[] = [];
      const uploadedPaths: string[] = [];
      setUploadStatuses({});

      try {
        for (let i = 0; i < queue.length; i++) {
          const item = queue[i];
          setUploadProgress({
            current: i + 1,
            total: queue.length,
            fileName: item.file.name,
          });
          setUploadStatuses((prev) => ({ ...prev, [item.id]: 'uploading' }));

          const uploaded = await uploadFileToR2({
            subfolder,
            scopeId: classId,
            file: item.file,
          });
          newlyUploaded.push(uploaded);
          if (uploaded.path?.startsWith('v4/')) {
            uploadedPaths.push(uploaded.path);
          }
          setUploadStatuses((prev) => ({ ...prev, [item.id]: 'done' }));
        }

        setUploadProgress(null);
        return {
          finalAttachments: [...baseAttachments, ...newlyUploaded],
          uploadedPaths,
        };
      } catch (err) {
        const failedIdx = newlyUploaded.length;
        const failedItem = queue[failedIdx];
        setUploadStatuses(failedItem ? { [failedItem.id]: 'error' } : {});
        setUploadProgress(null);
        await rollbackUploaded(uploadedPaths);
        throw err;
      }
    },
    [rollbackUploaded],
  );

  const finalizeAfterDbSave = useCallback(async () => {
    const toDelete = removedRef.current.filter((p) => p.startsWith('v4/'));
    if (toDelete.length > 0) {
      await Promise.allSettled(toDelete.map((p) => deleteFileFromR2(p)));
    }
    revokePreviewUrlsLater(pendingRef.current, 350);
    setPendingFiles([]);
    setRemovedPaths([]);
    setUploadStatuses({});
    setUploadProgress(null);
  }, []);

  return {
    attachments,
    pendingFiles,
    removedPaths,
    uploadStatuses,
    uploadProgress,
    reset,
    addPendingFiles,
    removePendingFile,
    removeAttachment,
    uploadPending,
    finalizeAfterDbSave,
    rollbackUploaded,
  };
}

interface MediaAttachmentUploaderProps {
  attachments: MediaAttachment[];
  pendingFiles: PendingMediaFile[];
  onRemoveAttachment: (index: number) => void;
  onAddPendingFiles: (files: File[]) => void;
  onRemovePendingFile: (id: string) => void;
  uploadStatuses?: Record<string, DraftUploadStatus>;
  uploadProgress?: UploadProgressState | null;
  disabled?: boolean;
}

function MediaKindIcon({ kind }: { kind: MediaAttachment['kind'] }) {
  if (kind === 'image') return <ImageIcon className="h-4 w-4 text-accent shrink-0" />;
  if (kind === 'video') return <Film className="h-4 w-4 text-accent shrink-0" />;
  if (kind === 'audio') return <Music className="h-4 w-4 text-accent shrink-0" />;
  return <FileText className="h-4 w-4 text-accent shrink-0" />;
}

export function MediaAttachmentUploader({
  attachments,
  pendingFiles,
  onRemoveAttachment,
  onAddPendingFiles,
  onRemovePendingFile,
  uploadStatuses = {},
  uploadProgress = null,
  disabled = false,
}: MediaAttachmentUploaderProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  function queueSelectedFiles(fileList: FileList | null) {
    if (disabled || !fileList || fileList.length === 0) return;
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      if (file.size > MAX_FILE_BYTES) {
        toast(`Berkas ${file.name} melebihi batas 25 MB.`, 'error');
        continue;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      onAddPendingFiles(valid);
    }
  }

  const totalCount = attachments.length + pendingFiles.length;

  return (
    <div className="space-y-2.5">
      <div
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragActive(false);
          queueSelectedFiles(e.dataTransfer.files);
        }}
        onClick={() => {
          if (!disabled) fileInputRef.current?.click();
        }}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
          disabled
            ? 'border-border-line bg-bg-subtle/40 opacity-75 cursor-not-allowed'
            : dragActive
              ? 'border-accent bg-accent-soft/50 cursor-pointer'
              : 'border-border-strong bg-bg-canvas/70 hover:bg-bg-subtle cursor-pointer'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          disabled={disabled}
          className="hidden"
          onChange={(e) => {
            queueSelectedFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {uploadProgress ? (
          <Loader2 className="h-5 w-5 text-accent animate-spin mb-1.5" />
        ) : (
          <UploadCloud className="h-5 w-5 text-fg-muted mb-1.5" />
        )}
        <div className="text-xs font-medium text-fg-primary">
          {uploadProgress
            ? `Mengunggah ${uploadProgress.current}/${uploadProgress.total}: ${uploadProgress.fileName}`
            : 'Tarik berkas ke sini atau klik untuk memilih'}
        </div>
        <div className="text-[11px] text-fg-muted mt-0.5">
          {uploadProgress
            ? 'Mohon tunggu, berkas sedang dikirim ke Cloudflare R2...'
            : 'Disimpan sebagai draft dulu — baru diunggah saat klik Simpan (Maks. 25 MB/berkas)'}
        </div>
      </div>

      {totalCount > 0 && (
        <div className="space-y-1.5">
          {/* Lampiran yang sudah terunggah di R2 */}
          {attachments.map((att, idx) => (
            <div
              key={att.id || att.url}
              className="flex items-center justify-between gap-2.5 rounded-xl border border-border-line bg-bg-subtle/50 px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {att.kind === 'image' && att.url ? (
                  <img
                    src={att.url}
                    alt={att.name}
                    className="h-8 w-8 rounded-lg object-cover border border-border-line shrink-0 bg-bg-canvas"
                  />
                ) : (
                  <div className="h-8 w-8 rounded-lg bg-bg-canvas border border-border-line flex items-center justify-center shrink-0">
                    <MediaKindIcon kind={att.kind} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-fg-primary truncate">{att.name}</div>
                  <div className="flex items-center gap-1.5 text-[10px] text-fg-muted mt-0.5">
                    {att.size > 0 && <span>{formatBytes(att.size)}</span>}
                    {att.size > 0 && <span>•</span>}
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      Terunggah
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemoveAttachment(idx)}
                className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                title="Hapus Lampiran"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {/* Berkas draft lokal yang menunggu tombol Simpan */}
          {pendingFiles.map((item) => {
            const status = uploadStatuses[item.id];
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                  status === 'error'
                    ? 'border-rose-500/40 bg-rose-500/8'
                    : status === 'done'
                      ? 'border-emerald-500/35 bg-emerald-500/8'
                      : status === 'uploading'
                        ? 'border-accent/40 bg-accent-soft/40'
                        : 'border-dashed border-amber-500/45 bg-amber-500/6'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-8 w-8 rounded-lg object-cover border border-border-line shrink-0 bg-bg-canvas"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded-lg bg-bg-canvas border border-border-line flex items-center justify-center shrink-0">
                      <MediaKindIcon kind={item.kind} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-fg-primary truncate">
                      {item.file.name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-fg-muted mt-0.5">
                      <span>{formatBytes(item.file.size)}</span>
                      <span>•</span>
                      {status === 'uploading' ? (
                        <span className="inline-flex items-center gap-1 text-accent font-semibold">
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          Mengunggah...
                        </span>
                      ) : status === 'done' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          Terunggah
                        </span>
                      ) : status === 'error' ? (
                        <span className="inline-flex items-center gap-1 text-rose-500 font-semibold">
                          <AlertCircle className="h-2.5 w-2.5" />
                          Gagal unggah
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                          <Clock className="h-2.5 w-2.5" />
                          Draft · menunggu simpan
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemovePendingFile(item.id)}
                  className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                  title="Batal Lampirkan"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
