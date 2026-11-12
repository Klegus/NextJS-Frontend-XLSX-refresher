'use client';
import { flushSync } from 'react-dom';

import { useState, useEffect, useMemo } from 'react';
import { MaintenancePage } from '@/components/status/MaintenancePage';
import { checkServerStatus, isMaintenanceMode as checkMaintenance } from '@/api/serverStatus';
import { SelectionControls } from '@/components/schedule/SelectionControls';
import { PlanDisplay } from '@/components/schedule/PlanDisplay';
import { BlogSection } from '@/components/activities/BlogSection';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { WeekControls } from '@/components/schedule/WeekControls';
import { CurrentLessonInfo } from '@/components/schedule/CurrentLessonInfo';
import { getWeekRange, shouldShowNextWeek } from '@/lib/utils';
import { Plan, PlanPart, SelectionState } from '@/types/schedule';
import { getPlan, getMixedPlanGroups, getPlanMetadata } from '@/lib/api';
import { mergeHTMLTables } from '@/lib/htmlMerger';
import { PlanChanges } from '@/components/schedule/PlanChanges';
import { PlanNotes } from '@/components/schedule/PlanNotes';
import { ScrollToTop } from '@/components/ui/ScrollToTop';
import { useLanguage, TKey } from '@/i18n';
import { formatShortDate, parseServerDate, timeSinceUpdate } from '@/i18n/format';

// Sheets of a plan published in parts, one source per group: "zajęcia on-line",
// "zjazd 5" or "zajęcia on-line: <group>" when a sheet brings several groups
const partSources = (parts?: PlanPart[]) => (parts || [])
  .filter(p => Object.keys(p.groups).length)
  .flatMap(p => Object.entries(p.groups).map(([g, html]) => ({
    label: Object.keys(p.groups).length > 1 ? `${p.label}: ${g}` : p.label, html, part: p,
  })));

// Plan hidden by source validation (backend 423) gets its own message.
// Zwracamy klucz tłumaczenia – dla 423 zawsze komunikat frontendu (backend zwraca tekst tylko po polsku)
function planErrorMessage(err: unknown): TKey {
  const response = (err as { response?: { status?: number } })?.response;
  if (response?.status === 423) {
    return 'errors.planVerification';
  }
  return 'errors.planLoad';
}

// Stałe dla localStorage
const MERGE_TOGGLE_KEY = 'planMergeEnabled';
const FILTER_TOGGLE_KEY = 'planFilterEnabled';

