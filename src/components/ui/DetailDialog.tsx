import * as React from 'react';
import { createPortal } from 'react-dom';
import { X, type LucideIcon } from 'lucide-react';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';

export interface DetailDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<DetailDialogProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

/**
 * Dialog detail 2-fase super cepat (0.14s GPU pop + content snapshot).
 */
export function DetailDialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = 'md',
  footer,
  children,
}: DetailDialogProps) {
  const [rendered, setRendered] = React.useState(open);
  const [shown, setShown] = React.useState(false);

  const boxRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const downBackdropRef = React.useRef(false);

  const snapRef = React.useRef({ title, subtitle, icon, footer, children });
  if (open) {
    snapRef.current = { title, subtitle, icon, footer, children };
  }
  const view = open ? { title, subtitle, icon, footer, children } : snapRef.current;

  if (open && !rendered) {
    setRendered(true);
  }

  React.useEffect(() => {
    if (open) return;
    setShown(false);
    const t = window.setTimeout(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      setRendered(false);
    }, 155);
    return () => window.clearTimeout(t);
  }, [open]);

  React.useLayoutEffect(() => {
    if (!rendered || !open) return;
    if (boxRef.current) void boxRef.current.getBoundingClientRect();
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [rendered, open]);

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

  useOverlayBackClose(open, onClose);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[data-elz-dd-portal="open"], .elz-lightbox.open, .elz-sheet.open')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!rendered) return null;

  const HeaderIcon = view.icon;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={view.title}
      className={`elz-det-modal ${shown ? 'open' : ''}`}
      onMouseDown={(e) => {
        downBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downBackdropRef.current && e.target === e.currentTarget) onClose();
        downBackdropRef.current = false;
      }}
    >
      <div className="elz-det-bg" aria-hidden="true" />

      <div
        ref={boxRef}
        className={`elz-det-box ${SIZE_CLASSES[size]}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border-line px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {HeaderIcon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <HeaderIcon className="h-4.5 w-4.5" />
              </span>
            )}
            <div className="min-w-0 elz-selectable">
              <h2 className="text-base font-bold text-fg-primary truncate">{view.title}</h2>
              {view.subtitle && <p className="text-xs text-fg-muted mt-0.5 truncate">{view.subtitle}</p>}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border-line bg-bg-subtle/60 hover:bg-bg-subtle p-1.5 text-fg-muted hover:text-fg-primary transition-colors cursor-pointer active:scale-95 shrink-0"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-4 min-h-0 elz-selectable">
          {view.children}
        </div>

        {view.footer && (
          <div className="border-t border-border-line bg-bg-subtle/50 px-5 py-3 flex items-center justify-end gap-2 shrink-0 flex-wrap">
            {view.footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
