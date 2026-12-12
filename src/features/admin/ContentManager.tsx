import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckSquare,
  Clock,
  CopyPlus,
  ExternalLink,
  Megaphone,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatWibDateTime, getDeadlineStatus } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { useAuth } from '@/features/auth/AuthContext';
import { useToast } from '@/components/ui/ToastContext';
import { Button, EmptyState, SkeletonCard } from '@/components/ui/Primitives';
import { SegmentedGlider } from '@/components/ui/SegmentedGlider';
import { Dropdown } from '@/components/ui/Dropdown';
import { Sheet } from '@/components/ui/Sheet';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  normalizeEditorContentToHtml,
  RichContentEditor,
} from '@/components/editor/RichContentEditor';
import {
  MediaAttachmentUploader,
  useDeferredMediaAttachments,
} from '@/components/media/MediaAttachmentUploader';
import { AssignmentFormModal } from '@/features/assignments/AssignmentFormModal';
import { MaterialFormModal } from '@/features/materials/MaterialFormModal';
import type {
  Announcement,
  AnnouncementCategory,
  Assignment,
  Material,
  Subject,
} from '@/types/database';

type ContentTab = 'assignments' | 'materials' | 'announcements';

const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  info: 'Informasi',
  important: 'Penting',
  event: 'Kegiatan',
  schedule: 'Perubahan Jadwal',
};

const TASK_TYPE_LABELS = {
  individual: 'Mandiri',
  group: 'Kelompok',
  practice: 'Praktikum',
  project: 'Proyek',
} as const;

