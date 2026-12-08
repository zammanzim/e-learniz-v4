import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  fromWibDatetimeLocalInput,
  toWibDatetimeLocalInput,
} from '@/lib/time-wib';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Primitives';
import {
  normalizeEditorContentToHtml,
  RichContentEditor,
} from '@/components/editor/RichContentEditor';
import { MediaAttachmentUploader } from '@/components/media/MediaAttachmentUploader';
import type {
  Assignment,
  AssignmentType,
  Material,
  MediaAttachment,
  Subject,
} from '@/types/database';

interface AssignmentFormModalProps {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  materials?: Material[];
  defaultSubjectId?: number | null;
  editingAssignment?: Assignment | null;
  onSaved: () => void;
}

export function AssignmentFormModal({
  open,
  onClose,
  subjects,
  materials = [],
  defaultSubjectId,
  editingAssignment,
  onSaved,
}: AssignmentFormModalProps) {
  const { activeClass, profile } = useAuth();
  const { toast } = useToast();

  const [subjectId, setSubjectId] = useState<number>(0);
  const [materialId, setMaterialId] = useState<number | ''>('');
  const [taskType, setTaskType] = useState<AssignmentType>('individual');
  const [title, setTitle] = useState('');
  const [contentRaw, setContentRaw] = useState('');
  const [submissionNote, setSubmissionNote] = useState('');
  const [dueLocal, setDueLocal] = useState('');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingAssignment) {
      setSubjectId(editingAssignment.subject_id);
      setMaterialId(editingAssignment.material_id ?? '');
      setTaskType(editingAssignment.task_type);
      setTitle(editingAssignment.title);
      setContentRaw(editingAssignment.content_html || '');
      setSubmissionNote(editingAssignment.submission_note || '');
      setDueLocal(toWibDatetimeLocalInput(editingAssignment.due_at));
      setAttachments(editingAssignment.attachments || []);
      setIsPinned(editingAssignment.is_pinned);
    } else {
      setSubjectId(defaultSubjectId || subjects[0]?.id || 0);
      setMaterialId('');
      setTaskType('individual');
      setTitle('');
      setContentRaw('');
      setSubmissionNote('');
      setDueLocal('');
      setAttachments([]);
      setIsPinned(false);
    }
  }, [open, editingAssignment, defaultSubjectId, subjects]);

  const subjectMaterials = materials.filter((m) => m.subject_id === subjectId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClass || !subjectId || !title.trim()) {
      toast('Pilih mata pelajaran dan isi judul tugas.', 'error');
      return;
    }

    setSaving(true);
    try {
      const html = normalizeEditorContentToHtml(contentRaw);
      const payload = {
        class_id: activeClass.id,
        subject_id: subjectId,
        material_id: materialId === '' ? null : Number(materialId),
        author_id: profile?.id ?? null,
        task_type: taskType,
        title: title.trim(),
        content_html: html,
        submission_note: submissionNote.trim(),
        attachments,
        due_at: fromWibDatetimeLocalInput(dueLocal),
        is_pinned: isPinned,
      };

      if (editingAssignment) {
        const { error } = await supabase
          .from('assignments')
          .update(payload)
          .eq('id', editingAssignment.id);
        if (error) throw error;
        toast('Tugas berhasil diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('assignments').insert(payload);
        if (error) throw error;
        toast('Tugas baru berhasil ditambahkan.', 'success');
      }

      onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan tugas.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingAssignment ? 'Edit Tugas Kelas' : 'Tambah Tugas Baru'}
      subtitle={activeClass?.name}
      size="xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Batal
          </Button>
          <Button
            size="sm"
            disabled={saving || !title.trim() || !subjectId}
            onClick={(e) => void handleSubmit(e)}
          >
            {saving ? 'Menyimpan...' : editingAssignment ? 'Simpan Perubahan' : 'Terbitkan Tugas'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Mata Pelajaran
            </label>
            <select
              required
              value={subjectId}
              onChange={(e) => {
                setSubjectId(Number(e.target.value));
                setMaterialId('');
              }}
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
              Jenis Tugas
            </label>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as AssignmentType)}
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            >
              <option value="individual">Mandiri / Individu</option>
              <option value="group">Kelompok</option>
              <option value="practice">Praktikum</option>
              <option value="project">Proyek</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-fg-secondary mb-1">
            Judul Tugas
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Latihan Membuat Tabel CRUD Siswa"
            className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Batas Waktu / Deadline (WIB)
            </label>
            <input
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Catatan Pengumpulan (Opsional)
            </label>
            <input
              type="text"
              value={submissionNote}
              onChange={(e) => setSubmissionNote(e.target.value)}
              placeholder="Contoh: Kumpulkan di buku latihan / meja guru"
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {subjectMaterials.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Tautkan ke Materi Terkait (Opsional)
            </label>
            <select
              value={materialId}
              onChange={(e) =>
                setMaterialId(e.target.value === '' ? '' : Number(e.target.value))
              }
              className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
            >
              <option value="">-- Tanpa materi referensi --</option>
              {subjectMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.chapter ? `[${m.chapter}] ` : ''}
                  {m.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-fg-secondary mb-1">
            Instruksi Pengerjaan / Soal
          </label>
          <RichContentEditor value={contentRaw} onChange={setContentRaw} minRows={6} />
        </div>

        {activeClass && (
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Lampiran Soal / Contoh (Cloudflare R2)
            </label>
            <MediaAttachmentUploader
              subfolder="assignments"
              classId={activeClass.id}
              value={attachments}
              onChange={setAttachments}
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
          <span>Sematkan (Pin) tugas di urutan teratas</span>
        </label>
      </form>
    </Modal>
  );
}
