import { useEffect, useMemo, useRef } from 'react';
import { renderRichHtml } from '@/lib/sanitize';

/**
 * Merender HTML kaya (teks berformat, blok kode dengan tombol Copy, serta rumus KaTeX).
 */
export function RichContentRenderer({
  html,
  className = '',
}: {
  html: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const safeHtml = useMemo(() => renderRichHtml(html), [html]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const pres = root.querySelectorAll('pre');
    pres.forEach((pre) => {
      if (pre.dataset.enhanced === '1') return;
      pre.dataset.enhanced = '1';

      const codeEl = pre.querySelector('code');
      const lang = (codeEl?.getAttribute('data-lang') || pre.getAttribute('data-lang') || 'kode').toUpperCase();
      const rawText = codeEl?.textContent || pre.textContent || '';

      const wrapper = document.createElement('div');
      wrapper.className = 'my-3 rounded-xl overflow-hidden border border-zinc-800 bg-[#0d1117]';

      const bar = document.createElement('div');
      bar.className =
        'flex items-center justify-between px-3.5 py-1.5 bg-zinc-900 border-b border-zinc-800 text-[11px] font-mono text-zinc-400';

      const langLabel = document.createElement('span');
      langLabel.textContent = lang;

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'Salin Kode';
      copyBtn.className =
        'px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors cursor-pointer';
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(rawText);
          copyBtn.textContent = 'Tersalin ✓';
          window.setTimeout(() => {
            copyBtn.textContent = 'Salin Kode';
          }, 1800);
        } catch {
          copyBtn.textContent = 'Gagal';
        }
      };

      bar.appendChild(langLabel);
      bar.appendChild(copyBtn);

      pre.style.margin = '0';
      pre.style.border = 'none';
      pre.style.borderRadius = '0';

      pre.parentNode?.insertBefore(wrapper, pre);
      wrapper.appendChild(bar);
      wrapper.appendChild(pre);
    });
  }, [safeHtml]);

  if (!html?.trim()) return null;

  return (
    <div
      ref={containerRef}
      className={`rich-prose ${className}`}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