export function ContentManager() {
  const { activeClass, classes, profile, isSuperAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const classId = activeClass?.id ?? null;

  const [tab, setTab] = useState<ContentTab>('assignments');
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [busyBulk, setBusyBulk] = useState(false);

  // Modals for Tugas & Materi
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);

  // Modal for Pengumuman
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('info');
  const [annContentRaw, setAnnContentRaw] = useState('');
  const [annPinned, setAnnPinned] = useState(false);
  const [annGlobal, setAnnGlobal] = useState(false);
  const [savingAnn, setSavingAnn] = useState(false);
  const annMedia = useDeferredMediaAttachments();

  // Modal Clone ke Kelas Lain (khusus super_admin)
  const [cloneItem, setCloneItem] = useState<
    | { kind: 'assignment'; data: Assignment }
    | { kind: 'material'; data: Material }
    | { kind: 'announcement'; data: Announcement }
    | null
  >(null);
  const [cloneTargetClassId, setCloneTargetClassId] = useState<string>('');
  const [cloneTargetSubjectId, setCloneTargetSubjectId] = useState<string>('');
  const [cloning, setCloning] = useState(false);

  // Confirm Dialog state
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const tabsRef = useRef<HTMLDivElement>(null);

  // Reset seleksi saat ganti tab atau ganti kelas
  useEffect(() => {
    setSelectedIds(new Set());
  }, [tab, classId]);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-content-hub', classId],
    enabled: Boolean(classId),
    queryFn: async () => {
      const [subjectsRes, assignmentsRes, materialsRes, announcementsRes] = await Promise.all([
        supabase
          .from('subjects')
          .select('*')
          .eq('class_id', classId!)
          .order('display_order', { ascending: true }),
        supabase
          .from('assignments')
          .select('*')
          .eq('class_id', classId!)
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('materials')
          .select('*')
          .eq('class_id', classId!)
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('announcements')
          .select('*')
          .or(`class_id.eq.${classId},class_id.is.null`)
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false }),
      ]);

      return {
        subjects: (subjectsRes.data || []) as Subject[],
        assignments: (assignmentsRes.data || []) as Assignment[],
        materials: (materialsRes.data || []) as Material[],
        announcements: (announcementsRes.data || []) as Announcement[],
      };
    },
  });

  // Fetch subjects kelas target saat modal Clone terbuka
  const { data: cloneTargetSubjects = [] } = useQuery({
    queryKey: ['clone-target-subjects', cloneTargetClassId],
    enabled: Boolean(cloneItem && cloneItem.kind !== 'announcement' && cloneTargetClassId),
    queryFn: async () => {
      const { data } = await supabase
        .from('subjects')
        .select('*')
        .eq('class_id', Number(cloneTargetClassId))
        .order('display_order', { ascending: true });
      return (data || []) as Subject[];
    },
  });

  const subjects = data?.subjects || [];
  const assignments = data?.assignments || [];
  const materials = data?.materials || [];
  const announcements = data?.announcements || [];

  const subjectMap = useMemo(() => {
    const m = new Map<number, Subject>();
    subjects.forEach((s) => m.set(s.id, s));
    return m;
  }, [subjects]);

  // Auto pilih mapel yang slug-nya cocok di kelas tujuan saat clone
  useEffect(() => {
    if (!cloneItem || cloneItem.kind === 'announcement') return;
    if (cloneTargetSubjects.length === 0) {
      setCloneTargetSubjectId('');
      return;
    }
    const sourceSubj = subjectMap.get(cloneItem.data.subject_id);
    const matched = sourceSubj
      ? cloneTargetSubjects.find((s) => s.slug === sourceSubj.slug)
      : undefined;
    setCloneTargetSubjectId(String(matched?.id ?? cloneTargetSubjects[0].id));
  }, [cloneItem, cloneTargetSubjects, subjectMap]);

  const invalidateAllContent = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-content-hub', classId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview-v2', classId] }),
      queryClient.invalidateQueries({ queryKey: ['assignments-page', classId] }),
      queryClient.invalidateQueries({ queryKey: ['materials-page', classId] }),
      queryClient.invalidateQueries({ queryKey: ['announcements', classId] }),
      queryClient.invalidateQueries({ queryKey: ['pending-tasks-badge', classId] }),
    ]);
  };

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (onlyPinned && !a.is_pinned) return false;
      if (subjectFilter !== 'all' && a.subject_id !== Number(subjectFilter)) return false;
      if (!q) return true;
      const subj = subjectMap.get(a.subject_id)?.name.toLowerCase() || '';
      return (
        a.title.toLowerCase().includes(q) ||
        a.submission_note.toLowerCase().includes(q) ||
        subj.includes(q)
      );
    });
  }, [assignments, onlyPinned, subjectFilter, search, subjectMap]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (onlyPinned && !m.is_pinned) return false;
      if (subjectFilter !== 'all' && m.subject_id !== Number(subjectFilter)) return false;
      if (!q) return true;
      const subj = subjectMap.get(m.subject_id)?.name.toLowerCase() || '';
      return (
        m.title.toLowerCase().includes(q) ||
        m.chapter.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        subj.includes(q)
      );
    });
  }, [materials, onlyPinned, subjectFilter, search, subjectMap]);

  const filteredAnnouncements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements.filter((a) => {
      if (onlyPinned && !a.is_pinned) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q);
    });
  }, [announcements, onlyPinned, categoryFilter, search]);

  const manageableVisibleIds = useMemo(() => {
    if (tab === 'assignments') return filteredAssignments.map((x) => x.id);
    if (tab === 'materials') return filteredMaterials.map((x) => x.id);
    return filteredAnnouncements
      .filter((x) => isSuperAdmin || x.class_id !== null)
      .map((x) => x.id);
  }, [tab, filteredAssignments, filteredMaterials, filteredAnnouncements, isSuperAdmin]);

  const allSelected =
    manageableVisibleIds.length > 0 &&
    manageableVisibleIds.every((id) => selectedIds.has(id));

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
      setSelectedIds(new Set(manageableVisibleIds));
    }
  }

  async function togglePinSingle(table: ContentTab, id: number, currentPinned: boolean) {
    const { error } = await supabase
      .from(table)
      .update({ is_pinned: !currentPinned })
      .eq('id', id);
    if (error) {
      toast(error.message, 'error');
      return;
    }
    toast(!currentPinned ? 'Konten disematkan di atas.' : 'Sematkan dilepas.', 'success');
    await invalidateAllContent();
  }

  async function handleBulkPin(nextPinned: boolean) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBusyBulk(true);
    try {
      const { error } = await supabase.from(tab).update({ is_pinned: nextPinned }).in('id', ids);
      if (error) throw error;
      toast(
        `${ids.length} item berhasil ${nextPinned ? 'disematkan' : 'dilepas pin-nya'}.`,
        'success',
      );
      setSelectedIds(new Set());
      await invalidateAllContent();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal memperbarui pin massal.', 'error');
    } finally {
      setBusyBulk(false);
    }
  }

  function requestDeleteSingle(table: ContentTab, id: number, title: string) {
    const labelMap: Record<ContentTab, string> = {
      assignments: 'tugas',
      materials: 'materi',
      announcements: 'pengumuman',
    };
    setConfirmState({
      title: `Hapus ${labelMap[table]}?`,
      description: (
        <p>
          Yakin ingin menghapus <strong>&ldquo;{title}&rdquo;</strong>? Data yang dihapus tidak
          dapat dikembalikan.
        </p>
      ),
      confirmLabel: 'Hapus',
      onConfirm: async () => {
        const { error } = await supabase.from(table).delete().eq('id', id);
        if (error) {
          toast(error.message, 'error');
          return;
        }
        toast(`Berhasil menghapus ${labelMap[table]}.`, 'info');
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        await invalidateAllContent();
      },
    });
  }

  function requestBulkDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setConfirmState({
      title: `Hapus ${ids.length} item terpilih?`,
      description: (
        <p>
          Seluruh <strong>{ids.length} konten</strong> yang dicentang akan dihapus permanen dari
          kelas ini.
        </p>
      ),
      confirmLabel: `Hapus ${ids.length} Item`,
      onConfirm: async () => {
        const { error } = await supabase.from(tab).delete().in('id', ids);
        if (error) {
          toast(error.message, 'error');
          return;
        }
        toast(`${ids.length} konten dihapus.`, 'info');
        setSelectedIds(new Set());
        await invalidateAllContent();
      },
    });
  }

  // Pengumuman Sheet Handlers
  function openCreateAnnouncement() {
    setEditingAnnouncement(null);
    setAnnTitle('');
    setAnnCategory('info');
    setAnnContentRaw('');
    setAnnPinned(false);
    setAnnGlobal(false);
    annMedia.reset([]);
    setAnnouncementModalOpen(true);
  }

  function openEditAnnouncement(item: Announcement) {
    setEditingAnnouncement(item);
    setAnnTitle(item.title);
    setAnnCategory(item.category);
    setAnnContentRaw(item.content_html || '');
    setAnnPinned(item.is_pinned);
    setAnnGlobal(item.class_id === null);
    annMedia.reset(item.attachments || []);
    setAnnouncementModalOpen(true);
  }

  async function handleSaveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!classId || !annTitle.trim()) return;
    setSavingAnn(true);
    let uploadedPaths: string[] = [];
    try {
      const uploaded = await annMedia.uploadPending('announcements', classId);
      uploadedPaths = uploaded.uploadedPaths;

      const html = normalizeEditorContentToHtml(annContentRaw);
      const payload = {
        class_id: isSuperAdmin && annGlobal ? null : classId,
        author_id: profile?.id ?? null,
        category: annCategory,
        title: annTitle.trim(),
        summary: stripHtmlToExcerpt(html, 120),
        content_html: html,
        attachments: uploaded.finalAttachments,
        is_pinned: annPinned,
      };

      if (editingAnnouncement) {
        const { error } = await supabase
          .from('announcements')
          .update(payload)
          .eq('id', editingAnnouncement.id);
        if (error) throw error;
        toast('Pengumuman diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('announcements').insert(payload);
        if (error) throw error;
        toast('Pengumuman baru diterbitkan.', 'success');
      }

      await annMedia.finalizeAfterDbSave();
      setAnnouncementModalOpen(false);
      await invalidateAllContent();
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await annMedia.rollbackUploaded(uploadedPaths);
      }
      toast(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.', 'error');
    } finally {
      setSavingAnn(false);
    }
  }

  // Clone ke Kelas Lain
  function openCloneModal(
    item:
      | { kind: 'assignment'; data: Assignment }
      | { kind: 'material'; data: Material }
      | { kind: 'announcement'; data: Announcement },
  ) {
    const otherClasses = classes.filter((c) => c.id !== classId);
    setCloneItem(item);
    setCloneTargetClassId(otherClasses[0] ? String(otherClasses[0].id) : '');
    setCloneTargetSubjectId('');
  }

  async function handleCloneConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!cloneItem || !cloneTargetClassId) return;
    const targetClsId = Number(cloneTargetClassId);

    setCloning(true);
    try {
      if (cloneItem.kind === 'announcement') {
        const src = cloneItem.data;
        const { error } = await supabase.from('announcements').insert({
          class_id: targetClsId,
          author_id: profile?.id ?? null,
          category: src.category,
          title: src.title,
          summary: src.summary,
          content_html: src.content_html,
          attachments: src.attachments || [],
          is_pinned: false,
        });
        if (error) throw error;
      } else if (cloneItem.kind === 'material') {
        if (!cloneTargetSubjectId) throw new Error('Pilih mata pelajaran di kelas tujuan.');
        const src = cloneItem.data;
        const { error } = await supabase.from('materials').insert({
          class_id: targetClsId,
          subject_id: Number(cloneTargetSubjectId),
          author_id: profile?.id ?? null,
          chapter: src.chapter,
          title: src.title,
          summary: src.summary,
          content_html: src.content_html,
          attachments: src.attachments || [],
          external_links: src.external_links || [],
          is_pinned: false,
          display_order: src.display_order,
        });
        if (error) throw error;
      } else {
        if (!cloneTargetSubjectId) throw new Error('Pilih mata pelajaran di kelas tujuan.');
        const src = cloneItem.data;
        const { error } = await supabase.from('assignments').insert({
          class_id: targetClsId,
          subject_id: Number(cloneTargetSubjectId),
          material_id: null,
          author_id: profile?.id ?? null,
          task_type: src.task_type,
          title: src.title,
          content_html: src.content_html,
          submission_note: src.submission_note,
          attachments: src.attachments || [],
          external_links: src.external_links || [],
          due_at: src.due_at,
          is_pinned: false,
        });
        if (error) throw error;
      }

      const targetName = classes.find((c) => c.id === targetClsId)?.name || 'kelas tujuan';
      toast(`Konten berhasil diduplikat ke ${targetName}!`, 'success');
      setCloneItem(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menduplikat konten.', 'error');
    } finally {
      setCloning(false);
    }
  }

  const subjectDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'Semua Mata Pelajaran' },
      ...subjects.map((s) => ({ value: String(s.id), label: s.name })),
    ],
    [subjects],
  );

  const categoryDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'Semua Kategori' },
      { value: 'info', label: 'Informasi' },
      { value: 'important', label: 'Penting' },
      { value: 'event', label: 'Kegiatan' },
      { value: 'schedule', label: 'Perubahan Jadwal' },
    ],
    [],
  );

  const otherClassOptions = useMemo(
    () =>
      classes
        .filter((c) => c.id !== classId)
        .map((c) => ({ value: String(c.id), label: `${c.name} (${c.academic_year})` })),
    [classes, classId],
  );

  const canClone = isSuperAdmin && otherClassOptions.length > 0;

  return (
    <div className="space-y-4">
      {/* Header + Sub-tabs + Primary Create */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          ref={tabsRef}
          className="relative inline-flex items-center rounded-xl border border-border-line bg-bg-surface p-1 gap-1"
        >
          <SegmentedGlider
            containerRef={tabsRef}
            activeKey={tab}
            className="rounded-lg bg-accent shadow-2xs"
          />
          {(
            [
              {
                key: 'assignments',
                label: `Tugas (${assignments.length})`,
                icon: CheckSquare,
              },
              {
                key: 'materials',
                label: `Materi (${materials.length})`,
                icon: BookOpen,
              },
              {
                key: 'announcements',
                label: `Pengumuman (${announcements.length})`,
                icon: Megaphone,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                data-tab-key={item.key}
                onClick={() => setTab(item.key)}
                className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active ? 'text-accent-fg' : 'text-fg-secondary hover:text-fg-primary'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <Button
          size="sm"
          onClick={() => {
            if (tab === 'assignments') {
              setEditingAssignment(null);
              setAssignmentModalOpen(true);
            } else if (tab === 'materials') {
              setEditingMaterial(null);
              setMaterialModalOpen(true);
            } else {
              openCreateAnnouncement();
            }
          }}
        >
          <Plus className="h-4 w-4" />
          {tab === 'assignments'
            ? 'Tambah Tugas'
            : tab === 'materials'
              ? 'Tambah Materi'
              : 'Buat Pengumuman'}
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-fg-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul, bab, catatan, atau mapel..."
            className="w-full rounded-xl border border-border-line bg-bg-surface pl-10 pr-4 py-2 text-sm text-fg-primary placeholder:text-fg-muted focus:border-accent focus:outline-none"
          />
        </div>

        {tab === 'announcements' ? (
          <Dropdown
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryDropdownOptions}
            size="sm"
            searchable={false}
            className="sm:w-48"
          />
        ) : (
          <Dropdown
            value={subjectFilter}
            onChange={setSubjectFilter}
            options={subjectDropdownOptions}
            size="sm"
            className="sm:w-56"
          />
        )}

        <button
          type="button"
          onClick={() => setOnlyPinned((v) => !v)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
            onlyPinned
              ? 'border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-400'
              : 'border-border-line bg-bg-surface text-fg-secondary hover:bg-bg-subtle'
          }`}
        >
          <Pin className="h-3.5 w-3.5" />
          <span>Hanya Dipin</span>
        </button>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-accent/35 bg-accent-soft/60 px-4 py-2.5">
          <div className="text-xs font-semibold text-accent">
            {selectedIds.size} item dipilih
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              size="xs"
              disabled={busyBulk}
              onClick={() => void handleBulkPin(true)}
            >
              <Pin className="h-3 w-3" />
              Pin Semua
            </Button>
            <Button
              variant="secondary"
              size="xs"
              disabled={busyBulk}
              onClick={() => void handleBulkPin(false)}
            >
              <PinOff className="h-3 w-3" />
              Lepas Pin
            </Button>
            <Button
              variant="danger"
              size="xs"
              disabled={busyBulk}
              onClick={requestBulkDelete}
            >
              <Trash2 className="h-3 w-3" />
              Hapus Terpilih
            </Button>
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

      {/* List Table */}
      {isLoading ? (
        <SkeletonCard rows={5} />
      ) : (
        <div className="rounded-2xl border border-border-line bg-bg-surface overflow-hidden shadow-2xs">
          {/* Select All Subheader */}
          {manageableVisibleIds.length > 0 && (
            <div className="flex items-center justify-between border-b border-border-line bg-bg-subtle/50 px-4 py-2 text-xs text-fg-secondary">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="rounded accent-accent"
                />
                <span>Pilih Semua ({manageableVisibleIds.length})</span>
              </label>
              <span className="text-[11px] text-fg-muted">
                Klik ikon Pin untuk menyematkan ke urutan teratas
              </span>
            </div>
          )}

          {/* TAB 1: TUGAS */}
          {tab === 'assignments' &&
            (filteredAssignments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={CheckSquare}
                  title="Belum Ada Tugas"
                  description="Tidak ada tugas yang sesuai filter saat ini."
                />
              </div>
            ) : (
              <div className="divide-y divide-border-line">
                {filteredAssignments.map((task) => {
                  const subj = subjectMap.get(task.subject_id);
                  const deadline = getDeadlineStatus(task.due_at, false, 'id');
                  const checked = selectedIds.has(task.id);

                  return (
                    <div
                      key={task.id}
                      className={`flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        checked ? 'bg-accent-soft/30' : 'hover:bg-bg-subtle/30'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(task.id)}
                          className="mt-1 rounded accent-accent shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subj && (
                              <span
                                className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: `${subj.color}18`,
                                  color: subj.color,
                                }}
                              >
                                {subj.name}
                              </span>
                            )}
                            <span className="rounded-md bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-fg-secondary">
                              {TASK_TYPE_LABELS[task.task_type]}
                            </span>
                            {task.is_pinned && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-semibold">
                                <Pin className="h-2.5 w-2.5" />
                                Dipin
                              </span>
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-bold text-fg-primary truncate">
                            {task.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-fg-muted">
                            {deadline.label ? (
                              <span
                                className={`inline-flex items-center gap-1 font-medium ${
                                  deadline.urgency === 'overdue'
                                    ? 'text-rose-500'
                                    : deadline.urgency === 'soon'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : ''
                                }`}
                              >
                                <Clock className="h-3 w-3" />
                                {deadline.label}
                              </span>
                            ) : (
                              <span>Tanpa tenggat</span>
                            )}
                            {task.attachments?.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Paperclip className="h-3 w-3" />
                                {task.attachments.length}
                              </span>
                            )}
                            <span>Dibuat {formatWibDateTime(task.created_at)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-7 sm:ml-0">
                        <button
                          type="button"
                          onClick={() => void togglePinSingle('assignments', task.id, task.is_pinned)}
                          title={task.is_pinned ? 'Lepas Pin' : 'Sematkan di Atas'}
                          className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                            task.is_pinned
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'text-fg-muted hover:bg-bg-subtle hover:text-fg-primary'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        {canClone && (
                          <button
                            type="button"
                            onClick={() => openCloneModal({ kind: 'assignment', data: task })}
                            title="Duplikat ke Kelas Lain"
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-accent cursor-pointer"
                          >
                            <CopyPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAssignment(task);
                            setAssignmentModalOpen(true);
                          }}
                          title="Edit Tugas"
                          className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteSingle('assignments', task.id, task.title)}
                          title="Hapus Tugas"
                          className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {/* TAB 2: MATERI */}
          {tab === 'materials' &&
            (filteredMaterials.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={BookOpen}
                  title="Belum Ada Materi"
                  description="Tidak ada materi pelajaran yang sesuai filter saat ini."
                />
              </div>
            ) : (
              <div className="divide-y divide-border-line">
                {filteredMaterials.map((mat) => {
                  const subj = subjectMap.get(mat.subject_id);
                  const checked = selectedIds.has(mat.id);

                  return (
                    <div
                      key={mat.id}
                      className={`flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        checked ? 'bg-accent-soft/30' : 'hover:bg-bg-subtle/30'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(mat.id)}
                          className="mt-1 rounded accent-accent shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {subj && (
                              <span
                                className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: `${subj.color}18`,
                                  color: subj.color,
                                }}
                              >
                                {subj.name}
                              </span>
                            )}
                            {mat.chapter && (
                              <span className="rounded-md bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-fg-secondary">
                                {mat.chapter}
                              </span>
                            )}
                            {mat.is_pinned && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-semibold">
                                <Pin className="h-2.5 w-2.5" />
                                Dipin
                              </span>
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-bold text-fg-primary truncate">
                            {mat.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-fg-muted">
                            <span>{formatWibDateTime(mat.created_at)}</span>
                            {mat.attachments?.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Paperclip className="h-3 w-3" />
                                {mat.attachments.length} lampiran
                              </span>
                            )}
                            {mat.external_links?.length > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <ExternalLink className="h-3 w-3" />
                                {mat.external_links.length} tautan
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-7 sm:ml-0">
                        <button
                          type="button"
                          onClick={() => void togglePinSingle('materials', mat.id, mat.is_pinned)}
                          title={mat.is_pinned ? 'Lepas Pin' : 'Sematkan di Atas'}
                          className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                            mat.is_pinned
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'text-fg-muted hover:bg-bg-subtle hover:text-fg-primary'
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        {canClone && (
                          <button
                            type="button"
                            onClick={() => openCloneModal({ kind: 'material', data: mat })}
                            title="Duplikat ke Kelas Lain"
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-accent cursor-pointer"
                          >
                            <CopyPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMaterial(mat);
                            setMaterialModalOpen(true);
                          }}
                          title="Edit Materi"
                          className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteSingle('materials', mat.id, mat.title)}
                          title="Hapus Materi"
                          className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {/* TAB 3: PENGUMUMAN */}
          {tab === 'announcements' &&
            (filteredAnnouncements.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Megaphone}
                  title="Belum Ada Pengumuman"
                  description="Tidak ada pengumuman yang sesuai filter saat ini."
                />
              </div>
            ) : (
              <div className="divide-y divide-border-line">
                {filteredAnnouncements.map((ann) => {
                  const canEditRow = isSuperAdmin || ann.class_id !== null;
                  const checked = selectedIds.has(ann.id);

                  return (
                    <div
                      key={ann.id}
                      className={`flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        checked ? 'bg-accent-soft/30' : 'hover:bg-bg-subtle/30'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          disabled={!canEditRow}
                          checked={checked}
                          onChange={() => toggleSelect(ann.id)}
                          className="mt-1 rounded accent-accent shrink-0 disabled:opacity-35"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md bg-accent-soft text-accent px-2 py-0.5 text-[10px] font-semibold">
                              {ANNOUNCEMENT_CATEGORY_LABELS[ann.category]}
                            </span>
                            {ann.class_id === null && (
                              <span className="rounded-md bg-violet-500/12 text-violet-600 dark:text-violet-400 px-2 py-0.5 text-[10px] font-semibold">
                                Global Semua Kelas
                              </span>
                            )}
                            {ann.is_pinned && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-semibold">
                                <Pin className="h-2.5 w-2.5" />
                                Dipin
                              </span>
                            )}
                          </div>
                          <div className="text-xs sm:text-sm font-bold text-fg-primary truncate">
                            {ann.title}
                          </div>
                          <div className="text-[11px] text-fg-muted line-clamp-1">
                            {ann.summary || stripHtmlToExcerpt(ann.content_html, 120)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-7 sm:ml-0">
                        {canEditRow && (
                          <button
                            type="button"
                            onClick={() =>
                              void togglePinSingle('announcements', ann.id, ann.is_pinned)
                            }
                            title={ann.is_pinned ? 'Lepas Pin' : 'Sematkan di Atas'}
                            className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                              ann.is_pinned
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'text-fg-muted hover:bg-bg-subtle hover:text-fg-primary'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canClone && ann.class_id !== null && (
                          <button
                            type="button"
                            onClick={() => openCloneModal({ kind: 'announcement', data: ann })}
                            title="Duplikat ke Kelas Lain"
                            className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-accent cursor-pointer"
                          >
                            <CopyPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canEditRow && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditAnnouncement(ann)}
                              title="Edit Pengumuman"
                              className="rounded-lg p-1.5 text-fg-muted hover:bg-bg-subtle hover:text-fg-primary cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                requestDeleteSingle('announcements', ann.id, ann.title)
                              }
                              title="Hapus Pengumuman"
                              className="rounded-lg p-1.5 text-fg-muted hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
        </div>
      )}

      {/* Form Tugas & Materi (Reused) */}
      <AssignmentFormModal
        open={assignmentModalOpen}
        onClose={() => setAssignmentModalOpen(false)}
        subjects={subjects}
        materials={materials}
        defaultSubjectId={subjectFilter === 'all' ? null : Number(subjectFilter)}
        editingAssignment={editingAssignment}
        onSaved={() => void invalidateAllContent()}
      />

      <MaterialFormModal
        open={materialModalOpen}
        onClose={() => setMaterialModalOpen(false)}
        subjects={subjects}
        defaultSubjectId={subjectFilter === 'all' ? null : Number(subjectFilter)}
        editingMaterial={editingMaterial}
        onSaved={() => void invalidateAllContent()}
      />

      {/* Form Pengumuman Sheet */}
      <Sheet
        open={announcementModalOpen}
        onClose={() => {
          if (!savingAnn) setAnnouncementModalOpen(false);
        }}
        title={editingAnnouncement ? 'Edit Pengumuman' : 'Buat Pengumuman Kelas'}
        subtitle={activeClass?.name}
        icon={Megaphone}
        badge={editingAnnouncement ? 'Edit' : 'Baru'}
        showShortcutHint
        size="wide"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={savingAnn}
              onClick={() => setAnnouncementModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              size="sm"
              disabled={savingAnn || !annTitle.trim()}
              onClick={(e) => void handleSaveAnnouncement(e)}
            >
              {savingAnn
                ? 'Menyimpan...'
                : editingAnnouncement
                  ? 'Simpan Perubahan'
                  : 'Terbitkan'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveAnnouncement(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Judul Pengumuman
              </label>
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Contoh: Jadwal Praktik Lab RPL Besok..."
                className="w-full rounded-xl border border-border-line bg-bg-canvas px-3.5 py-2 text-sm text-fg-primary focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1">
                Kategori
              </label>
              <Dropdown
                value={annCategory}
                onChange={(v) => setAnnCategory(v as AnnouncementCategory)}
                options={[
                  { value: 'info', label: 'Informasi' },
                  { value: 'important', label: 'Penting' },
                  { value: 'event', label: 'Kegiatan' },
                  { value: 'schedule', label: 'Perubahan Jadwal' },
                ]}
                searchable={false}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Isi Pengumuman
            </label>
            <RichContentEditor value={annContentRaw} onChange={setAnnContentRaw} minRows={5} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1">
              Lampiran Foto / Dokumen (Cloudflare R2)
            </label>
            <MediaAttachmentUploader
              attachments={annMedia.attachments}
              pendingFiles={annMedia.pendingFiles}
              onRemoveAttachment={annMedia.removeAttachment}
              onAddPendingFiles={annMedia.addPendingFiles}
              onRemovePendingFile={annMedia.removePendingFile}
              uploadStatuses={annMedia.uploadStatuses}
              uploadProgress={annMedia.uploadProgress}
              disabled={savingAnn}
            />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
              <input
                type="checkbox"
                checked={annPinned}
                onChange={(e) => setAnnPinned(e.target.checked)}
                className="rounded border-border-strong accent-accent"
              />
              <span>Sematkan (Pin) di urutan atas</span>
            </label>

            {isSuperAdmin && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-fg-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={annGlobal}
                  onChange={(e) => setAnnGlobal(e.target.checked)}
                  className="rounded border-border-strong accent-accent"
                />
                <span>Tampilkan di semua kelas (Global)</span>
              </label>
            )}
          </div>
        </form>
      </Sheet>

      {/* Sheet Duplikat ke Kelas Lain (super_admin) */}
      <Sheet
        open={Boolean(cloneItem)}
        onClose={() => {
          if (!cloning) setCloneItem(null);
        }}
        title="Duplikat Konten ke Kelas Lain"
        subtitle={cloneItem?.data.title}
        icon={CopyPlus}
        badge="Clone"
        badgeTone="info"
        size="compact"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={cloning} onClick={() => setCloneItem(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={
                cloning ||
                !cloneTargetClassId ||
                (cloneItem?.kind !== 'announcement' && !cloneTargetSubjectId)
              }
              onClick={(e) => void handleCloneConfirm(e)}
            >
              {cloning ? 'Menduplikat...' : 'Duplikat Sekarang'}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleCloneConfirm(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
              Pilih Kelas Tujuan
            </label>
            <Dropdown
              value={cloneTargetClassId}
              onChange={setCloneTargetClassId}
              options={otherClassOptions}
              placeholder="Pilih kelas tujuan..."
            />
          </div>

          {cloneItem && cloneItem.kind !== 'announcement' && (
            <div>
              <label className="block text-xs font-semibold text-fg-secondary mb-1.5">
                Mata Pelajaran di Kelas Tujuan
              </label>
              {cloneTargetSubjects.length === 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  Kelas tujuan belum memiliki mata pelajaran. Tambahkan mapel di kelas tujuan dulu.
                </div>
              ) : (
                <Dropdown
                  value={cloneTargetSubjectId}
                  onChange={setCloneTargetSubjectId}
                  options={cloneTargetSubjects.map((s) => ({
                    value: String(s.id),
                    label: s.name,
                  }))}
                  placeholder="Pilih mapel tujuan..."
                />
              )}
            </div>
          )}

          <p className="text-[11px] text-fg-muted leading-relaxed">
            Salinan baru akan dibuat terpisah di kelas tujuan dengan lampiran dan isi yang sama.
          </p>
        </form>
      </Sheet>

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
