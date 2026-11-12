'use client';

import { useT } from '@/i18n';

interface CurrentLessonInfoProps {
  currentTimeSlot: string | null;
  nextTimeSlot: string | null;
}

/** "Now" and "Next" in one compact card; nothing when neither is known. */
export const CurrentLessonInfo: React.FC<CurrentLessonInfoProps> = ({ currentTimeSlot, nextTimeSlot }) => {
  const t = useT();
  if (!currentTimeSlot && !nextTimeSlot) return null;
  const first = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2).join(' · ');
  return (
    <div className="px-4 sm:px-5 py-2.5 text-sm space-y-1 border-b border-gray-100">
      {currentTimeSlot && (
        <div className="flex gap-2 items-baseline">
          <span className="lesson-now-badge">{t('lesson.now')}</span>
          <span className="font-medium text-ink">{first(currentTimeSlot)}</span>
        </div>
      )}
      {nextTimeSlot && (
        <div className="flex gap-2 items-baseline">
          <span className="lesson-next-badge">{t('lesson.upNext')}</span>
          <span className="text-ink">{nextTimeSlot}</span>
        </div>
      )}
    </div>
  );
};
