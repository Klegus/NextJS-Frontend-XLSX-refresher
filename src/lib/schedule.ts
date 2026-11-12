/**
 * Pure helpers of the timetable view: which classes are held on a date (dates written in
 * the class, meeting numbers dated by the meeting calendar), the dates of a class for the
 * whole-semester view, and the classes of a cell. Kept out of the component so they are
 * unit-tested (src/lib/__tests__).
 */
import { getWeekRange } from '@/lib/utils';
import { parseMeetings } from '@/lib/meetings';

const WEEKDAYS = ['poniedzialek', 'wtorek', 'sroda', 'czwartek', 'piatek', 'sobota', 'niedziela'];

/** Offset from Monday (0-6) of a Polish weekday header, null if unknown. */
export const weekdayOffset = (name: string): number | null => {
    const key = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z]/g, '');
    const i = WEEKDAYS.findIndex(d => key.startsWith(d.slice(0, 4)));
    return i >= 0 ? i : null;
};

/** Meeting numbers from the "zj.2,3,5" lists of a cell. */
export const meetingsInCell = (text: string): string[] => parseMeetings(text).meetings;

/** Dates ("d.m") from the "daty: 05.10, 12.10" lists of a cell (or "zj. 17.11, 15.12"). */
export const datesInCell = (text: string): Set<string> => {
    const found = parseMeetings(text).dates;
    for (const list of text.matchAll(/\bdat[yae]\b\s*:?\s*((?:\d{1,2}\.\d{1,2}[\s,;.]*)+)/gi)) {
        for (const [, d, m] of list[1].matchAll(/(\d{1,2})\.(\d{1,2})/g)) found.add(`${Number(d)}.${Number(m)}`);
    }
    return found;
};

/** Is a class held on the date? Its own list of dates decides; else its meeting numbers
 * ("zj.2,3", or the meeting of its sheet) dated by the meeting calendar and matched by week
 * (on-line classes may fall on a day the calendar omits, e.g. Thursday); a class with
 * neither is held every week. */
export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// strict: a class with meeting numbers but no meeting calendar counts as not held
// (the current class must be certain; the week filter rather shows it)
export const heldOn = (text: string, date: Date, zjazdy?: Record<string, string[]>, ownMeeting?: string,
                strict = false): boolean => {
    const dates = datesInCell(text);
    if (dates.size) return dates.has(`${date.getDate()}.${date.getMonth() + 1}`);
    const meetings = meetingsInCell(text);
    if (!meetings.length && ownMeeting) meetings.push(ownMeeting);
    if (meetings.length && zjazdy) {
        const week = getWeekRange(date);
        const from = isoDate(week.start), to = isoDate(week.end);
        return meetings.some(n => (zjazdy[n] || []).some(day => day >= from && day <= to));
    }
    return !(strict && meetings.length);
};

/** Dates of a class listed by meeting numbers, in the column's weekday (offset from Monday). */
export const meetingDates = (text: string, weekday: number, zjazdy?: Record<string, string[]>, ownMeeting?: string): Date[] => {
    if (!zjazdy || datesInCell(text).size) return [];
    const meetings = meetingsInCell(text);
    if (!meetings.length && ownMeeting) meetings.push(ownMeeting);
    return [...new Set(meetings)].flatMap(n => {
        const first = zjazdy[n]?.[0];
        if (!first) return [];
        const monday = getWeekRange(new Date(`${first}T12:00:00`)).start;
        return [new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weekday, 12)];
    }).sort((a, b) => a.getTime() - b.getTime());
};

/** Classes of a cell: several classes in one cell are <div data-lesson>, merged plans
 * wrap every sheet's content in a merge block; otherwise the cell itself. */
export const lessonsOf = (cell: Element): Element[] => {
    const lessons = [...cell.querySelectorAll('[data-lesson]')];
    const blocks = [...cell.querySelectorAll('[data-merge-block]')].filter(b => !b.querySelector('[data-lesson]'));
    return lessons.length || blocks.length ? [...blocks, ...lessons] : [cell];
};
export const sourceOf = (el: Element) => el.closest('[data-merge-block]')?.getAttribute('data-merge-source') ?? null;

/** "Subject - type ..." -> bold subject on its own line (first text of the class, not the merge label). */
export const boldSubject = (el: Element) => {
    const doc = el.ownerDocument;
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent || '';
        if (!text.trim() || node.parentElement?.closest('.text-xs')) continue;
        const m = text.match(/^(\s*)(.+?)\s+[-–]\s+/);
        if (!m) return;
        const strong = doc.createElement('strong');
        strong.className = 'text-wspia-gray';
        strong.textContent = m[2];
        node.parentNode?.insertBefore(strong, node);
        node.parentNode?.insertBefore(doc.createElement('br'), node);
        node.textContent = text.slice(m[0].length);
        return;
    }
};

