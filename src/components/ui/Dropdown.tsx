import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useOverlayBackClose } from '@/hooks/useOverlayBackClose';

export interface DropdownOption {
  value: string;
  label: string;
  group?: string;
  disabled?: boolean;
}

export interface DropdownProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  /** "auto" = tampilkan kotak cari bila opsi > 7. */
  searchable?: boolean | 'auto';
  size?: 'sm' | 'md';
  ariaLabel?: string;
  title?: string;
  className?: string;
}

const SEARCH_THRESHOLD = 7;

function isTouchDevice(): boolean {
  try {
    return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * Custom Portal Dropdown 60fps (adaptasi OsisDropdown ke Clean Modern SaaS):
 * - Auto-flip ke atas bila dekat tepi bawah layar
 * - Auto-search bila opsi > 7 + dukungan grup + keyboard nav
 * - Animasi directional pop GPU (0.13s) + tutup via tombol Back HP
 */
export function Dropdown({
  id,
  value,
  onChange,
  options,
  placeholder = '— Pilih —',
  disabled = false,
  searchable = 'auto',
  size = 'md',
  ariaLabel,
  title,
  className = '',
}: DropdownProps) {
  const [open, setOpen] = React.useState(false);
  useOverlayBackClose(open, () => setOpen(false));
  const [rendered, setRendered] = React.useState(false);
  const [shown, setShown] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlightIdx, setHighlightIdx] = React.useState(-1);
  const [pos, setPos] = React.useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight?: number;
    flipped: boolean;
  } | null>(null);

  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  const showSearch =
    searchable === true || (searchable === 'auto' && options.length > SEARCH_THRESHOLD);

  const activeOption = React.useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value],
  );

  const displayLabel = activeOption?.label || placeholder;

  const filteredOptions = React.useMemo(() => {
    const kw = query.trim().toLowerCase();
    if (!kw) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(kw) || (o.group && o.group.toLowerCase().includes(kw)),
    );
  }, [options, query]);

  const computePosition = React.useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 168), vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const maxCap = vw <= 480 ? 224 : 268;
    const estHeight = Math.min(
      maxCap,
      Math.max(110, options.length * 38 + (showSearch ? 44 : 14)),
    );
    const flipped = spaceBelow < estHeight + 8 && spaceAbove > spaceBelow;

    if (flipped) {
      setPos({
        left,
        width,
        bottom: vh - rect.top + 6,
        maxHeight: Math.min(maxCap, Math.max(110, spaceAbove - 10)),
        flipped: true,
      });
    } else {
      setPos({
        left,
        width,
        top: rect.bottom + 6,
        maxHeight: Math.min(maxCap, Math.max(110, spaceBelow - 10)),
        flipped: false,
      });
    }
  }, [options.length, showSearch]);

  const closeMenu = React.useCallback((restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    setHighlightIdx(-1);
    if (restoreFocus) {
      window.setTimeout(() => {
        triggerRef.current?.focus({ preventScroll: true });
      }, 0);
    }
  }, []);

  const openMenu = React.useCallback(() => {
    if (disabled) return;
    computePosition();
    setQuery('');
    const curIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightIdx(curIdx >= 0 ? curIdx : 0);
    setRendered(true);
    setOpen(true);
  }, [disabled, computePosition, options, value]);

  React.useEffect(() => {
    if (open) return;
    setShown(false);
    const t = window.setTimeout(() => setRendered(false), 140);
    return () => window.clearTimeout(t);
  }, [open]);

  React.useLayoutEffect(() => {
    if (!rendered || !open) return;
    if (menuRef.current) void menuRef.current.getBoundingClientRect();
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [rendered, open]);

  React.useEffect(() => {
    if (!open || !rendered) return;
    computePosition();

    const raf = requestAnimationFrame(() => {
      const selectedEl = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
      if (showSearch && !isTouchDevice()) {
        searchRef.current?.focus({ preventScroll: true });
      }
    });

    const onScrollOrResize = (e: Event) => {
      if (
        e.type === 'scroll' &&
        menuRef.current &&
        e.target instanceof Node &&
        menuRef.current.contains(e.target)
      ) {
        return;
      }
      computePosition();
    };

    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && (triggerRef.current?.contains(target) || menuRef.current?.contains(target))) {
        return;
      }
      closeMenu(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIdx((prev) => {
          if (filteredOptions.length === 0) return -1;
          let next = prev;
          for (let step = 0; step < filteredOptions.length; step++) {
            next = (next + 1) % filteredOptions.length;
            if (!filteredOptions[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIdx((prev) => {
          if (filteredOptions.length === 0) return -1;
          let next = prev < 0 ? 0 : prev;
          for (let step = 0; step < filteredOptions.length; step++) {
            next = (next - 1 + filteredOptions.length) % filteredOptions.length;
            if (!filteredOptions[next]?.disabled) return next;
          }
          return prev;
        });
      } else if (e.key === 'Enter') {
        if (highlightIdx >= 0 && filteredOptions[highlightIdx]) {
          const picked = filteredOptions[highlightIdx];
          if (!picked.disabled) {
            e.preventDefault();
            e.stopPropagation();
            onChange(picked.value);
            closeMenu(true);
          }
        }
      }
    };

    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    document.addEventListener('pointerdown', onPointerDownOutside, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('pointerdown', onPointerDownOutside, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [
    open,
    rendered,
    computePosition,
    closeMenu,
    filteredOptions,
    highlightIdx,
    onChange,
    showSearch,
  ]);

  let lastGroup: string | null = null;

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title || displayLabel}
        onClick={(e) => {
          e.stopPropagation();
          if (open) closeMenu(false);
          else openMenu();
        }}
        className={`w-full inline-flex items-center justify-between rounded-xl border bg-bg-surface text-left font-semibold text-fg-primary transition-colors cursor-pointer disabled:opacity-50 ${
          open
            ? 'border-accent ring-1 ring-accent/30'
            : 'border-border-line hover:border-border-strong hover:bg-bg-subtle/60'
        } ${size === 'sm' ? 'gap-1 px-2 py-1.5 text-xs' : 'gap-2 px-3.5 py-2.5 text-sm'}`}
      >
        <span className={`truncate ${!activeOption ? 'text-fg-muted font-medium' : ''}`}>
          {displayLabel}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-fg-muted shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {rendered &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            data-elz-dd-portal={open ? 'open' : 'closing'}
            style={{
              position: 'fixed',
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              top: pos.top !== undefined ? `${pos.top}px` : undefined,
              bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
              maxHeight: pos.maxHeight ? `${pos.maxHeight}px` : undefined,
            }}
            className={`elz-dd-portal ${pos.flipped ? 'is-flipped' : ''} ${shown ? 'is-shown' : ''}`}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {showSearch && (
              <div className="flex items-center gap-2 border-b border-border-line bg-bg-canvas px-2.5 py-2 shrink-0">
                <Search className="h-3.5 w-3.5 text-fg-muted shrink-0" />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari..."
                  aria-label="Cari pilihan"
                  autoComplete="off"
                  className="w-full min-w-0 bg-transparent text-xs text-fg-primary placeholder:text-fg-muted focus:outline-none"
                />
              </div>
            )}

            <div ref={listRef} className="overflow-y-auto p-1.5 space-y-0.5">
              {filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-xs text-fg-muted">
                  {options.length ? 'Tidak cocok.' : 'Belum ada pilihan.'}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const grp = (opt.group || '').trim();
                  const showGrp = Boolean(grp) && grp !== lastGroup;
                  lastGroup = grp || lastGroup;
                  const selected = opt.value === value;
                  const highlighted = idx === highlightIdx;

                  return (
                    <React.Fragment key={`${opt.value}-${idx}`}>
                      {showGrp && (
                        <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-fg-muted">
                          {grp}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onClick={() => {
                          if (opt.disabled) return;
                          onChange(opt.value);
                          closeMenu(true);
                        }}
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-left transition-colors cursor-pointer disabled:opacity-45 ${
                          selected
                            ? 'bg-accent-soft text-accent font-semibold'
                            : highlighted
                              ? 'bg-bg-subtle text-fg-primary font-medium'
                              : 'text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary font-medium'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
