import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';
import type { MediaAttachment } from '@/types/database';
import { formatBytes } from '@/lib/time-wib';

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
  const [rendered, setRendered] = useState(open);
  const [shown, setShown] = useState(false);
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);

  useOverlayBackClose(open, onClose);

  useEffect(() => {
    setIndex(initialIndex);
    setZoom(1);
  }, [initialIndex, open]);

  if (open && !rendered) {
    setRendered(true);
  }

  useEffect(() => {
    if (open) return;
    setShown(false);
    const t = window.setTimeout(() => setRendered(false), 190);
    return () => window.clearTimeout(t);
  }, [open]);

  useLayoutEffect(() => {
    if (!rendered || !open) return;
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [rendered, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
      if (e.key === 'ArrowRight' && attachments.length > 1) {
        setIndex((i) => (i + 1) % attachments.length);
        setZoom(1);
      }
      if (e.key === 'ArrowLeft' && attachments.length > 1) {
        setIndex((i) => (i - 1 + attachments.length) % attachments.length);
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, attachments.length, onClose]);

  const current = attachments[index] || attachments[0];
  if (!rendered || attachments.length === 0 || !current) return null;

  return createPortal(
    <div
      className={`elz-lightbox flex flex-col bg-zinc-950/95 text-zinc-100 ${shown ? 'open' : ''}`}
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-3 shrink-0">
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
          <button
            type="button"
            onClick={() => {
              setIndex((i) => (i - 1 + attachments.length) % attachments.length);
              setZoom(1);
            }}
            className="absolute left-3 z-10 rounded-full bg-zinc-900/80 border border-zinc-700 p-2.5 text-white hover:bg-zinc-800 active:scale-90 transition-transform cursor-pointer"
            aria-label="Sebelumnya"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div key={current.url} className="flex items-center justify-center w-full h-full elz-view-enter">
          {current.kind === 'image' ? (
            <img
              src={current.url}
              alt={current.name}
              style={{ transform: `scale3d(${zoom}, ${zoom}, 1)` }}
              className="max-h-[80dvh] max-w-full object-contain rounded-lg select-none transition-transform duration-150 ease-out will-change-transform"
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
                className="inline-flex items-center gap-2 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg px-4 py-2 text-xs font-semibold transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka / Unduh Berkas
              </a>
            </div>
          )}
        </div>

        {attachments.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setIndex((i) => (i + 1) % attachments.length);
              setZoom(1);
            }}
            className="absolute right-3 z-10 rounded-full bg-zinc-900/80 border border-zinc-700 p-2.5 text-white hover:bg-zinc-800 active:scale-90 transition-transform cursor-pointer"
            aria-label="Berikutnya"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function MediaAttachmentStrip({
  attachments,
  compact = false,
}: {
  attachments: MediaAttachment[];
  compact?: boolean;
}) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  if (!attachments || attachments.length === 0) return null;

  const images = attachments.filter((a) => a.kind === 'image');
  const others = attachments.filter((a) => a.kind !== 'image');

  const maxImages = compact ? 3 : images.length;
  const visibleImages = images.slice(0, maxImages);
  const extraImages = Math.max(0, images.length - visibleImages.length);

  const maxOthers = compact ? 2 : others.length;
  const visibleOthers = others.slice(0, maxOthers);
  const extraOthers = Math.max(0, others.length - visibleOthers.length);

  const imageGridClass = compact
    ? visibleImages.length === 1
      ? 'grid-cols-1'
      : visibleImages.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-3'
    : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div className={compact ? 'space-y-2 pt-1' : 'space-y-2.5 pt-2'}>
      {visibleImages.length > 0 && (
        <div className={`grid ${imageGridClass} gap-2`}>
          {visibleImages.map((img, idx) => {
            const realIndex = attachments.findIndex((x) => x.url === img.url);
            const showOverflowBadge = compact && extraImages > 0 && idx === visibleImages.length - 1;
            return (
              <button
                key={img.id || img.url}
                type="button"
                onClick={() => {
                  setActiveIdx(realIndex >= 0 ? realIndex : 0);
                  setViewerOpen(true);
                }}
                className={`group relative overflow-hidden rounded-xl border border-border-line bg-bg-subtle cursor-pointer elz-card-hover ${
                  compact && visibleImages.length === 1 ? 'aspect-[21/9]' : 'aspect-video'
                }`}
              >
                <img
                  src={img.url}
                  alt={img.name}
                  loading="lazy"
                  className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
                {showOverflowBadge && (
                  <span className="absolute inset-0 flex items-center justify-center bg-zinc-950/60 text-white text-xs font-bold backdrop-blur-[1px]">
                    +{extraImages} foto
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {visibleOthers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {visibleOthers.map((item) => {
            const realIndex = attachments.findIndex((x) => x.url === item.url);
            return (
              <button
                key={item.id || item.url}
                type="button"
                onClick={() => {
                  setActiveIdx(realIndex >= 0 ? realIndex : 0);
                  setViewerOpen(true);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border border-border-line bg-bg-subtle/70 hover:bg-bg-subtle active:scale-[0.98] font-medium text-fg-primary transition-all cursor-pointer max-w-full ${
                  compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
                }`}
              >
                <FileText className="h-3.5 w-3.5 text-accent shrink-0" />
                <span className={`truncate ${compact ? 'max-w-36' : 'max-w-52'}`}>{item.name}</span>
                {item.size ? (
                  <span className="text-[10px] text-fg-muted shrink-0">
                    ({formatBytes(item.size)})
                  </span>
                ) : null}
              </button>
            );
          })}
          {extraOthers > 0 && (
            <button
              type="button"
              onClick={() => {
                const firstHidden = others[maxOthers];
                const realIndex = firstHidden
                  ? attachments.findIndex((x) => x.url === firstHidden.url)
                  : 0;
                setActiveIdx(realIndex >= 0 ? realIndex : 0);
                setViewerOpen(true);
              }}
              className="inline-flex items-center rounded-xl border border-border-line bg-bg-subtle/70 hover:bg-bg-subtle px-2.5 py-1.5 text-[11px] font-semibold text-fg-secondary cursor-pointer"
            >
              +{extraOthers} berkas
            </button>
          )}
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
