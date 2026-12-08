import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MediaAttachment } from '@/types/database';
import { formatBytes } from '@/lib/time-wib';
import { EASE_OUT_EXPO, SPRING_SNAPPY } from '@/components/ui/MotionPrimitives';

interface MediaLightboxProps {
  attachments: MediaAttachment[];
  initialIndex: number;
  open: boolean;
  onClose: () => void;
}

export function MediaLightbox({
  attachments,
  initialIndex,
  open,
  onClose,
}: MediaLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setIndex(initialIndex);
    setZoom(1);
  }, [initialIndex, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && attachments.length > 1) {
        setIndex((i) => (i + 1) % attachments.length);
        setZoom(1);
      }
      if (e.key === 'ArrowLeft' && attachments.length > 1) {
        setIndex((i) => (i - 1 + attachments.length) % attachments.length);
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, attachments.length, onClose]);

  const current = attachments[index] || attachments[0];

  return (
    <AnimatePresence>
      {open && attachments.length > 0 && current && (
        <motion.div
          key="media-lightbox-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-[130] flex flex-col bg-zinc-950/95 backdrop-blur-sm text-zinc-100"
        >
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{current.name}</div>
              <div className="text-xs text-zinc-400">
                {index + 1} / {attachments.length}
                {current.size ? ` • ${formatBytes(current.size)}` : ''}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {current.kind === 'image' && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer active:scale-95 transition-transform"
                    title="Perkecil"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="rounded-lg px-2 py-1.5 text-xs font-mono text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                    title="Reset Zoom"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer active:scale-95 transition-transform"
                    title="Perbesar"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer active:scale-95 transition-transform"
                    title="Reset"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </>
              )}

              <a
                href={current.url}
                target="_blank"
                rel="noopener noreferrer"
                download={current.name}
                className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800"
                title="Unduh / Buka Tab Baru"
              >
                <Download className="h-4 w-4" />
              </a>

              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer active:scale-95 transition-transform"
                title="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Main Viewport */}
          <div className="relative flex-1 flex items-center justify-center overflow-auto p-4">
            {attachments.length > 1 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                  setIndex((i) => (i - 1 + attachments.length) % attachments.length);
                  setZoom(1);
                }}
                className="absolute left-3 z-10 rounded-full bg-zinc-900/80 border border-zinc-700 p-2.5 text-white hover:bg-zinc-800 cursor-pointer"
                aria-label="Sebelumnya"
              >
                <ChevronLeft className="h-5 w-5" />
              </motion.button>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={current.url}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="flex items-center justify-center w-full h-full"
              >
                {current.kind === 'image' ? (
                  <motion.img
                    src={current.url}
                    alt={current.name}
                    animate={{ scale: zoom }}
                    transition={SPRING_SNAPPY}
                    className="max-h-[80dvh] max-w-full object-contain rounded-lg select-none"
                  />
                ) : current.kind === 'pdf' ? (
                  <iframe
                    src={current.url}
                    title={current.name}
                    className="w-full max-w-4xl h-[78dvh] rounded-xl border border-zinc-800 bg-white"
                  />
                ) : current.kind === 'video' ? (
                  <video
                    src={current.url}
                    controls
                    className="max-h-[78dvh] max-w-4xl rounded-xl border border-zinc-800"
                  />
                ) : current.kind === 'audio' ? (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center space-y-4">
                    <div className="text-sm font-medium">{current.name}</div>
                    <audio src={current.url} controls />
                  </div>
                ) : (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center space-y-4 max-w-sm">
                    <FileText className="h-10 w-10 text-zinc-400 mx-auto" />
                    <div>
                      <div className="text-sm font-semibold">{current.name}</div>
                      <div className="text-xs text-zinc-400 mt-1">
                        {current.size ? formatBytes(current.size) : 'Berkas Lampiran'}
                      </div>
                    </div>
                    <a
                      href={current.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka / Unduh Berkas
                    </a>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {attachments.length > 1 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                  setIndex((i) => (i + 1) % attachments.length);
                  setZoom(1);
                }}
                className="absolute right-3 z-10 rounded-full bg-zinc-900/80 border border-zinc-700 p-2.5 text-white hover:bg-zinc-800 cursor-pointer"
                aria-label="Berikutnya"
              >
                <ChevronRight className="h-5 w-5" />
              </motion.button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MediaAttachmentStrip({ attachments }: { attachments: MediaAttachment[] }) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  if (!attachments || attachments.length === 0) return null;

  const images = attachments.filter((a) => a.kind === 'image');
  const others = attachments.filter((a) => a.kind !== 'image');

  return (
    <div className="space-y-2.5 pt-2">
      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {images.map((img) => {
            const realIndex = attachments.findIndex((x) => x.url === img.url);
            return (
              <motion.button
                key={img.id || img.url}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.16 }}
                onClick={() => {
                  setActiveIdx(realIndex >= 0 ? realIndex : 0);
                  setViewerOpen(true);
                }}
                className="group relative aspect-video overflow-hidden rounded-xl border border-border-line bg-bg-subtle cursor-pointer"
              >
                <img
                  src={img.url}
                  alt={img.name}
                  loading="lazy"
                  className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </motion.button>
            );
          })}
        </div>
      )}

      {others.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {others.map((item) => {
            const realIndex = attachments.findIndex((x) => x.url === item.url);
            return (
              <motion.button
                key={item.id || item.url}
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setActiveIdx(realIndex >= 0 ? realIndex : 0);
                  setViewerOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-border-line bg-bg-subtle/70 hover:bg-bg-subtle px-3 py-2 text-xs font-medium text-fg-primary transition-colors cursor-pointer max-w-full"
              >
                <FileText className="h-3.5 w-3.5 text-accent shrink-0" />
                <span className="truncate max-w-52">{item.name}</span>
                {item.size ? (
                  <span className="text-[11px] text-fg-muted shrink-0">
                    ({formatBytes(item.size)})
                  </span>
                ) : null}
              </motion.button>
            );
          })}
        </div>
      )}

      <MediaLightbox
        attachments={attachments}
        initialIndex={activeIdx}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}