// ─── Layout of a class ─────────────────────────────────────────────────────

const CLASS_TYPES = 'wykład|ćwiczenia|laboratorium|projekt|warsztaty?|lektorat|seminarium|konwersatorium|zajęcia praktyczne|praktyka zawodowa';
const HEAD_RE = new RegExp(`^(.+?)\\s*[-–]\\s*(${CLASS_TYPES})(?![a-ząćęłńóśźż])\\s*[-–]?\\s*(.*)$`, 'i');
const PERSON_RE = /^(?:prof|dr|mgr|lek|lic|inż|hab)\b\.?/i;
const WHEN_RE = /^(?:zj(?![a-ząćęłńóśźż])|dat[yae]\b)/i;
const ROOM_RE = /^sal[aęi]\b\s*(.*)$/i;
const PLACE_RE = /^zaj[eę]cia\s+(w\s+siedzibie|on-?\s?line)/i;

export interface LessonParts {
  subject: string;
  type: string | null;
  hours: string | null; // what follows the type on the first line ("20h")
  people: string[];
  when: string[];       // meeting numbers / dates
  room: string | null;  // room number; null when the sheet says just "sala"
  online: boolean;
  onSite: boolean;
  notes: string[];
}

/** Lines of a class (as typed in the sheet) -> its parts. Null when there is nothing to lay out. */
export const parseLesson = (lines: string[]): LessonParts | null => {
  if (!lines.length) return null;
  const head = lines[0].match(HEAD_RE);
  const parts: LessonParts = {
    subject: head ? head[1].trim() : lines[0],
    type: head ? head[2].toLowerCase() : null,
    hours: head && head[3].trim() ? head[3].trim() : null,
    people: [], when: [], room: null, online: false, onSite: false, notes: [],
  };
  for (const line of lines.slice(1)) {
    const room = line.match(ROOM_RE);
    if (PERSON_RE.test(line)) parts.people.push(line);
    else if (WHEN_RE.test(line)) parts.when.push(line);
    else if (room) { if (room[1].trim()) parts.room = room[1].trim(); }
    else if (PLACE_RE.test(line)) { if (/on-?\s?line/i.test(line)) parts.online = true; else parts.onSite = true; }
    else parts.notes.push(line);
  }
  return parts;
};

/** CSS modifier of a class type badge. */
export const typeKey = (type: string): string => {
  const t = type.toLowerCase();
  if (t.startsWith('wykł')) return 'lecture';
  if (t.startsWith('ćwicz')) return 'exercise';
  if (t.startsWith('lab')) return 'lab';
  if (t.startsWith('proj')) return 'project';
  if (t.startsWith('warsz')) return 'workshop';
  if (t.startsWith('lekt')) return 'language';
  return 'other';
};

/** Rebuilds a class (a cell, a <div data-lesson> or a merged block) as subject / type /
 * lecturer / room / dates lines. Every line ends with "\n", so the text of the class reads
 * as before for the week filter. A class that came as one line (older backend) only gets
 * its subject in bold. */
export const formatLesson = (el: Element, labels: { online: string; room: string }) => {
  const doc = el.ownerDocument;
  const label = [...el.children].find(c => c.classList.contains('text-xs')) || null;
  const text = [...el.childNodes].filter(n => n !== label).map(n => n.textContent || '').join('');
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) { boldSubject(el); return; }
  const parts = parseLesson(lines);
  if (!parts) return;

  const div = (cls: string, text?: string) => { const d = doc.createElement('div'); d.className = cls; if (text) d.textContent = text; return d; };
  const span = (cls: string, text: string) => { const e = doc.createElement('span'); e.className = cls; e.textContent = text; return e; };

  // One block per class: subject, then "type · room · on-line", then the lecturer; dates
  // and the semester's hours are kept for the whole-semester view (hidden in the week view)
  const card = div(`lesson-card${parts.type ? ` lesson-k-${typeKey(parts.type)}` : ''}`);
  const rows: Element[] = [div('lesson-subject', parts.subject)];
  const facts: Node[] = [];
  if (parts.type) facts.push(span(`lesson-type lesson-type-${typeKey(parts.type)}`, parts.type));
  if (parts.room) facts.push(span('lesson-room', `${labels.room} ${parts.room}`));
  if (parts.online) facts.push(span('lesson-online', labels.online));
  if (parts.hours) facts.push(span('lesson-hours', parts.hours));
  if (facts.length) {
    const line = div('lesson-line');
    facts.forEach((f, i) => { if (i) line.appendChild(span('lesson-sep', ' · ')); line.appendChild(f); });
    rows.push(line);
  }
  parts.people.forEach(p => rows.push(div('lesson-person', p)));
  parts.when.forEach(w => rows.push(div('lesson-when', w)));
  parts.notes.forEach(n => rows.push(div('lesson-note', n)));

  [...el.childNodes].forEach(n => { if (n !== label) n.remove(); });
  el.classList.add('lesson');
  rows.forEach(r => { card.appendChild(r); card.appendChild(doc.createTextNode('\n')); });
  el.appendChild(card);
};

