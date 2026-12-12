import * as React from 'react';

interface SegmentedGliderProps {
  /** Ref elemen kontainer yang menampung tombol-tombol tab. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Nilai unik tab yang sedang aktif (cocok dengan atribut `data-tab-key`). */
  activeKey: string | number;
  /** Kelas styling pil indikator (warna latar, radius, border, bayangan). */
  className?: string;
}

/**
 * Sliding tab indicator 100% GPU (translate3d + width via useLayoutEffect)
 * Pengganti Framer layoutId tanpa layout thrashing JS.
 */
export function SegmentedGlider({
  containerRef,
  activeKey,
  className = 'rounded-lg bg-bg-surface border border-border-line shadow-2xs',
}: SegmentedGliderProps) {
  const pillRef = React.useRef<HTMLSpanElement>(null);
  const readyRef = React.useRef(false);

  const sync = React.useCallback(
    (animate: boolean) => {
      const wrap = containerRef.current;
      const pill = pillRef.current;
      if (!wrap || !pill) return;

      const target = wrap.querySelector<HTMLElement>(`[data-tab-key="${String(activeKey)}"]`);
      if (!target || target.offsetWidth <= 0) {
        pill.style.opacity = '0';
        return;
      }

      const left = target.offsetLeft;
      const top = target.offsetTop;
      const width = target.offsetWidth;
      const height = target.offsetHeight;

      if (!animate) {
        pill.style.transition = 'none';
      }

      pill.style.width = `${width}px`;
      pill.style.height = `${height}px`;
      pill.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      pill.style.opacity = '1';

      if (!animate) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }

      readyRef.current = true;
    },
    [containerRef, activeKey],
  );

  React.useLayoutEffect(() => {
    sync(readyRef.current);
  }, [sync]);

  React.useEffect(() => {
    const wrap = containerRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => sync(false));
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [containerRef, sync]);

  return (
    <span
      ref={pillRef}
      aria-hidden="true"
      className={`pointer-events-none absolute top-0 left-0 opacity-0 will-change-transform transition-[transform,width,height,opacity] duration-250 ease-[cubic-bezier(0.22,1.15,0.36,1)] ${className}`}
    />
  );
}
