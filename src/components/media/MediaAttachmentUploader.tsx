import { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Loader2, Trash2, UploadCloud } from 'lucide-react';
import { deleteFileFromR2, uploadFileToR2 } from '@/lib/worker-api';
import { formatBytes } from '@/lib/time-wib';
import { useToast } from '@/components/ui/ToastContext';
import type { MediaAttachment } from '@/types/database';

interface MediaAttachmentUploaderProps {
  subfolder: 'announcements' | 'materials' | 'assignments';
  classId: number;
  value: MediaAttachment[];
  onChange: (next: MediaAttachment[]) => void;
}

export function MediaAttachmentUploader({
  subfolder,
  classId,
  value,
  onChange,
}: MediaAttachmentUploaderProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  async function processFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const uploadedBatch: MediaAttachment[] = [];
      for (const file of Array.from(fileList)) {
        if (file.size > 25 * 1024 * 1024) {
          toast(`Berkas ${file.name} melebihi batas 25 MB.`, 'error');
          continue;
        }
        const item = await uploadFileToR2({
          subfolder,
          scopeId: classId,
          file,
        });
        uploadedBatch.push(item);
      }
      if (uploadedBatch.length > 0) {
        onChange([...value, ...uploadedBatch]);
        toast(`${uploadedBatch.length} berkas berhasil diunggah ke R2.`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal mengunggah lampiran.', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove(idx: number) {
    const target = value[idx];
    const next = value.filter((_, i) => i !== idx);
    onChange(next);
    if (target?.path?.startsWith('v4/')) {
      try {
        await deleteFileFromR2(target.path);
      } catch {
        // objek tetap dilepas dari form meskipun delete storage gagal
      }
    }
  }

  return (
    <div className="space-y-2.5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void processFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
          dragActive
            ? 'border-accent bg-accent-soft/50'
            : 'border-border-strong bg-bg-canvas/70 hover:bg-bg-subtle'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            void processFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {uploading ? (
          <Loader2 className="h-5 w-5 text-accent animate-spin mb-1.5" />
        ) : (
          <UploadCloud className="h-5 w-5 text-fg-muted mb-1.5" />
        )}
        <div className="text-xs font-medium text-fg-primary">
          {uploading ? 'Mengunggah ke Cloudflare R2...' : 'Tarik berkas ke sini atau klik untuk memilih'}
        </div>
        <div className="text-[11px] text-fg-muted mt-0.5">
          Mendukung Foto, PDF, Dokumen, Audio/Video (Maks. 25 MB/berkas)
        </div>
      </div>

      {value.length > 0 && (
        <div className="space-y-1.5">
          {value.map((att, idx) => (
            <div
              key={att.id || att.url}
              className="flex items-center justify-between gap-2.5 rounded-xl border border-border-line bg-bg-subtle/50 px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {att.kind === 'image' ? (
                  <ImageIcon className="h-4 w-4 text-accent shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 text-accent shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-fg-primary truncate">{att.name}</div>
                  {att.size > 0 && (
                    <div className="text-[10px] text-fg-muted">{formatBytes(att.size)}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRemove(idx)}
                className="rounded-lg p-1.5 text-fg-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                title="Hapus Lampiran"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