export default function HomePage() {
  const [initialLoading, setInitialLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [isMaintenanceMode, setIsMaintenanceMode] = useState(false);
  const [selection, setSelection] = useState<Partial<SelectionState>>({});
  const [selectorOpen, setSelectorOpen] = useState(false);
  // Printing shows the whole-semester table: the switch happens before the browser lays
  // the page out for paper (menu item or Ctrl+P) and is undone afterwards
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [isPlanMixed, setIsPlanMixed] = useState<boolean>(false);
  const [planMetadata, setPlanMetadata] = useState<any>(null);
  const [currentWeek, setCurrentWeek] = useState(() => {
    const now = new Date();
    return getWeekRange(shouldShowNextWeek() ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000) : now);
  });
  const { t, lang } = useLanguage();
  const [error, setError] = useState<TKey | null>(null);
  const [currentTimeSlot, setCurrentTimeSlot] = useState<string | null>(null);
  const [nextTimeSlot, setNextTimeSlot] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [showChanges, setShowChanges] = useState(false);

  // Dodajemy stan dla opcji filtrowania i łączenia komórek
  const [filterEnabled, setFilterEnabled] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(FILTER_TOGGLE_KEY) !== 'false';
    }
    return true; // Domyślnie włączone
  });
  
  const [mergeEnabled, setMergeEnabled] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(MERGE_TOGGLE_KEY) !== 'false';
    }
    return true; // Domyślnie włączone
  });
  
  // Funkcje obsługujące zmiany stanów
  const handleFilterToggle = (value: boolean) => {
    setFilterEnabled(value);
    localStorage.setItem(FILTER_TOGGLE_KEY, String(value));
  };

  const handleMergeToggle = (value: boolean) => {
    setMergeEnabled(value);
    localStorage.setItem(MERGE_TOGGLE_KEY, String(value));
  };

  useEffect(() => {
    const checkMaintenanceStatus = async () => {
      try {
        const status = await checkServerStatus();
        setIsMaintenanceMode(checkMaintenance(status));
        
        // Ustaw interwał sprawdzania na podstawie otrzymanej wartości
        const interval = setInterval(async () => {
          const newStatus = await checkServerStatus();
          setIsMaintenanceMode(checkMaintenance(newStatus));
        }, status.check_interval * 1000); // konwersja na milisekundy

        return () => clearInterval(interval);
      } catch (error) {
        console.error('Błąd podczas sprawdzania statusu serwera:', error);
        setError('errors.serverStatus');
      } finally {
        setInitialLoading(false);
      }
    };

    checkMaintenanceStatus();
  }, []);

  useEffect(() => {
    // Load saved selection from localStorage
    const saved = localStorage.getItem('schedule-selection');
    if (saved) {
      try {
        const parsedSelection = JSON.parse(saved);
        setSelection(parsedSelection);
      } catch (error) {
        console.error('Failed to parse saved selection:', error);
      }
    }
  }, []);

  useEffect(() => {
    const loadPlan = async () => {
      // Only proceed if we have a plan selected
      if (!selection.plan) {
        setPlan(null);
        return;
      }

      // Use the isPlanMixed state which is set from SelectionControls
      console.log('Loading plan - isPlanMixed:', isPlanMixed, 'selection:', selection);

      // For mixed plans - require BOTH groups to be selected
      if (isPlanMixed) {
        // Check that we have at least 2 groups and they are not empty strings
        const validGroups = selection.selectedGroups?.filter(g => g && g.trim() !== '') || [];
        if (validGroups.length >= 2) {
          console.log('Loading mixed plan with valid groups:', validGroups); // Debug log
          setPlanLoading(true);
          try {
            // Fetch HTML for each selected group
            const response = await getMixedPlanGroups(
              selection.plan,
              validGroups // Use validated groups
            );
            console.log('Received HTML for groups:', Object.keys(response.htmls)); // Debug log

            // Merge the HTML tables client-side
            // Merge happens in displayPlan (translated labels)
            // on-line lectures of a plan published in parts come along
            const sources = partSources(response.parts);
            setPlan({
              id: `${selection.plan}-mixed`,
              html: '',
              htmlPerGroup: { ...response.htmls, ...Object.fromEntries(sources.map(s => [s.label, s.html])) },
              ...(sources.length ? {
                zjazdyBySource: {
                  ...Object.fromEntries(Object.keys(response.htmls).map(g => [g, response.zjazdy])),
                  ...Object.fromEntries(sources.map(s => [s.label, s.part.zjazdy])),
                },
                meetingBySource: Object.fromEntries(sources.map(s => [s.label, s.part.meeting || undefined])),
              } : {}),
              notes: response.notes,
              zjazdy: response.zjazdy,
              stale: response.stale,
              timestamp: response.timestamp,
              category: response.category || selection.category || null,
              mixed: true
            });
            setError(null);
          } catch (err) {
            setError(planErrorMessage(err));
            console.error('Failed to load mixed plan:', err);
          } finally {
            setPlanLoading(false);
          }
        } else {
          // Mixed plan but specialization not selected yet - clear plan and show message
          console.log('Mixed plan but specialization not selected. Valid groups:', validGroups);
          setPlan(null);
          setError(null); // Clear any previous errors
          setPlanLoading(false);
        }
      }
      // For regular (non-mixed) plans with single group
      else if (!isPlanMixed && selection.group) {
        console.log('Loading regular plan for group:', selection.group);
        setPlanLoading(true);
        try {
          const newPlan = await getPlan(selection.plan, selection.group);
          const sources = partSources(newPlan.parts || (newPlan.companion ? [newPlan.companion] : []));
          if (sources.length) {
            // Plan published in parts: the student's sheet plus the on-line lectures
            // and the sheets of the other meetings, shown as one timetable
            const own = newPlan.meeting ? `zjazd ${newPlan.meeting}` : selection.group;
            setPlan({
              ...newPlan,
              html: '',
              mixed: true,
              htmlPerGroup: {
                [own]: newPlan.html,
                ...Object.fromEntries(sources.map(s => [s.label, s.html])),
              },
              // every sheet numbers its meetings on its own
              zjazdyBySource: {
                [own]: newPlan.zjazdy,
                ...Object.fromEntries(sources.map(s => [s.label, s.part.zjazdy])),
              },
              meetingBySource: {
                [own]: newPlan.meeting,
                ...Object.fromEntries(sources.map(s => [s.label, s.part.meeting || undefined])),
              },
            });
          } else {
            setPlan(newPlan);
          }
          setError(null);
        } catch (err) {
          setError(planErrorMessage(err));
          console.error('Failed to load plan:', err);
        } finally {
          setPlanLoading(false);
        }
      } else if (!selection.group) {
        // No group selected yet
        setPlan(null);
      }
    };

    loadPlan();
  }, [selection.plan, selection.group, selection.selectedGroups, isPlanMixed]);

  // Scalony plan mieszany budujemy przy renderze, żeby etykiety podążały za językiem
  const displayPlan = useMemo(() => {
    if (!plan?.mixed || !plan.htmlPerGroup) return plan;
    return {
      ...plan,
      html: mergeHTMLTables(plan.htmlPerGroup, {
        noData: t('merge.noData'),
        noTables: t('merge.noTables'),
        mergedFrom: t('merge.mergedFrom'),
        conflictHint: t('merge.conflictHint'),
      }, { independent: Object.keys(plan.meetingBySource || {}) }),
    };
  }, [plan, t]);

  // Generate dynamic page title
  const pageTitle = selection.group
    ? t('page.metaTitleGroup', { group: `${selection.group}${selection.specialization ? ` - ${selection.specialization}` : ''}` })
    : t('page.metaTitleDefault');

  // Browser tab title follows the chosen group (search engines get it from layout metadata)
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  if (initialLoading) {
    return <LoadingSpinner />;
  }

  if (isMaintenanceMode) {
    return <MaintenancePage />;
  }

  const handleSelectionChange = (newSelection: Partial<SelectionState> & { planMixed?: boolean }) => {
    console.log('Selection changed:', newSelection); // Debug log
    setSelection(newSelection);

    // Save mixed state if provided
    if (typeof newSelection.planMixed !== 'undefined') {
      setIsPlanMixed(newSelection.planMixed);
      console.log('Plan mixed state updated:', newSelection.planMixed);
    }

    localStorage.setItem('schedule-selection', JSON.stringify(newSelection));
  };

  const handleWeekChange = (direction: 'prev' | 'next') => {
    if (direction === 'next') {
      // Usuń limit - pozwól przewijać do przodu bez ograniczeń
      setWeekOffset(prev => prev + 1);
      setCurrentWeek(prev => {
        const newDate = new Date(prev.start);
        newDate.setDate(newDate.getDate() + 7);
        return getWeekRange(newDate);
      });
    } else if (direction === 'prev') {  // earlier weeks too, in every kind of plan
      setWeekOffset(prev => prev - 1);
      setCurrentWeek(prev => {
        const newDate = new Date(prev.start);
        newDate.setDate(newDate.getDate() - 7);
        return getWeekRange(newDate);
      });
    }
  };



  return (
    <>
      <main className="min-h-screen">
      {initialLoading && <LoadingSpinner />}

      <div className={`max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 ${plan ? 'pt-3 sm:pt-5' : 'pt-10 sm:pt-14'} pb-6 relative`}>
        {/* Header: big before a plan is chosen, one line once the plan is on screen */}
        {plan ? (
          <header className="flex items-center gap-3 mb-4 sm:mb-5 pr-12 print:hidden">
            <div className="shrink-0 w-10 h-10 bg-white rounded-lg border border-black/[0.08] flex items-center justify-center overflow-hidden">
              <img
                src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSAvu7fXk3m4Lz5iwLKJHAPKlelKnT8CjI-Bg&s"
                alt={t('common.logoAlt')}
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="min-w-0 flex-grow">
              <h1 className="text-lg font-semibold tracking-tight text-ink leading-tight truncate">{selection.faculty || t('header.title')}</h1>
              {selection.group && (
                <p className="text-sm text-ink-muted truncate">
                  {selection.group}{selection.specialization ? ` · ${selection.specialization}` : ''}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectorOpen(open => !open)}
              aria-expanded={selectorOpen}
              className="lg:hidden shrink-0 min-h-[40px] px-3 text-sm"
            >
              {selectorOpen ? t('lesson.hideSelection') : t('lesson.change')}
            </button>
          </header>
        ) : (
          <header className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-28 h-28 sm:w-32 sm:h-32 mb-6 bg-white rounded-2xl border border-black/[0.08] overflow-hidden">
              <img
                src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSAvu7fXk3m4Lz5iwLKJHAPKlelKnT8CjI-Bg&s"
                alt={t('common.logoAlt')}
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain"
              />
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink mb-1.5">{t('header.title')}</h1>
            <p className="text-sm text-ink-muted mt-1">
              {t('header.yearLabel', { years: new Date().getMonth() >= 8 ? `${new Date().getFullYear()}/${new Date().getFullYear() + 1}` : `${new Date().getFullYear() - 1}/${new Date().getFullYear()}` })}
            </p>
          </header>
        )}

        <PlanChanges
          isOpen={showChanges}
          onClose={() => setShowChanges(false)}
          planId={selection.plan}
          groupName={selection.group}
        />

        {/* Main Content Grid */}
        <div className={`${
          plan
            ? "grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] print:block"
            : "flex justify-center"
        } gap-4 lg:gap-5 max-w-full relative`}>
          {/* Selection Controls */}
          <div className="print:hidden">
            <div className={`glass-card p-4 sm:p-5 w-full sticky top-4 ${plan && !selectorOpen ? 'hidden lg:block' : ''}`}>
              <SelectionControls
                onSelectionChange={handleSelectionChange}
                initialSelection={selection}
              />
            </div>
          </div>

          {/* Schedule Display */}
          <div className={`${plan ? 'block' : 'hidden'} min-w-0 relative`}>
            {planLoading && (
              <div className="absolute inset-0 flex justify-center items-center bg-white/60 z-10 rounded-2xl backdrop-blur-md">
                <div className="flex flex-col items-center">
                  <div className="w-8 h-8 border-2 border-wspia-red border-t-transparent rounded-full animate-spin"></div>
                  <p className="mt-3 text-ink-muted text-sm">{t('page.loadingPlan')}</p>
                </div>
              </div>
            )}

            {error && (
              <div className="bg-red-50/80 backdrop-blur-sm border border-red-200 rounded-xl p-4 mb-4">
                <p className="text-red-700 text-sm">{t(error)}</p>
              </div>
            )}

            {plan && (
              <div className="space-y-4">
                {/* One card: week bar, what is next, the plan */}
                <div className="glass-card print-sheet">
                {/* Paper: a title instead of the controls */}
                <div className="hidden print:block print-title">
                  {selection.faculty} · {selection.selectedGroups?.length ? selection.selectedGroups.join(', ') : selection.group}
                  <span> · WSPA Lublin · {t('week.printed')} {new Date().toLocaleDateString(lang === 'uk' ? 'uk-UA' : lang === 'en' ? 'en-GB' : 'pl-PL')}</span>
                </div>
                <WeekControls
                  onPrevWeek={() => handleWeekChange('prev')}
                  onNextWeek={() => handleWeekChange('next')}
                  currentWeek={currentWeek}
                  isPrevDisabled={false}
                  isNextDisabled={false}
                  planHtml={displayPlan?.html}
                  mergeEnabled={mergeEnabled}
                  isFilteringEnabled={filterEnabled}
                  onFilterToggle={handleFilterToggle}
                  onMergeToggle={handleMergeToggle}
                  planId={selection.plan}
                  groupName={selection.group}
                  selectedGroups={selection.selectedGroups}
                  isMixedPlan={isPlanMixed}
                  onShowChanges={() => setShowChanges(true)}
                  updatedText={timeSinceUpdate(plan.timestamp, lang)}
                />
                {plan.stale && (
                  <p role="status" className="plan-stale print:hidden">
                    {t(plan.stale.kind === 'changed' ? 'week.staleChanged' : 'week.staleUnreachable',
                      { date: plan.stale.since ? formatShortDate(parseServerDate(plan.stale.since), lang) : '' })}
                  </p>
                )}
                <CurrentLessonInfo
                  currentTimeSlot={currentTimeSlot}
                  nextTimeSlot={nextTimeSlot}
                />
                <div className="overflow-hidden rounded-b-[inherit]">
                  <PlanDisplay
                    plan={displayPlan ?? plan}
                    currentWeek={currentWeek}
                    onTimeSlotChange={(current, next) => {
                      setCurrentTimeSlot(current);
                      setNextTimeSlot(next);
                    }}
                    filterEnabled={filterEnabled && !printing}
                    mergeEnabled={mergeEnabled}
                    printing={printing}
                  />
                </div>
                </div>
                {/* One card: everything else, a line each */}
                <div className="glass-card overflow-hidden divide-y divide-gray-100 print:hidden">
                  <PlanNotes
                    notes={plan.notes}
                    planId={selection.plan}
                    groups={selection.selectedGroups?.length ? selection.selectedGroups : selection.group ? [selection.group] : []}
                  />
                  <BlogSection bare />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* News on the start page (with a plan it sits under the plan) */}
        {!plan && (
          <div className="mt-6 max-w-xl mx-auto">
            <BlogSection />
          </div>
        )}

        {/* Footer */}
        <footer className="mt-8 pt-4 text-center text-xs text-ink-muted print:hidden">
          {t('footer.title')} · {t('footer.unofficial')} · {t('footer.madeFor', { year: new Date().getFullYear() })}
        </footer>
      </div>
      <ScrollToTop />
    </main>
    </>
  );
}
