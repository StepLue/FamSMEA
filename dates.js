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
