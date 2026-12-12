import * as React from 'react';
import { createPortal } from 'react-dom';
import { X, type LucideIcon } from 'lucide-react';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';

export type SheetSize = 'compact' | 'default' | 'wide';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  /** Pass null untuk menyembunyikan badge; undefined untuk otomatis (Baru/Edit bila ada form). */
  badge?: string | null;
  badgeTone?: 'auto' | 'new' | 'edit' | 'info';
  size?: SheetSize;
  footer?: React.ReactNode;
  hint?: React.ReactNode;
  /** Dipanggil saat tekan Ctrl+Enter / Cmd+Enter. Jika tidak diisi, otomatis klik tombol type="submit" atau requestSubmit(). */
  onSubmitShortcut?: () => void;
  /** Tampilkan hint Ctrl+Enter di footer (default: false agar detail sheet tetap bersih; aktifkan untuk form). */
  showShortcutHint?: boolean;
  /** Izinkan seleksi/blok teks pada judul & isi sheet (aktifkan untuk detail card). */
  selectable?: boolean;
  bodyClassName?: string;
  className?: string;
  children: React.ReactNode;
}

interface SheetSnapshot {
  title: string;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  badge?: string | null;
  badgeTone: 'auto' | 'new' | 'edit' | 'info';
  footer?: React.ReactNode;
  hint?: React.ReactNode;
  showShortcutHint: boolean;
  selectable: boolean;
  children: React.ReactNode;
}

