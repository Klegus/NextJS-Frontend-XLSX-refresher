import { useState } from 'react';
import { Activity } from '@/types/schedule';
import { useLanguage } from '@/i18n';
import { formatRelativeDate, parseServerDate } from '@/i18n/format';
import { sanitizeHtml } from '@/lib/sanitize';
import { Icon } from '@/components/ui/Icon';

interface ActivityCardProps {
  activity: Activity;
  isNew?: boolean;
  onRead?: (id: string) => void;
}

/** Posts that are only a picture come from Moodle titled "Obraz" - name them after the
 * picture's file ("Schemat składania wniosku pobytowego.png"), or generically. */
export const activityTitle = (activity: Activity, fallback: string): string => {
  const title = (activity.title || '').trim();
  if (title && !/^(obraz|image|grafika)$/i.test(title)) return title;
  const images = (activity as { images?: { src?: string }[] }).images;
  const src = Array.isArray(images) ? images[0]?.src : undefined;
  if (src) {
    try {
      const file = decodeURIComponent(src.split('/').pop() || '').replace(/\.[a-z0-9]{2,5}$/i, '');
      const name = file.replace(/\([^)]*\)/g, ' ').replace(/[_-]+/g, ' ').replace(/\s+\d+$/g, '').replace(/\s+/g, ' ').trim();
      if (name.length >= 6 && /[a-ząćęłńóśźż]{4}/i.test(name)) return name.charAt(0).toUpperCase() + name.slice(1);
    } catch { /* malformed URL - generic name below */ }
  }
  return fallback;
};

/** One news item as a plain row: title and date; text posts open in place, files and
 * folders open on PUW. A dot marks what is new. */
export const ActivityCard: React.FC<ActivityCardProps> = ({ activity, isNew = false, onRead }) => {
  const { t, lang } = useLanguage();
  const [isExpanded, setIsExpanded] = useState(false);
  const opensInPlace = activity.type === 'page' || activity.type === 'label';
  const markRead = () => { if (isNew && onRead) onRead(activity.id); };

  const rowContent = (
    <>
      <span className={`news-dot ${isNew ? 'is-new' : ''}`} aria-hidden="true" />
      <span className="relative min-w-0 flex-grow text-sm text-ink truncate">
        {activityTitle(activity, t('activities.picture'))}
        {isNew && <span className="sr-only"> ({t('activities.new')})</span>}
      </span>
      <span className="shrink-0 text-xs text-ink-muted tabular-nums">
        {formatRelativeDate(parseServerDate(activity.created_at), lang)}
      </span>
      {opensInPlace
        ? <span className={`chevron ${isExpanded ? 'open' : ''}`} aria-hidden="true" />
        : <span className="shrink-0 text-ink-muted"><Icon name="external" size={14} /></span>}
    </>
  );

  return (
    <div onMouseEnter={markRead}>
      {opensInPlace ? (
        <button type="button" className="news-row" aria-expanded={isExpanded}
          onClick={() => { markRead(); setIsExpanded(open => !open); }}>
          {rowContent}
        </button>
      ) : (
        <a className="news-row" href={activity.url} target="_blank" rel="noopener noreferrer" onClick={markRead}>
          {rowContent}
        </a>
      )}
      {opensInPlace && isExpanded && (
        <div className="pl-[18px] pr-1 pb-4">
          <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: sanitizeHtml(activity.content) }} />
          {activity.images && activity.images.length > 0 && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              {activity.images.map((img, index) => (
                <img key={index} src={img.src} alt={img.alt} className="max-w-full h-auto rounded-lg" />
              ))}
            </div>
          )}
          {activity.url && (
            <a href={activity.url} target="_blank" rel="noopener noreferrer"
              className="inline-block mt-3 text-xs text-ink-muted underline underline-offset-2 hover:text-ink">
              {t('activities.goToResource')}
            </a>
          )}
        </div>
      )}
    </div>
  );
};
