'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PlanNotes as PlanNotesData } from '@/types/schedule';
import { LOCALES, useLanguage } from '@/i18n';

interface UpcomingExam {
  date: string;
  time_label: string | null;
  subject: string;
  room: string | null;
  form: { kinds: string[]; retake: boolean };
}

interface PlanNotesProps {
  notes?: PlanNotesData | null;
  planId?: string;
  groups?: string[];
}

const INFO_OPEN_KEY = 'planInfoOpen';

// Exams of the current semester (from the plan's Excel) plus, when this year's
// timetable is published, the nearest dates; extra information collapsed below
export const PlanNotes: React.FC<PlanNotesProps> = ({ notes, planId, groups = [] }) => {
  const { lang, t } = useLanguage();
  const [upcoming, setUpcoming] = useState<UpcomingExam[]>([]);
  const [infoOpen, setInfoOpen] = useState(false);
  const groupsKey = groups.join(',');

  useEffect(() => {
    try { setInfoOpen(localStorage.getItem(INFO_OPEN_KEY) === '1'); } catch { /* storage unavailable */ }
  }, []);

  useEffect(() => {
    setUpcoming([]);
    if (!planId) return;
    const params = new URLSearchParams({ plan: planId });
    if (groupsKey) params.set('groups', groupsKey);
    fetch(`/api/exams?${params.toString()}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        // Last year's timetable concerns last year's courses – only show dates
        // here once the current one is published
        if (!d?.available || !d.is_current_year) return;
        const today = d.today || new Date().toISOString().slice(0, 10);
        setUpcoming((d.entries as UpcomingExam[]).filter(e => e.date >= today).slice(0, 3));
      })
      .catch(() => {});
  }, [planId, groupsKey]);

  const toggleInfo = () => {
    setInfoOpen(open => {
      try { localStorage.setItem(INFO_OPEN_KEY, open ? '0' : '1'); } catch { /* storage unavailable */ }
      return !open;
    });
  };

  const subjects = notes?.exams ?? [];
  const info = notes?.info ?? [];
  const infoItems = info.reduce((n, block) => n + block.items.length, 0);
  const infoShort = infoItems <= 4; // a couple of lines are simply shown, a long list folds
  const infoBody = (
    <div className="px-4 sm:px-5 pb-4 space-y-3">
      {info.map((block, idx) => (
        <div key={idx}>
          {block.title && <div className="text-xs text-ink-muted mb-1">{block.title}</div>}
          <ul className="space-y-1">
            {block.items.map((item, i) => (
              <li key={i} className="text-sm text-ink leading-relaxed">{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Exams: short, so always in view */}
      <section className="px-4 sm:px-5 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">{t('notes.exams')}</h3>
          <Link href="/egzaminy" className="shrink-0 text-xs text-ink-muted hover:text-ink underline underline-offset-2">
            {t('exams.fullTimetable')}
          </Link>
        </div>

        {subjects.length > 0 ? (
          <div className="mt-2 space-y-1">
            {subjects.map((exam, idx) => (
              <p key={idx} className="text-sm text-ink leading-relaxed">
                {exam.scope && <span className="text-ink-muted">{exam.scope}: </span>}
                {exam.subjects.join(' · ')}
              </p>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">{t('exams.noSubjects')}</p>
        )}

        {upcoming.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {upcoming.map((e, i) => (
              <li key={i} className="text-sm text-ink flex gap-3">
                <span className="font-semibold w-14 shrink-0 tabular-nums">
                  {new Date(`${e.date}T12:00:00`).toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'short' })}
                </span>
                <span className="min-w-0">
                  {e.subject}
                  <span className="text-ink-muted">{e.time_label && ` · ${e.time_label}`}{e.room && ` · ${e.room}`}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {info.length > 0 && (infoShort ? (
        <section>
          <h3 className="px-4 sm:px-5 pt-4 pb-2 text-sm font-semibold text-ink">{t('notes.info')}</h3>
          {infoBody}
        </section>
      ) : (
        <section>
          <button type="button" onClick={toggleInfo} aria-expanded={infoOpen} className="fold-row">
            <span className="text-sm font-semibold text-ink">{t('notes.info')}</span>
            <span className={`chevron ${infoOpen ? 'open' : ''}`} aria-hidden="true" />
          </button>
          {infoOpen && infoBody}
        </section>
      ))}
    </>
  );
};
