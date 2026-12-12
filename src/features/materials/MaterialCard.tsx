import { Link } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  ChevronRight,
  Clock,
  ExternalLink,
  Paperclip,
  Pin,
} from 'lucide-react';
import { formatRelativeWibTime, formatWibDateTime } from '@/lib/time-wib';
import { stripHtmlToExcerpt } from '@/lib/sanitize';
import { getSubjectIcon } from '@/lib/icons';
import { useTheme } from '@/features/personalization/ThemeContext';
import { MediaAttachmentStrip } from '@/components/media/MediaLightbox';
import type { Material, Subject } from '@/types/database';

interface MaterialCardProps {
  material: Material;
  subject?: Subject;
  showSubjectBadge?: boolean;
  onOpenDetail: () => void;
}

export function MaterialCard({
  material,
  subject,
  showSubjectBadge = true,
  onOpenDetail,
}: MaterialCardProps) {
  const { t, prefs } = useTheme();
  const isId = prefs.locale === 'id';

  const SubjIcon = getSubjectIcon(subject?.icon);
  const excerpt = material.summary || stripHtmlToExcerpt(material.content_html, 160);
  const relativeTime = formatRelativeWibTime(material.created_at, prefs.locale);
  const exactTime = formatWibDateTime(material.created_at, prefs.locale);

  const externalLinks = material.external_links || [];
  const visibleLinks = externalLinks.slice(0, 2);
  const extraLinksCount = Math.max(0, externalLinks.length - visibleLinks.length);

  const railStyle = subject?.color ? { backgroundColor: subject.color } : undefined;
  const railClass = subject?.color ? '' : 'bg-accent';

  return (
    <article
      onClick={onOpenDetail}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-bg-surface p-4 sm:p-5 shadow-2xs cursor-pointer elz-card-hover ${
        material.is_pinned
          ? 'border-border-strong hover:border-accent/55 hover:shadow-sm'
          : 'border-border-line hover:border-border-strong hover:shadow-sm'
      }`}
    >
      {/* Colored Left Accent Rail */}
      <span
        className={`absolute left-0 top-0 bottom-0 w-1 ${railClass}`}
        style={railStyle}
      />

      {/* Top Content Area */}
      <div className="pl-2 space-y-3">
        {/* Row 1: Subject / Chapter / Pin Badges + Relative Time */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {showSubjectBadge && subject && (
              <Link
                to={`/mapel/${subject.slug}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold hover:opacity-85 transition-opacity max-w-full"
                style={{
                  backgroundColor: `${subject.color}18`,
                  color: subject.color,
                }}
              >
                <SubjIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">{subject.name}</span>
              </Link>
            )}

            {material.chapter ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-secondary max-w-full">
                <BookMarked className="h-3 w-3 text-fg-muted shrink-0" />
                <span className="truncate">{material.chapter}</span>
              </span>
            ) : (
              !showSubjectBadge && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-fg-secondary">
                  <BookOpen className="h-3 w-3 text-fg-muted shrink-0" />
                  <span>{isId ? 'Materi' : 'Material'}</span>
                </span>
              )
            )}

            {material.is_pinned && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[11px] font-semibold">
                <Pin className="h-3 w-3 shrink-0" />
                <span>{isId ? 'Dipin' : 'Pinned'}</span>
              </span>
            )}
          </div>

          {relativeTime && (
            <span className="rounded-lg bg-bg-subtle px-2 py-0.5 text-[10px] font-semibold text-fg-secondary shrink-0">
              {relativeTime}
            </span>
          )}
        </div>

        {/* Row 2: Title & Excerpt */}
        <div>
          <h2 className="text-[15px] sm:text-base font-bold leading-snug tracking-[-0.01em] line-clamp-2 text-fg-primary group-hover:text-accent transition-colors">
            {material.title}
          </h2>
          {excerpt && (
            <p className="text-xs sm:text-[13px] text-fg-secondary mt-1.5 line-clamp-3 leading-relaxed">
              {excerpt}
            </p>
          )}
        </div>

        {/* Row 3: External Reference Links Preview */}
        {visibleLinks.length > 0 && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center gap-1.5"
          >
            {visibleLinks.map((lnk, idx) => (
              <a
                key={`${lnk.url}-${idx}`}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-accent/25 bg-accent-soft/45 hover:bg-accent-soft/80 px-2.5 py-1 text-[11px] font-semibold text-accent transition-colors max-w-full"
              >
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-44">{lnk.label}</span>
              </a>
            ))}
            {extraLinksCount > 0 && (
              <button
                type="button"
                onClick={onOpenDetail}
                className="rounded-xl border border-border-line bg-bg-subtle px-2 py-1 text-[11px] font-semibold text-fg-secondary hover:text-fg-primary cursor-pointer"
              >
                +{extraLinksCount} {isId ? 'tautan' : 'links'}
              </button>
            )}
          </div>
        )}

        {/* Row 4: Inline Compact Media Preview */}
        {material.attachments?.length > 0 && (
          <div onClick={(e) => e.stopPropagation()}>
            <MediaAttachmentStrip attachments={material.attachments} compact />
          </div>
        )}
      </div>

      {/* Bottom Footer Area */}
      <div className="pl-2 pt-3 mt-4 border-t border-border-line/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-[11px] text-fg-muted min-w-0">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium tabular-nums truncate">
            <Clock className="h-3 w-3 shrink-0 opacity-80" />
            <span className="truncate">{exactTime}</span>
          </span>

          {material.attachments?.length > 0 && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Paperclip className="h-3 w-3" />
              <span>{material.attachments.length}</span>
            </span>
          )}

          {externalLinks.length > 0 && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <ExternalLink className="h-3 w-3" />
              <span>{externalLinks.length}</span>
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-accent shrink-0">
          <span>{t('read_more')}</span>
          <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
        </span>
      </div>
    </article>
  );
}
