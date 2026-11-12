// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { currentLessons, formatLesson, nextLesson, parseLesson } from '@/lib/schedule';

describe('parseLesson', () => {
  it('splits the lines of a class into its parts', () => {
    const p = parseLesson(['Integracja systemów informatycznych - warsztat 20h', 'mgr inż. K. Ż.',
      'daty: 13.10, 20.10', 'w dniu 24.11 zajęcia w godz. 17:00-18:35', 'sala 206', 'zajęcia w siedzibie Uczelni'])!;
    expect(p).toMatchObject({ subject: 'Integracja systemów informatycznych', type: 'warsztat', hours: '20h',
      people: ['mgr inż. K. Ż.'], when: ['daty: 13.10, 20.10'], room: '206', online: false, onSite: true,
      notes: ['w dniu 24.11 zajęcia w godz. 17:00-18:35'] });
  });

  it('keeps a subject that contains a dash and drops a room without a number', () => {
    const p = parseLesson(['Położnictwo, ginekologia i pielęgniarstwo położniczo - ginekologiczne - ćwiczenia 15h',
      'dr J. P.', 'zj.3', 'sala', 'zajęcia on-line'])!;
    expect(p.subject).toBe('Położnictwo, ginekologia i pielęgniarstwo położniczo - ginekologiczne');
    expect(p.type).toBe('ćwiczenia');
    expect(p.room).toBeNull();
    expect(p.online).toBe(true);
    expect(p.when).toEqual(['zj.3']);
  });

  it('takes a first line without a known type as the subject', () => {
    expect(parseLesson(['Praktyka zawodowa 600h', 'zj.1'])).toMatchObject({ subject: 'Praktyka zawodowa 600h', type: null });
  });
});

describe('formatLesson', () => {
  const cell = (html: string) => { const td = document.createElement('td'); td.innerHTML = html; return td; };
  const labels = { online: 'on-line', room: 'sala' };

  it('lays a class out and keeps its text readable for the week filter', () => {
    const td = cell('Sieci - laboratorium 15h\nmgr Z. R.\nzj.1,2,3\nsala 12\nzajęcia w siedzibie Uczelni');
    formatLesson(td, labels);
    expect(td.querySelector('.lesson-subject')!.textContent).toBe('Sieci');
    expect(td.querySelector('.lesson-type-lab')!.textContent).toBe('laboratorium');
    expect(td.querySelector('.lesson-room')!.textContent).toBe('sala 12');
    // lines stay separated, so "12" never glues to "zj."
    expect(td.textContent).toMatch(/zj\.1,2,3\n/);
  });

  it('keeps the source label of a merged block and only bolds a one-line class', () => {
    const td = cell('<div class="text-xs">[Grupa 1]</div>Algebra - wykład\ndr A. B.');
    formatLesson(td, labels);
    expect(td.firstElementChild!.textContent).toBe('[Grupa 1]');
    expect(td.querySelector('.lesson-person')!.textContent).toBe('dr A. B.');
    const old = cell('Algebra - wykład dr A. B. zj.1');
    formatLesson(old, labels);
    expect(old.querySelector('strong')!.textContent).toBe('Algebra');
    expect(old.querySelector('.lesson-subject')).toBeNull();
  });
});

describe('nextLesson', () => {
  const table = () => {
    const d = document.createElement('div');
    d.innerHTML = `<table><tr><th>Godziny</th><th>Piątek</th><th>Sobota</th></tr>
      <tr><td>8<sup>15</sup> - 9<sup>00</sup></td><td></td><td>Sieci - laboratorium 15h\nzj.1,2\nsala</td></tr>
      <tr><td>17<sup>00</sup> - 17<sup>45</sup></td><td>Bazy - wykład\nzj.2</td><td></td></tr></table>`;
    return d.querySelector('table')!;
  };
  const cal = () => ({ zjazdy: { '1': ['2026-10-09', '2026-10-10'], '2': ['2026-11-27', '2026-11-28'] } });

  it('finds the first class with a certain date after now', () => {
    const n = nextLesson(table(), new Date(2026, 9, 7, 10, 0), cal)!; // Wed 7.10
    expect([n.date.getDate(), n.date.getMonth() + 1, n.start, n.title]).toEqual([10, 10, '8:15', 'Sieci – laboratorium']);
  });

  it('skips classes already started today and looks further ahead', () => {
    const n = nextLesson(table(), new Date(2026, 9, 10, 9, 0), cal, 60)!; // Sat 10.10 after the lab
    expect([n.date.getDate(), n.date.getMonth() + 1, n.title]).toEqual([27, 11, 'Bazy – wykład']);
  });

  it('returns nothing when no meeting calendar dates the classes', () => {
    expect(nextLesson(table(), new Date(2026, 9, 7, 10, 0), () => ({}))).toBeNull();
  });

  it('does not call the later hours of the class going on now "next"', () => {
    const d = document.createElement('div');
    const cls = 'Rachunek - ćwiczenia 30h\nmgr K. G.\nsala 224A';
    d.innerHTML = `<table><tr><th>Godziny</th><th>Czwartek</th></tr>
      <tr><td>15<sup>15</sup> - 16<sup>00</sup></td><td>${cls}</td></tr>
      <tr><td>16<sup>05</sup> - 16<sup>50</sup></td><td>${cls}</td></tr>
      <tr><td>17<sup>00</sup> - 17<sup>45</sup></td><td>${cls}</td></tr>
      <tr><td>18<sup>45</sup> - 19<sup>30</sup></td><td>Grafika - wykład\ndr X. Y.</td></tr></table>`;
    const t = d.querySelector('table')!;
    const now = new Date(2026, 10, 12, 16, 27); // Thu 12.11, during the class
    const current = currentLessons(t, now, () => ({}));
    expect(current.map(c => [c.title, c.row, c.col])).toEqual([['Rachunek – ćwiczenia · sala 224A', 2, 1]]);
    const next = nextLesson(t, now, () => ({}), 21, current.map(c => c.text))!;
    expect([next.start, next.title]).toEqual(['18:45', 'Grafika – wykład']);
  });
});
