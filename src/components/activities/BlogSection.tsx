import { useEffect, useState } from 'react';
import { ActivitiesList } from './ActivitiesList';
import { useT } from '@/i18n';

const OPEN_KEY = 'newsOpen';

/** University news under the plan: one line until opened (the plan is what people come for). */
export const BlogSection: React.FC<{ bare?: boolean }> = ({ bare = false }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(localStorage.getItem(OPEN_KEY) === 'true'); }, []);
  const toggle = () => setOpen(value => { localStorage.setItem(OPEN_KEY, String(!value)); return !value; });
  return (
    <section className={bare ? '' : 'glass-card overflow-hidden'}>
      <button type="button" onClick={toggle} aria-expanded={open} className="fold-row">
        <span className="text-sm font-semibold text-ink">{t('activities.title')}</span>
        <span className="text-xs text-ink-muted">{open ? t('notes.showLess') : t('notes.showMore')}</span>
      </button>
      {open && (
        <div className="px-4 sm:px-5 pb-4">
          <ActivitiesList autoRefresh={true} />
        </div>
      )}
    </section>
  );
};
