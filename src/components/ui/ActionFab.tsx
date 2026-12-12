import * as React from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, X, type LucideIcon } from 'lucide-react';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';

const OVERLAY_OPEN_SEL =
  '.elz-sheet.open, .elz-det-modal.open, .elz-lightbox.open, [data-elz-dd-portal="open"]';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable || Boolean(target.closest('[contenteditable="true"]'));
}

export interface ActionFabItem {
  id?: string;
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  to?: string;
  primary?: boolean;
  hidden?: boolean;
}

interface ActionFabProps {
  actions: ActionFabItem[];
  multiLabel?: string;
}

/**
 * Smart Floating Action Button + Speed-Dial (adaptasi OsisFab ke Clean Modern SaaS):
 * - 0 aksi -> otomatis sembunyi
 * - 1 aksi -> tombol utama langsung eksekusi (shortcut Ctrl+Enter)
 * - >1 aksi -> speed-dial dengan staggered entrance + shortcut 1-9 & tombol Back HP
 */
export function ActionFab({ actions, multiLabel = 'Aksi Cepat' }: ActionFabProps) {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);

  const activeItems = React.useMemo(() => {
    const visible = actions.filter((a) => !a.hidden);
    return [...visible].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
  }, [actions]);

  const executeAction = React.useCallback(
    (item: ActionFabItem) => {
      setOpen(false);
      if (item.to) {
        navigate(item.to);
        return;
      }
      item.onClick?.();
    },
    [navigate],
  );

  React.useEffect(() => {
    if (activeItems.length <= 1 && open) setOpen(false);
  }, [activeItems.length, open]);

  useOverlayBackClose(open, () => setOpen(false));

  // Global Ctrl+Enter
  React.useEffect(() => {
    if (activeItems.length === 0) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (document.querySelector(OVERLAY_OPEN_SEL)) return;
      if (isTypingTarget(e.target)) return;

      e.preventDefault();
      e.stopPropagation();

      if (activeItems.length === 1) {
        executeAction(activeItems[0]);
      } else {
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [activeItems, executeAction]);

  // Esc & 1-9 saat Speed-Dial terbuka
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (/^[1-9]$/.test(e.key)) {
        const num = parseInt(e.key, 10);
        const targetIdx = activeItems.length - num;
        if (targetIdx >= 0 && targetIdx < activeItems.length) {
          e.preventDefault();
          e.stopPropagation();
          executeAction(activeItems[targetIdx]);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, activeItems, executeAction]);

  if (activeItems.length === 0) return null;

  if (activeItems.length === 1) {
    const item = activeItems[0];
    const Icon = item.icon;
    const content = (
      <>
        <span className="elz-fab-ico">
          <Icon className="h-4.5 w-4.5" />
        </span>
        <span className="elz-fab-lbl">{item.label}</span>
      </>
    );

    return createPortal(
      <div className="elz-fab">
        {item.to ? (
          <Link
            to={item.to}
            title={`${item.label} (Ctrl+Enter)`}
            aria-label={item.label}
            className="elz-fab-main"
          >
            {content}
          </Link>
        ) : (
          <button
            type="button"
            onClick={item.onClick}
            title={`${item.label} (Ctrl+Enter)`}
            aria-label={item.label}
            className="elz-fab-main"
          >
            {content}
          </button>
        )}
      </div>,
      document.body,
    );
  }

  const MainIcon = open ? X : Plus;
  const mainLabel = open ? 'Tutup' : multiLabel;

  return createPortal(
    <>
      <div
        className={`elz-fab-bg ${open ? 'open' : ''}`}
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <div className={`elz-fab ${open ? 'open' : ''}`}>
        <div className="elz-fab-menu" role="menu" aria-hidden={!open}>
          {activeItems.map((it, idx) => {
            const ItemIcon = it.icon;
            const shortcutNum = activeItems.length - idx;
            const style: React.CSSProperties = {
              transitionDelay: open ? `${(idx * 0.028).toFixed(3)}s` : '0s',
            };
            const inner = (
              <>
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full shrink-0 ${
                    it.primary
                      ? 'bg-accent text-accent-fg'
                      : 'bg-accent-soft text-accent'
                  }`}
                >
                  <ItemIcon className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">{it.label}</span>
                {shortcutNum <= 9 && (
                  <kbd className="hidden sm:inline-grid place-items-center min-w-5 h-5 px-1 rounded-md border border-border-line bg-bg-subtle font-mono text-[10px] font-semibold text-fg-muted">
                    {shortcutNum}
                  </kbd>
                )}
              </>
            );

            if (it.to) {
              return (
                <Link
                  key={it.id || `${it.label}-${idx}`}
                  to={it.to}
                  role="menuitem"
                  style={style}
                  onClick={() => setOpen(false)}
                  className="elz-fab-item"
                >
                  {inner}
                </Link>
              );
            }
            return (
              <button
                key={it.id || `${it.label}-${idx}`}
                type="button"
                role="menuitem"
                style={style}
                onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}
                className="elz-fab-item"
              >
                {inner}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={`${mainLabel} (Ctrl+Enter)`}
          aria-label={mainLabel}
          aria-expanded={open}
          className="elz-fab-main"
        >
          <span className="elz-fab-ico">
            <MainIcon className="h-4.5 w-4.5" />
          </span>
          <span className="elz-fab-lbl">{mainLabel}</span>
        </button>
      </div>
    </>,
    document.body,
  );
}
