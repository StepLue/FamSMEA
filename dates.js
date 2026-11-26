// Datums-Hilfen. Datumswerte sind Strings im Format JJJJ-MM-TT (lokale Zeit).

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function toStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayStr(now = new Date()) {
  return toStr(now);
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return toStr(d);
}

export function addMonths(s, n) {
  const d = parse(s);
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(d.getDate(), last));
  return toStr(t);
}

export function diffDays(a, b) {
  return Math.round((parse(a) - parse(b)) / 86400000);
}

function step(s, repeat, days) {
  switch (repeat) {
    case 'daily': return addDays(s, 1);
    case 'weekly': return addDays(s, 7);
    case 'days': return addDays(s, Math.max(1, Number(days) || 1));
    case 'monthly': return addMonths(s, 1);
    default: return null;
  }
}

// Nächster Termin einer wiederkehrenden Aufgabe: immer nach heute.
export function nextDue(due, repeat, days, today = todayStr()) {
  let n = step(due || today, repeat, days);
  if (!n) return null;
  let guard = 0;
  while (n <= today && guard++ < 5000) n = step(n, repeat, days);
  return n;
}

export function formatDue(s, today = todayStr()) {
  if (!s) return '';
  const diff = diffDays(s, today);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  const d = parse(s);
  if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()];
  const t = parse(today);
  const year = d.getFullYear() !== t.getFullYear() ? String(d.getFullYear()) : '';
  return `${WD_SHORT[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.${year}`;
}

export function bucket(todo, today = todayStr()) {
  if (todo.done) return 'done';
  if (!todo.due) return 'nodate';
  if (todo.due < today) return 'overdue';
  if (todo.due === today) return 'today';
  if (diffDays(todo.due, today) < 7) return 'week';
  return 'later';
}

export function repeatLabel(repeat, days) {
  switch (repeat) {
    case 'daily': return 'täglich';
    case 'weekly': return 'wöchentlich';
    case 'monthly': return 'monatlich';
    case 'days': return `alle ${Math.max(1, Number(days) || 1)} Tage`;
    default: return '';
  }
}

// ---------- Kalender (Version 2) ----------
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export { MONTHS };

export function monthTitle(y, m) {
  return `${MONTHS[m]} ${y}`;
}

export function formatLong(s, today = todayStr()) {
  const d = parse(s);
  const base = `${WEEKDAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  const diff = diffDays(s, today);
  if (diff === 0) return `Heute · ${base}`;
  if (diff === 1) return `Morgen · ${base}`;
  return base;
}

// 42 Tage (6 Wochen), Woche beginnt am Montag
export function monthGrid(y, m) {
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => toStr(new Date(y, m, 1 - offset + i)));
}

// Alle Tage im Bereich [from, to], an denen ein (wiederkehrender) Termin stattfindet
export function occurrences(ev, from, to) {
  const s = ev.start_date;
  const until = ev.repeat_until && ev.repeat_until < to ? ev.repeat_until : to;
  if (!ev.repeat || ev.repeat === 'none') return s >= from && s <= to ? [s] : [];
  const out = [];
  if (ev.repeat === 'weekly' || ev.repeat === 'biweekly') {
    const stepD = ev.repeat === 'weekly' ? 7 : 14;
    let cur = s;
    if (cur < from) cur = addDays(s, Math.ceil(diffDays(from, s) / stepD) * stepD);
    while (cur <= until) { out.push(cur); cur = addDays(cur, stepD); }
    return out;
  }
  const stepM = ev.repeat === 'yearly' ? 12 : 1;
  const sd = parse(s);
  const fd = parse(from);
  const monthsToFrom = (fd.getFullYear() - sd.getFullYear()) * 12 + (fd.getMonth() - sd.getMonth());
  let k = Math.max(0, Math.floor((monthsToFrom - 1) / stepM));
  for (let guard = 0; guard < 1000; guard++, k++) {
    const cur = addMonths(s, k * stepM);
    if (cur > until) break;
    if (cur >= from) out.push(cur);
  }
  return out;
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function birthdayOccurrences(b, from, to) {
  const out = [];
  const y0 = parse(from).getFullYear();
  const y1 = parse(to).getFullYear();
  for (let y = y0; y <= y1; y++) {
    let day = b.day;
    if (b.month === 2 && b.day === 29 && !isLeap(y)) day = 28;
    const date = `${y}-${pad(b.month)}-${pad(day)}`;
    if (date >= from && date <= to) out.push({ date, age: b.year ? y - b.year : null });
  }
  return out;
}

export const timeShort = (t) => (t ? String(t).slice(0, 5) : '');

// ---------- Essensplan ----------
export function weekStart(s) {
  const d = parse(s);
  return addDays(s, -((d.getDay() + 6) % 7));
}

export function isoWeek(s) {
  const d = parse(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); // Donnerstag dieser Woche
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

export function shortDay(s) {
  const d = parse(s);
  return { wd: WD_SHORT[d.getDay()], label: `${d.getDate()}.${d.getMonth() + 1}.` };
}

// ---------- Pinnwand ----------
export function relTime(iso, now = new Date()) {
  const t = new Date(iso);
  const min = Math.round((now - t) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const today = todayStr(now);
  const day = toStr(t);
  const hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  if (day === today) return `heute ${hm}`;
  if (diffDays(today, day) === 1) return `gestern ${hm}`;
  return `${t.getDate()}.${t.getMonth() + 1}. ${hm}`;
}