/**
 * Interactive Bottom Sheet 60-120fps (adaptasi 1:1 OsisSheet ke Clean Modern SaaS):
 * - Slide-up GPU murni (translate3d 0.34s masuk / 0.25s keluar)
 * - Tarik pil atas dengan rubber-band atas + 1:1 tracking bawah + velocity close
 * - Overscroll-to-close (mouse wheel/trackpad desktop + swipe-down sentuh saat scrollTop === 0)
 * - Snapshot konten terakhir saat menutup agar tidak berkedip kosong selama animasi keluar
 * - Tombol Back HP / browser otomatis menutup sheet (LIFO) + Escape + Ctrl/Cmd+Enter
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  badge = null,
  badgeTone = 'auto',
  size = 'default',
  footer,
  hint,
  onSubmitShortcut,
  showShortcutHint = false,
  selectable = false,
  bodyClassName = '',
  className = '',
  children,
}: SheetProps) {
  const [rendered, setRendered] = React.useState(open);
  const [shown, setShown] = React.useState(false);

  const sheetRef = React.useRef<HTMLDivElement>(null);
  const bgRef = React.useRef<HTMLDivElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const downBackdropRef = React.useRef(false);

  // Simpan snapshot konten terakhir saat open=true agar animasi tutup tetap utuh
  const snapRef = React.useRef<SheetSnapshot>({
    title,
    subtitle,
    icon,
    badge,
    badgeTone,
    footer,
    hint,
    showShortcutHint,
    selectable,
    children,
  });
  if (open) {
    snapRef.current = {
      title,
      subtitle,
      icon,
      badge,
      badgeTone,
      footer,
      hint,
      showShortcutHint,
      selectable,
      children,
    };
  }
  const view = open
    ? {
        title,
        subtitle,
        icon,
        badge,
        badgeTone,
        footer,
        hint,
        showShortcutHint,
        selectable,
        children,
      }
    : snapRef.current;

  // 1. Mount saat dibuka, unmount setelah animasi keluar selesai (280ms)
  React.useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      setRendered(false);
    }, 280);
    return () => window.clearTimeout(t);
  }, [open]);

  // 2. Jalankan slide-up hanya setelah DOM ter-mount & layout awal tergambar (double rAF)
  React.useEffect(() => {
    if (!rendered || !open) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      if (boxRef.current) void boxRef.current.getBoundingClientRect();
      raf2 = requestAnimationFrame(() => {
        setShown(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [rendered, open]);

  // Body scroll lock aman dengan overlay lain
  React.useEffect(() => {
    if (!rendered) return;
    document.body.style.overflow = 'hidden';
    return () => {
      if (
        !document.querySelector('.elz-sheet.open') &&
        !document.querySelector('.elz-det-modal.open') &&
        !document.querySelector('.elz-lightbox.open')
      ) {
        document.body.style.overflow = '';
      }
    };
  }, [rendered]);

  // Tombol Back HP / browser menutup sheet
  useOverlayBackClose(open, onClose);

  const triggerSubmit = React.useCallback(() => {
    if (onSubmitShortcut) {
      onSubmitShortcut();
      return;
    }
    const submitBtn = boxRef.current?.querySelector<HTMLButtonElement>(
      'button[type="submit"]:not(:disabled)',
    );
    if (submitBtn) {
      submitBtn.click();
      return;
    }
    const form = boxRef.current?.querySelector<HTMLFormElement>('form');
    if (form) form.requestSubmit();
  }, [onSubmitShortcut]);

  // Keyboard shortcuts: Escape tutup, Ctrl/Cmd + Enter simpan
  React.useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (
          document.querySelector(
            '[data-elz-dd-portal="open"], .elz-lightbox.open, .elz-det-modal.open',
          )
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        if (document.querySelector('.elz-lightbox.open')) return;
        const hasForm = Boolean(onSubmitShortcut || boxRef.current?.querySelector('form'));
        if (!hasForm) return;
        e.preventDefault();
        e.stopPropagation();
        triggerSubmit();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, triggerSubmit, onSubmitShortcut]);

  // Drag pil atas 60fps (rubber-band ke atas + 1:1 ke bawah + velocity close)
  const handleDragPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button > 0) return;
      const sheet = sheetRef.current;
      const box = boxRef.current;
      const bg = bgRef.current;
      const dragEl = e.currentTarget;
      if (!sheet || !box) return;

      e.preventDefault();
      try {
        dragEl.setPointerCapture(e.pointerId);
      } catch {
        // Abaikan jika browser menolak capture
      }

      const pid = e.pointerId;
      const startY = e.clientY;
      let lastY = e.clientY;
      let lastT = performance.now();
      let vy = 0;
      let offset = 0;
      const boxH = box.offsetHeight || 480;
      let raf = 0;

      sheet.classList.add('is-dragging');

      const paint = () => {
        raf = 0;
        box.style.transform = `translate3d(0,${offset.toFixed(1)}px,0)`;
        if (bg) {
          const val = offset > 0 ? Math.max(0.08, 1 - offset / (boxH * 1.12)) : 1;
          bg.style.opacity = val.toFixed(3);
        }
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        const now = performance.now();
        const dt = Math.max(4, now - lastT);
        const dy = ev.clientY - startY;
        const instV = (ev.clientY - lastY) / dt;
        vy = vy * 0.6 + instV * 0.4;
        lastY = ev.clientY;
        lastT = now;

        offset = dy < 0 ? -Math.min(36, Math.pow(-dy, 0.74)) : dy;
        if (!raf) raf = requestAnimationFrame(paint);
      };

      const finish = (ev: PointerEvent) => {
        if (ev.pointerId !== pid) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (raf) cancelAnimationFrame(raf);
        try {
          dragEl.releasePointerCapture(pid);
        } catch {
          // Abaikan
        }

        const shouldClose =
          ev.type !== 'pointercancel' &&
          (offset > Math.min(130, boxH * 0.25) || (vy > 0.5 && offset > 28));

        box.style.transform = `translate3d(0,${offset.toFixed(1)}px,0)`;
        if (bg) {
          const val = offset > 0 ? Math.max(0.08, 1 - offset / (boxH * 1.12)) : 1;
          bg.style.opacity = val.toFixed(3);
        }
        sheet.classList.remove('is-dragging');
        void box.offsetWidth;

        box.style.transform = '';
        if (bg) bg.style.opacity = '';

        if (shouldClose) onClose();
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [onClose],
  );

  // Overscroll-to-close (Desktop wheel di puncak + Mobile swipe-down saat scrollTop === 0)
  React.useEffect(() => {
    if (!rendered || !open) return;
    const body = bodyRef.current;
    const sheet = sheetRef.current;
    const box = boxRef.current;
    const bg = bgRef.current;
    if (!body || !sheet || !box) return;

    const hasNestedScrollUp = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      if (target.closest('[data-elz-dd-portal]')) return true;
      let cur: Element | null = target;
      while (cur && cur !== body) {
        if (cur.scrollTop > 0.5 && cur.scrollHeight > cur.clientHeight + 1) {
          const oy =
            cur.tagName === 'TEXTAREA' ? 'auto' : window.getComputedStyle(cur).overflowY;
          if (oy === 'auto' || oy === 'scroll') return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const applyVisualPull = (px: number) => {
      const boxH = box.offsetHeight || 480;
      box.style.transform = `translate3d(0,${px.toFixed(1)}px,0)`;
      if (bg) {
        const val = px > 0 ? Math.max(0.08, 1 - px / (boxH * 1.12)) : 1;
        bg.style.opacity = val.toFixed(3);
      }
    };

    const resetVisualPull = (closeAfter: boolean) => {
      sheet.classList.remove('is-dragging');
      void box.offsetWidth;
      box.style.transform = '';
      if (bg) bg.style.opacity = '';
      if (closeAfter) onClose();
    };

    // A. Desktop Wheel Overscroll di Puncak (dengan guard momentum/inertia)
    let gestureStartedBelowTop = false;
    let lastWheelAt = 0;
    let wheelAccum = 0;
    let wheelSnapTimer = 0;
    let wheelClosing = false;

    const onBodyScroll = () => {
      if (body.scrollTop > 1) {
        gestureStartedBelowTop = true;
        lastWheelAt = performance.now();
        if (wheelAccum > 0) {
          wheelAccum = 0;
          if (wheelSnapTimer) {
            window.clearTimeout(wheelSnapTimer);
            wheelSnapTimer = 0;
          }
          resetVisualPull(false);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (wheelClosing || e.ctrlKey || e.metaKey) return;
      if (sheet.classList.contains('is-dragging') && wheelAccum === 0) return;

      let dy = e.deltaY;
      if (!dy || Math.abs(e.deltaX) > Math.abs(dy)) return;
      if (e.deltaMode === 1) dy *= 36;
      else if (e.deltaMode === 2) dy *= window.innerHeight;

      const now = performance.now();
      const gap = now - lastWheelAt;
      lastWheelAt = now;

      if (gap > 280 && body.scrollTop <= 0.5) {
        gestureStartedBelowTop = false;
      }

      if (dy > 0) {
        gestureStartedBelowTop = true;
        if (wheelAccum > 0) {
          wheelAccum = 0;
          if (wheelSnapTimer) {
            window.clearTimeout(wheelSnapTimer);
            wheelSnapTimer = 0;
          }
          resetVisualPull(false);
        }
        return;
      }

      if (body.scrollTop > 0.5 || hasNestedScrollUp(e.target)) {
        gestureStartedBelowTop = true;
        return;
      }

      if (gestureStartedBelowTop) return;

      e.preventDefault();
      if (wheelSnapTimer) {
        window.clearTimeout(wheelSnapTimer);
        wheelSnapTimer = 0;
      }

      wheelAccum += Math.min(70, Math.abs(dy));
      const pullPx = Math.min(160, wheelAccum * 0.42);
      sheet.classList.add('is-dragging');
      applyVisualPull(pullPx);

      if (pullPx >= 128) {
        wheelClosing = true;
        wheelAccum = 0;
        resetVisualPull(true);
        return;
      }

      wheelSnapTimer = window.setTimeout(() => {
        wheelSnapTimer = 0;
        wheelAccum = 0;
        resetVisualPull(false);
      }, 220);
    };

    // B. Mobile Touch Swipe-Down saat scrollTop === 0
    let touchActive = false;
    let touchPulling = false;
    let tStartX = 0;
    let tStartY = 0;
    let tLastY = 0;
    let tLastT = 0;
    let tVy = 0;
    let tOffset = 0;
    let tRaf = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (body.scrollTop > 0.5 || hasNestedScrollUp(e.target)) {
        touchActive = false;
        return;
      }
      const t = e.touches[0];
      touchActive = true;
      touchPulling = false;
      tStartX = t.clientX;
      tStartY = t.clientY;
      tLastY = t.clientY;
      tLastT = performance.now();
      tVy = 0;
      tOffset = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchActive || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - tStartX;
      const dy = t.clientY - tStartY;

      if (!touchPulling) {
        if (dy < 0 || body.scrollTop > 0.5) {
          touchActive = false;
          return;
        }
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
          touchActive = false;
          return;
        }
        if (dy < 12) return;
        touchPulling = true;
        tStartY = t.clientY;
        tLastY = t.clientY;
        tLastT = performance.now();
        sheet.classList.add('is-dragging');
      }

      e.preventDefault();
      const now = performance.now();
      const dt = Math.max(4, now - tLastT);
      const instV = (t.clientY - tLastY) / dt;
      tVy = tVy * 0.6 + instV * 0.4;
      tLastY = t.clientY;
      tLastT = now;

      tOffset = Math.max(0, t.clientY - tStartY);
      if (!tRaf) {
        tRaf = requestAnimationFrame(() => {
          tRaf = 0;
          applyVisualPull(tOffset);
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchActive) return;
      touchActive = false;
      if (!touchPulling) return;
      touchPulling = false;
      if (tRaf) {
        cancelAnimationFrame(tRaf);
        tRaf = 0;
      }
      const boxH = box.offsetHeight || 480;
      const shouldClose =
        e.type !== 'touchcancel' &&
        (tOffset > Math.min(130, boxH * 0.24) || (tVy > 0.55 && tOffset > 32));
      applyVisualPull(tOffset);
      resetVisualPull(shouldClose);
    };

    body.addEventListener('scroll', onBodyScroll, { passive: true });
    body.addEventListener('wheel', onWheel, { passive: false });
    body.addEventListener('touchstart', onTouchStart, { passive: true });
    body.addEventListener('touchmove', onTouchMove, { passive: false });
    body.addEventListener('touchend', onTouchEnd, { passive: true });
    body.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      if (wheelSnapTimer) window.clearTimeout(wheelSnapTimer);
      if (tRaf) cancelAnimationFrame(tRaf);
      body.removeEventListener('scroll', onBodyScroll);
      body.removeEventListener('wheel', onWheel);
      body.removeEventListener('touchstart', onTouchStart);
      body.removeEventListener('touchmove', onTouchMove);
      body.removeEventListener('touchend', onTouchEnd);
      body.removeEventListener('touchcancel', onTouchEnd);
      sheet.classList.remove('is-dragging');
      box.style.transform = '';
      if (bg) bg.style.opacity = '';
    };
  }, [rendered, open, onClose]);

  if (!rendered) return null;

  const HeaderIcon = view.icon;
  const isEditAuto = /^(edit|ubah|atur|set\b|pengaturan)/i.test(view.title.trim());
  const resolvedBadge =
    view.badge === null
      ? null
      : view.badge !== undefined
        ? view.badge
        : isEditAuto
          ? 'Edit'
          : 'Baru';
  const resolvedTone =
    view.badgeTone === 'auto' ? (isEditAuto ? 'edit' : 'new') : view.badgeTone;

  const badgeClass =
    resolvedTone === 'edit'
      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
      : resolvedTone === 'info'
        ? 'bg-bg-subtle text-fg-secondary border border-border-line'
        : 'bg-accent-soft text-accent';

  const sizeClass =
    size === 'wide' ? 'is-wide' : size === 'compact' ? 'is-compact' : '';

  return createPortal(
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={view.title}
      className={`elz-sheet ${shown ? 'open' : ''} ${className}`}
      onPointerDown={(e) => {
        downBackdropRef.current = e.target === sheetRef.current || e.target === bgRef.current;
      }}
      onClick={(e) => {
        if (
          downBackdropRef.current &&
          (e.target === sheetRef.current || e.target === bgRef.current)
        ) {
          onClose();
        }
        downBackdropRef.current = false;
      }}
    >
      <div ref={bgRef} className="elz-sheet-bg" aria-hidden="true" />

      <div ref={boxRef} className={`elz-sheet-box ${sizeClass}`}>
        {/* Sticky Top Chrome: Accent Bar + Drag Pill + Header */}
        <div className="elz-sheet-top">
          <div
            className="elz-sheet-drag"
            title="Tahan & geser ke bawah untuk menutup"
            onPointerDown={handleDragPointerDown}
          >
            <div className="elz-sheet-accent-bar" aria-hidden="true" />
            <span className="elz-sheet-pill" aria-hidden="true" />
          </div>

          <div className="elz-sheet-head">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {HeaderIcon && (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <HeaderIcon className="h-4.5 w-4.5" />
                </span>
              )}
              <div className={`min-w-0 flex-1 ${view.selectable ? 'elz-selectable' : ''}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold tracking-tight text-fg-primary leading-snug break-words">
                    {view.title}
                  </h2>
                  {resolvedBadge && (
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0 ${badgeClass}`}
                    >
                      {resolvedBadge}
                    </span>
                  )}
                </div>
                {view.subtitle && (
                  <p className="text-xs text-fg-muted mt-0.5 leading-snug">{view.subtitle}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border-line bg-bg-subtle/60 hover:bg-bg-subtle p-1.5 text-fg-muted hover:text-fg-primary transition-colors cursor-pointer active:scale-95 shrink-0"
              aria-label="Tutup"
              title="Tutup (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div
          ref={bodyRef}
          className={`elz-sheet-body ${view.selectable ? 'elz-selectable' : ''} ${bodyClassName}`}
        >
          {view.children}
        </div>

        {/* Optional Sticky Footer */}
        {view.footer && (
          <div className="elz-sheet-foot">
            {(view.hint || view.showShortcutHint) && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-fg-muted">
                {view.hint ? (
                  view.hint
                ) : (
                  <>
                    <kbd className="rounded-md border border-border-line bg-bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-secondary">
                      Ctrl
                    </kbd>
                    <span>+</span>
                    <kbd className="rounded-md border border-border-line bg-bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fg-secondary">
                      Enter
                    </kbd>
                    <span>simpan • tarik pil atas untuk tutup</span>
                  </>
                )}
              </span>
            )}
            <div className="flex w-full sm:w-auto items-center justify-end gap-2 sm:ml-auto flex-wrap">
              {view.footer}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
