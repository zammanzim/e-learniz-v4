import { useRef, useState } from 'react';
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  Sigma,
  SquarePen,
} from 'lucide-react';
import { RichContentRenderer } from './RichContentRenderer';
import { Button } from '@/components/ui/Primitives';

interface RichContentEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minRows?: number;
}

const CODE_LANGUAGES = [
  { key: 'html', label: 'HTML' },
  { key: 'css', label: 'CSS' },
  { key: 'javascript', label: 'JavaScript' },
  { key: 'typescript', label: 'TypeScript' },
  { key: 'php', label: 'PHP' },
  { key: 'sql', label: 'SQL' },
  { key: 'python', label: 'Python' },
  { key: 'bash', label: 'Terminal / Bash' },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Mengonversi teks/markup ringan yang diketik di editor ke HTML bersih,
 * sambil tetap mendukung tag HTML eksplisit, blok kode <pre><code data-lang="...">,
 * serta rumus matematika LaTeX ($...$ dan $$...$$).
 */
export function normalizeEditorContentToHtml(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  // Jika sudah berbentuk HTML terstruktur, kembalikan langsung
  if (/<(p|h2|h3|ul|ol|blockquote|pre|div)\b/i.test(trimmed)) {
    return trimmed;
  }
  return trimmed
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

export function RichContentEditor({
  value,
  onChange,
  placeholder = 'Tulis materi, instruksi, blok kode, atau rumus matematika (mis. $x^2 + y^2 = r^2$)...',
  minRows = 6,
}: RichContentEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [codeDrawerOpen, setCodeDrawerOpen] = useState(false);
  const [codeLang, setCodeLang] = useState('html');
  const [codeSnippet, setCodeSnippet] = useState('');

  function wrapSelection(before: string, after: string, defaultText = 'teks') {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || defaultText;
    const updated = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(updated);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  function handleInsertLink() {
    const url = window.prompt('Masukkan URL tautan (contoh: https://...):', 'https://');
    if (!url || url === 'https://') return;
    wrapSelection(`<a href="${url.trim()}" target="_blank" rel="noopener noreferrer">`, '</a>', 'Buka Tautan');
  }

  function handleInsertCodeBlock() {
    if (!codeSnippet.trim()) return;
    const block = `\n<pre data-lang="${codeLang}"><code data-lang="${codeLang}">${escapeHtml(
      codeSnippet.replace(/^\n+|\n+$/g, ''),
    )}</code></pre>\n`;
    onChange((value ? value.trimEnd() + '\n' : '') + block);
    setCodeSnippet('');
    setCodeDrawerOpen(false);
  }

  return (
    <div className="rounded-xl border border-border-line bg-bg-canvas overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border-line bg-bg-subtle/60 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('<h2>', '</h2>', 'Subjudul Bagian')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Subjudul (H2)"
          >
            <Heading2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('<strong>', '</strong>', 'teks tebal')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Tebal (Bold)"
          >
            <Bold className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('<em>', '</em>', 'teks miring')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Miring (Italic)"
          >
            <Italic className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('<code>', '</code>', 'kode')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Kode Sebaris"
          >
            <Code2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('\n<ul>\n  <li>', '</li>\n</ul>\n', 'Poin materi')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Daftar Poin"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('\n<ol>\n  <li>', '</li>\n</ol>\n', 'Langkah pertama')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Daftar Bernomor"
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('\n<blockquote>', '</blockquote>\n', 'Catatan penting...')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Kutipan / Catatan"
          >
            <Quote className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={handleInsertLink}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Sisipkan Link"
          >
            <LinkIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => wrapSelection('$$', '$$', '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}')}
            className="rounded-lg p-1.5 text-fg-secondary hover:bg-bg-surface hover:text-fg-primary disabled:opacity-40 cursor-pointer"
            title="Sisipkan Rumus Matematika (KaTeX)"
          >
            <Sigma className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => setCodeDrawerOpen((v) => !v)}
            className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
              codeDrawerOpen
                ? 'bg-accent text-accent-fg'
                : 'text-fg-secondary hover:bg-bg-surface hover:text-fg-primary'
            }`}
          >
            + Blok Kode
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreviewMode((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-line bg-bg-surface px-2.5 py-1 text-xs font-medium text-fg-primary hover:bg-bg-subtle cursor-pointer"
        >
          {previewMode ? (
            <>
              <SquarePen className="h-3.5 w-3.5 text-accent" />
              Edit
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5 text-accent" />
              Pratinjau
            </>
          )}
        </button>
      </div>

      {/* Panel Sisip Blok Kode */}
      {codeDrawerOpen && !previewMode && (
        <div className="border-b border-border-line bg-bg-subtle/40 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-fg-primary">Sisipkan Blok Kode Program</span>
            <select
              value={codeLang}
              onChange={(e) => setCodeLang(e.target.value)}
              className="rounded-lg border border-border-line bg-bg-surface px-2.5 py-1 text-xs text-fg-primary"
            >
              {CODE_LANGUAGES.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={4}
            value={codeSnippet}
            onChange={(e) => setCodeSnippet(e.target.value)}
            placeholder="Tempelkan kode HTML / CSS / JS / PHP / SQL di sini (otomatis aman tanpa perlu escape manual)..."
            className="w-full rounded-lg border border-border-line bg-zinc-950 text-zinc-100 font-mono text-xs p-2.5 focus:border-accent focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => setCodeDrawerOpen(false)}>
              Tutup
            </Button>
            <Button type="button" size="xs" onClick={handleInsertCodeBlock}>
              Masukkan ke Konten
            </Button>
          </div>
        </div>
      )}

      {/* Body Editor vs Preview */}
      {previewMode ? (
        <div className="p-4 min-h-36 bg-bg-surface">
          {value.trim() ? (
            <RichContentRenderer html={normalizeEditorContentToHtml(value)} />
          ) : (
            <p className="text-xs text-fg-muted italic">Belum ada isi untuk ditampilkan.</p>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          rows={minRows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-bg-canvas p-3.5 text-sm text-fg-primary placeholder:text-fg-muted focus:outline-none resize-y font-sans leading-relaxed"
        />
      )}
    </div>
  );
}