// ─── Next class ────────────────────────────────────────────────────────────

export interface NextLesson { date: Date; start: string; title: string }
export interface CurrentLesson { title: string; row: number; col: number }

const timeOf = (text: string): { start: number; end: number; label: string } | null => {
  const m = text.replace(/\s+/g, '').match(/^(\d{1,2})[:.]?(\d{2})[-–](\d{1,2})[:.]?(\d{2})/);
  return m ? { start: Number(m[1]) * 60 + Number(m[2]), end: Number(m[3]) * 60 + Number(m[4]), label: `${m[1]}:${m[2]}` } : null;
};

type CalendarOf = (source: string | null) => { zjazdy?: Record<string, string[]>; meeting?: string };
const sameText = (text: string) => text.replace(/\s+/g, ' ').trim();
const unitText = (unit: Element) => (unit.textContent || '').replace(/^\s*\[[^\]]*\]\s*/, '');

/** "Subject – type · sala 206" of a class, for the now / next line. */
export const lessonLabel = (text: string): string => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const parts = parseLesson(lines);
  if (!parts) return '';
  const head = parts.type ? `${parts.subject} – ${parts.type}` : parts.subject.slice(0, 80);
  return `${head}${parts.room ? ` · sala ${parts.room}` : ''}${parts.online ? ' · on-line' : ''}`;
};

/** Classes going on at `now` (whole-semester table, certain dates only), with the table
 * position of their cell. */
export const currentLessons = (table: Element, now: Date, calendarOf: CalendarOf): (CurrentLesson & { text: string })[] => {
  const rows = [...table.querySelectorAll('tr')];
  if (rows.length < 2) return [];
  const offsets = [...rows[0].children].map(th => weekdayOffset((th.textContent || '').split('(')[0].trim()));
  const col = offsets.indexOf((now.getDay() + 6) % 7);
  if (col < 1) return [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const found: (CurrentLesson & { text: string })[] = [];
  rows.forEach((tr, row) => {
    const time = timeOf(tr.children[0]?.textContent || '');
    const cell = tr.children[col];
    if (!row || !time || !cell || nowMin < time.start || nowMin >= time.end) return;
    for (const unit of lessonsOf(cell)) {
      const text = unitText(unit);
      const cal = calendarOf(sourceOf(unit));
      if (text.trim() && heldOn(text, date, cal.zjazdy, cal.meeting, true)) found.push({ title: lessonLabel(text), row, col, text: sameText(text) });
    }
  });
  return found;
};

/** First class after `now` within the next `days` days, from the whole-semester table.
 * Only classes whose date is certain (strict) count; the rest of a class going on now
 * (`skip`, its later hours today) is not "next". */
export const nextLesson = (table: Element, now: Date, calendarOf: CalendarOf, days = 21, skip: string[] = []): NextLesson | null => {
  const rows = [...table.querySelectorAll('tr')];
  if (rows.length < 2) return null;
  const offsets = [...rows[0].children].map(th => weekdayOffset((th.textContent || '').split('(')[0].trim()));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let d = 0; d < days; d++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 12);
    const col = offsets.indexOf((date.getDay() + 6) % 7);
    if (col < 1) continue;
    for (const tr of rows.slice(1)) {
      const cells = tr.children;
      const time = timeOf(cells[0]?.textContent || '');
      const cell = cells[col];
      if (!time || !cell || (d === 0 && time.start <= nowMin)) continue;
      for (const unit of lessonsOf(cell)) {
        const text = unitText(unit);
        if (!text.trim() || (d === 0 && skip.includes(sameText(text)))) continue;
        const cal = calendarOf(sourceOf(unit));
        if (!heldOn(text, date, cal.zjazdy, cal.meeting, true)) continue;
        return { date, start: time.label, title: lessonLabel(text) };
      }
    }
  }
  return null;
};
