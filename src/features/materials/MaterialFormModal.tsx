import React, { useEffect, useState } from 'react';
import { BookOpen, Link2, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Primitives';
import {
  normalizeEditorContentToHtml,
  RichContentEditor,
} from '@/components/editor/RichContentEditor';
import {
  MediaAttachmentUploader,
  useDeferredMediaAttachments,
} from '@/components/media/MediaAttachmentUploader';
import type { ExternalLink, Material, Subject } from '@/types/database';

interface MaterialFormModalProps {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  defaultSubjectId?: number | null;
  editingMaterial?: Material | null;
  onSaved: () => void;
}

export function MaterialFormModal({
  open,
  onClose,
  subjects,
  defaultSubjectId,
  editingMaterial,
  onSaved,
}: MaterialFormModalProps) {
  const { activeClass, profile } = useAuth();
  const { toast } = useToast();

  const [subjectId, setSubjectId] = useState<number>(0);
  const [chapter, setChapter] = useState('');
  const [title, setTitle] = useState('');
  const [contentRaw, setContentRaw] = useState('');
  const [links, setLinks] = useState<ExternalLink[]>([]);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const media = useDeferredMediaAttachments();
  const resetMedia = media.reset;

  useEffect(() => {
    if (!open) {
      resetMedia([]);
      return;
    }
    if (editingMaterial) {
      setSubjectId(editingMaterial.subject_id);
      setChapter(editingMaterial.chapter || '');
      setTitle(editingMaterial.title);
      setContentRaw(editingMaterial.content_html || '');
      resetMedia(editingMaterial.attachments || []);
      setLinks(editingMaterial.external_links || []);
      setIsPinned(editingMaterial.is_pinned);
    } else {
      setSubjectId(defaultSubjectId || 0);
      setChapter('');
      setTitle('');
      setContentRaw('');
      resetMedia([]);
      setLinks([]);
      setIsPinned(false);
    }
    setLinkLabel('');
    setLinkUrl('');
  }, [open, editingMaterial, defaultSubjectId, resetMedia]);

  useEffect(() => {
    if (open && !editingMaterial && subjectId === 0 && subjects.length > 0) {
      setSubjectId(defaultSubjectId || subjects[0].id);
    }
  }, [open, editingMaterial, subjectId, defaultSubjectId, subjects]);

  function handleSafeClose() {
    if (saving) return;
    onClose();
  }

  function handleAddLink() {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl) return;
    setLinks((prev) => [
      ...prev,
      { label: linkLabel.trim() || cleanUrl, url: cleanUrl },
    ]);
    setLinkLabel('');
    setLinkUrl('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClass || !subjectId || !title.trim() || saving) {
      if (!saving) toast('Pilih mata pelajaran dan isi judul materi.', 'error');
      return;
    }

    setSaving(true);
    let newlyUploadedPaths: string[] = [];
    try {
      const { finalAttachments, uploadedPaths } = await media.uploadPending(
        'materials',
        activeClass.id,
      );
      newlyUploadedPaths = uploadedPaths;

      const html = normalizeEditorContentToHtml(contentRaw);
      const payload = {
        class_id: activeClass.id,
        subject_id: subjectId,
        author_id: profile?.id ?? null,
        chapter: chapter.trim(),
        title: title.trim(),
        summary: stripHtmlToExcerpt(html, 150),
        content_html: html,
        attachments: finalAttachments,
        external_links: links,
        is_pinned: isPinned,
      };

      if (editingMaterial) {
        const { error } = await supabase
          .from('materials')
          .update(payload)
          .eq('id', editingMaterial.id);
        if (error) throw error;
        toast('Materi berhasil diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('materials').insert(payload);
        if (error) throw error;
        toast('Materi baru berhasil ditambahkan.', 'success');
      }

      await media.finalizeAfterDbSave();
      onSaved();
      onClose();
    } catch (err) {
      await media.rollbackUploaded(newlyUploadedPaths);
      toast(err instanceof Error ? err.message : 'Gagal menyimpan materi.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={handleSafeClose}
      title={editingMaterial ? 'Edit Materi Pelajaran' : 'Tambah Materi Pelajaran'}
      subtitle={activeClass?.name}
      icon={BookOpen}
      badge={editingMaterial ? 'Edit' : 'Baru'}
      showShortcutHint
      size="wide"
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={saving} onClick={handleSafeClose}>
            Batal
          </Button>
          <Button
            size="sm"
            disabled={saving || !title.trim() || !subjectId}
            onClick={(e) => void handleSubmit(e)}
          >
            {media.uploadProgress
              ? `Mengunggah ${media.uploadProgress.current}/${media.uploadProgress.total}...`
              : saving
                ? 'Menyimpan...'
                : editingMaterial
                  ? 'Simpan Perubahan'
                  : 'Terbitkan Materi'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Mata Pelajaran
            </label>
            <select
              required
              value={subjectId}
              onChange={(e) => setSubjectId(Number(e.target.value))}
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            >
              <option value={0} disabled>
                -- Pilih Mata Pelajaran --
              </option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Bab / Topik (Opsional)
            </label>
            <input
              type="text"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="Contoh: Bab 3 — Flexbox & CSS Grid"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-fg-secondary mb-1">
            Judul Materi
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Ringkasan Layout Responsif & Contoh Kode"
            className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-fg-secondary mb-1">
            Isi Materi (Mendukung Blok Kode RPL & Rumus Matematika KaTeX)
          </label>
          <RichContentEditor value={contentRaw} onChange={setContentRaw} minRows={8} />
        </div>

        {/* External Reference Links */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-fg-secondary">
            Tautan Referensi Eksternal (YouTube, Google Drive, Modul, dll.)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Judul tautan (mis. Video Penjelasan)"
              className="sm:w-56 rounded-xl border border-border-line bg-bg-canvas px-3 py-1.5 text-xs text-fg-primary focus:border-accent focus:outline-none"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
              className="flex-1 rounded-xl border border-border-line bg-bg-canvas px-3 py-1.5 text-xs text-fg-primary focus:border-accent focus:outline-none"
            />
            <Button type="button" variant="secondary" size="xs" onClick={handleAddLink}>
              <Plus className="h-3.5 w-3.5" />
              Tambah Link
            </Button>
          </div>

          {links.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {links.map((lnk, idx) => (
                <span
                  key={`${lnk.url}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-line bg-bg-subtle px-2.5 py-1 text-xs text-fg-primary"
                >
                  <Link2 className="h-3 w-3 text-accent" />
                  <span className="truncate max-w-44">{lnk.label}</span>
                  <button
                    type="button"
                    onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-fg-muted hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {activeClass && (
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Lampiran Berkas / Foto / PDF (Cloudflare R2)
            </label>
            <MediaAttachmentUploader
              attachments={media.attachments}
              pendingFiles={media.pendingFiles}
              onRemoveAttachment={media.removeAttachment}
              onAddPendingFiles={media.addPendingFiles}
              onRemovePendingFile={media.removePendingFile}
              uploadStatuses={media.uploadStatuses}
              uploadProgress={media.uploadProgress}
              disabled={saving}
            />
          </div>
        )}

        <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
            className="rounded border-border-strong accent-accent"
          />
          <span>Sematkan (Pin) materi penting di atas</span>
        </label>
      </form>
    </Sheet>
  );
}
