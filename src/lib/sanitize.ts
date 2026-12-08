import DOMPurify from 'dompurify';
import katex from 'katex';

/**
 * Render ekspresi matematika LaTeX ($$...$$ untuk blok, $...$ untuk sebaris)
 * di luar blok <pre> / <code>, kemudian sanitasi HTML menggunakan DOMPurify.
 */
export function renderRichHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  // Pisahkan bagian <pre>...</pre> dan <code>...</code> agar simbol $ di dalam kode program (mis. PHP $nama) tidak ter-render jadi rumus matematika!
  const codePlaceholders: string[] = [];
  const protectedHtml = rawHtml.replace(/<(pre|code)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const token = `@@CODE_BLOCK_${codePlaceholders.length}@@`;
    codePlaceholders.push(match);
    return token;
  });

  // Render blok rumus $$...$$
  let withMath = protectedHtml.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    try {
      const cleanExpr = decodeBasicEntities(expr.trim());
      return `<div class="math-display">${katex.renderToString(cleanExpr, {
        displayMode: true,
        throwOnError: false,
      })}</div>`;
    } catch {
      return `<code>$$${expr}$$</code>`;
    }
  });

  // Render rumus sebaris $...$ (hindari angka uang seperti $100 dengan memastikan tidak diawali spasi & tidak diikuti spasi)
  withMath = withMath.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (full, expr: string) => {
    if (/^\d+([.,]\d+)?$/.test(expr.trim())) return full;
    try {
      const cleanExpr = decodeBasicEntities(expr.trim());
      return katex.renderToString(cleanExpr, {
        displayMode: false,
        throwOnError: false,
      });
    } catch {
      return full;
    }
  });

  // Kembalikan blok kode yang dilindungi
  const restored = withMath.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idxStr: string) => {
    return codePlaceholders[Number(idxStr)] || '';
  });

  return DOMPurify.sanitize(restored, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    ADD_ATTR: ['target', 'rel', 'data-lang', 'class', 'style', 'aria-hidden'],
  });
}

function decodeBasicEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function stripHtmlToExcerpt(html: string, maxLen = 140): string {
  if (!html) return '';
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).trimEnd() + '…';
}
