// Kalender: Termine und Geburtstage (Version 2)
import {
  todayStr, addDays, formatLong, monthGrid, monthTitle, occurrences,
  birthdayOccurrences, timeShort, parse, MONTHS,
} from './dates.js';

let C; // Kontext aus app.js: { state, sb, avatar, esc, toast, fail, render, sortedProfiles, profileById, applyChange }
export function setup(ctx) { C = ctx; }

const FAMILY_COLOR = '#1F2A44';
const BDAY_COLOR = '#D45D8C';
const REPEATS = [['none', 'Nie'], ['weekly', 'Jede Woche'], ['biweekly', 'Alle 2 Wochen'], ['monthly', 'Jeden Monat'], ['yearly', 'Jedes Jahr']];
const REPEAT_LABEL = { weekly: 'wöchentlich', biweekly: 'alle 2 Wochen', monthly: 'monatlich', yearly: 'jährlich' };

export function initCal() {
  const t = parse(todayStr());
  C.state.cal ||= { y: t.getFullYear(), m: t.getMonth(), sel: todayStr() };
}

function eventColor(ev) {
  const first = (ev.participants || []).map(C.profileById).find(Boolean);
  return first?.color || FAMILY_COLOR;
}

function itemsForRange(from, to) {
  const map = {};
  for (const ev of C.state.events) {
    for (const d of occurrences(ev, from, to)) (map[d] ||= []).push({ kind: 'event', ev, date: d });
  }
  for (const b of C.state.birthdays) {
    for (const o of birthdayOccurrences(b, from, to)) (map[o.date] ||= []).push({ kind: 'bday', b, date: o.date, age: o.age });
  }
  const rank = (it) => (it.kind === 'bday' ? '0' : it.ev.start_time ? '2' + it.ev.start_time : '1');
  for (const k in map) map[k].sort((a, b) => rank(a).localeCompare(rank(b)));
  return map;
}

// ---------- Ansicht ----------
export function calendarHTML() {
  const { esc } = C;
  if (C.state.calMissing) {
    return `<div class="empty"><div class="big">🛠️</div><p><b>Noch ein Schritt fehlt:</b></p>
      <p class="muted">Bitte die Datei <b>update-v2.sql</b> einmal im Supabase SQL Editor ausführen und die App neu laden.</p></div>`;
  }
  const { y, m, sel } = C.state.cal;
  const today = todayStr();
  const days = monthGrid(y, m);
  const map = itemsForRange(days[0], days[41]);
  const curMonth = `${y}-${String(m + 1).padStart(2, '0')}`;

  const cells = days.map((d) => {
    const items = map[d] || [];
    const cls = ['cal-day'];
    if (!d.startsWith(curMonth)) cls.push('other');
    if (d === today) cls.push('today');
    if (d === sel) cls.push('sel');
    const dots = items.slice(0, 4).map((it) => it.kind === 'bday'
      ? `<i class="dot" style="--c:${BDAY_COLOR}"></i>`
      : `<i class="dot" style="--c:${esc(eventColor(it.ev))}"></i>`).join('');
    return `<button class="${cls.join(' ')}" data-act="cal-day" data-date="${d}" aria-label="${formatLong(d, today)}${items.length ? ', ' + items.length + ' Einträge' : ''}">
      <span class="num">${Number(d.slice(8))}</span><span class="dots">${dots}</span></button>`;
  }).join('');

  // Liste: ausgewählter Tag + die folgenden 30 Tage
  const amap = itemsForRange(sel, addDays(sel, 30));
  const dates = Object.keys(amap).filter((d) => d !== sel).sort();
  let agenda = dayBlock(sel, amap[sel] || [], today, true);
  if (dates.length) agenda += '<h3 class="agenda-sub">Demnächst</h3>' + dates.slice(0, 12).map((d) => dayBlock(d, amap[d], today)).join('');

  return `
    <div class="cal-head">
      <button class="icon-btn nav-btn" data-act="cal-prev" aria-label="Voriger Monat">‹</button>
      <h2>${monthTitle(y, m)}</h2>
      <button class="icon-btn nav-btn" data-act="cal-next" aria-label="Nächster Monat">›</button>
      <span class="spacer"></span>
      <button class="pill" data-act="cal-today">Heute</button>
    </div>
    <div class="cal-grid">
      ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<div class="wd">${w}</div>`).join('')}
      ${cells}
    </div>
    <div class="agenda">${agenda}</div>`;
}

function dayBlock(date, items, today, isSel = false) {
  const body = items.length
    ? `<ul class="events">${items.map(itemHTML).join('')}</ul>`
    : '<p class="muted none">Keine Termine an diesem Tag.</p>';
  return `<section class="day${isSel ? ' sel' : ''}"><h3>${formatLong(date, today)}</h3>${body}</section>`;
}

function itemHTML(it) {
  const { esc, avatar } = C;
  if (it.kind === 'bday') {
    const b = it.b;
    const what = it.age != null ? `wird ${it.age}` : 'hat Geburtstag';
    return `<li class="ev bday" data-act="bd-edit" data-id="${b.id}" style="--c:${BDAY_COLOR}">
      <div class="ev-time">🎂</div>
      <div class="ev-body"><div class="title">${esc(b.name)} ${what}</div>${b.note ? `<div class="meta">${esc(b.note)}</div>` : ''}</div>
    </li>`;
  }
  const ev = it.ev;
  const time = ev.start_time
    ? `${timeShort(ev.start_time)}${ev.end_time ? '<br><span class="muted">' + timeShort(ev.end_time) + '</span>' : ''}`
    : '<span class="muted">ganz-<br>tägig</span>';
  const meta = [];
  if (ev.location) meta.push(`📍 ${esc(ev.location)}`);
  if (ev.repeat && ev.repeat !== 'none') meta.push(`↻ ${REPEAT_LABEL[ev.repeat]}`);
  if (ev.note) meta.push('📝');
  const people = (ev.participants || []).map(C.profileById).filter(Boolean);
  const faces = people.length ? people.map((p) => avatar(p, 'xs')).join('') : avatar(null, 'xs');
  return `<li class="ev" data-act="ev-edit" data-id="${ev.id}" style="--c:${esc(eventColor(ev))}">
    <div class="ev-time">${time}</div>
    <div class="ev-body"><div class="title">${esc(ev.title)}</div>${meta.length ? `<div class="meta">${meta.join(' · ')}</div>` : ''}</div>
    <div class="faces">${faces}</div>
  </li>`;
}

// ---------- Klicks ----------
export function handleCalAction(act, el) {
  const cal = C.state.cal;
  if (act === 'cal-prev' || act === 'cal-next') {
    const d = new Date(cal.y, cal.m + (act === 'cal-next' ? 1 : -1), 1);
    cal.y = d.getFullYear(); cal.m = d.getMonth();
    C.render();
  } else if (act === 'cal-today') {
    const t = parse(todayStr());
    Object.assign(cal, { y: t.getFullYear(), m: t.getMonth(), sel: todayStr() });
    C.render();
  } else if (act === 'cal-day') {
    const d = el.dataset.date;
    cal.sel = d;
    const p = parse(d);
    cal.y = p.getFullYear(); cal.m = p.getMonth();
    C.render();
  } else if (act === 'ev-edit') {
    openSheet('event', C.state.events.find((x) => x.id === el.dataset.id));
  } else if (act === 'bd-edit') {
    openSheet('bday', C.state.birthdays.find((x) => x.id === el.dataset.id));
  } else {
    return false;
  }
  return true;
}

export function openNew() {
  openSheet('event', null);
}

// ---------- Formulare ----------
function openSheet(kind, item) {
  const { esc } = C;
  const isNew = !item;
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = '<form class="sheet" novalidate></form>';
  document.body.appendChild(backdrop);
  const form = backdrop.querySelector('form');
  const close = () => { backdrop.classList.remove('open'); setTimeout(() => backdrop.remove(), 250); };

  const draw = (k) => {
    kind = k;
    const seg = isNew ? `<div class="seg">
        <button type="button" class="${k === 'event' ? 'on' : ''}" data-kind="event">📅 Termin</button>
        <button type="button" class="${k === 'bday' ? 'on' : ''}" data-kind="bday">🎂 Geburtstag</button></div>` : '';
    const title = isNew ? (k === 'event' ? 'Neuer Termin' : 'Neuer Geburtstag') : (k === 'event' ? 'Termin bearbeiten' : 'Geburtstag bearbeiten');
    form.innerHTML = `<div class="grip"></div>${seg}<h2>${title}</h2>${k === 'event' ? eventFields(item) : bdayFields(item)}
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="danger" data-act="delete">Löschen</button>'}
        <span class="spacer"></span>
        <button type="button" class="ghost" data-act="cancel">Abbrechen</button>
        <button type="submit" class="primary">Speichern</button>
      </div>`;
    if (k === 'event') wireEvent(form);
    if (isNew) setTimeout(() => form.querySelector('.big-input')?.focus(), 200);
  };
  draw(kind);
  requestAnimationFrame(() => backdrop.classList.add('open'));

  backdrop.addEventListener('click', async (e) => {
    if (e.target === backdrop) return close();
    const segBtn = e.target.closest('[data-kind]');
    if (segBtn) return draw(segBtn.dataset.kind);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'delete') {
      const series = kind === 'event' && item.repeat !== 'none';
      if (!confirm(series ? 'Diesen Serientermin mit allen Wiederholungen löschen?' : 'Wirklich löschen?')) return;
      const table = kind === 'event' ? 'events' : 'birthdays';
      const { error } = await C.sb.from(table).delete().eq('id', item.id);
      if (error) return C.fail(error);
      const list = kind === 'event' ? 'events' : 'birthdays';
      C.state[list] = C.state[list].filter((x) => x.id !== item.id);
      close(); C.render(); C.toast('Gelöscht');
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const name = f.title.value.trim();
    if (!name) { f.title.classList.add('invalid'); f.title.focus(); return; }
    let table; let data;
    if (kind === 'event') {
      if (!f.start_date.value) { f.start_date.classList.add('invalid'); return; }
      const allDay = f.allday.checked;
      const participants = [...form.querySelectorAll('input[name=participants]:checked')].map((x) => x.value);
      table = 'events';
      data = {
        title: name,
        start_date: f.start_date.value,
        start_time: allDay ? null : (f.start_time.value || null),
        end_time: allDay ? null : (f.end_time.value || null),
        location: f.location.value.trim() || null,
        note: f.note.value.trim() || null,
        participants: participants.length === C.state.profiles.length ? [] : participants,
        repeat: f.repeat.value,
        repeat_until: f.repeat.value !== 'none' && f.repeat_until.value ? f.repeat_until.value : null,
      };
    } else {
      const yearVal = f.year.value.trim();
      table = 'birthdays';
      data = {
        name,
        day: Number(f.day.value),
        month: Number(f.month.value),
        year: yearVal ? Number(yearVal) : null,
        note: f.note.value.trim() || null,
      };
    }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const res = isNew
      ? await C.sb.from(table).insert(data).select().single()
      : await C.sb.from(table).update(data).eq('id', item.id).select().single();
    btn.disabled = false;
    if (res.error) return C.fail(res.error);
    C.applyChange(C.state[table], { eventType: 'UPDATE', new: res.data });
    if (table === 'events' && isNew) C.state.cal.sel = data.start_date;
    close(); C.render();
  });
}

function eventFields(ev) {
  const { esc, avatar } = C;
  const e = ev || { title: '', start_date: C.state.cal.sel, start_time: '', end_time: '', location: '', note: '', participants: [], repeat: 'none', repeat_until: '' };
  const allDay = ev ? !ev.start_time : false;
  const parts = e.participants || [];
  const everyone = !parts.length;
  return `
    <input class="big-input" name="title" placeholder="Was steht an?" value="${esc(e.title)}" maxlength="200">
    <div class="field-label">Wann?</div>
    <div class="row">
      <input type="date" name="start_date" value="${esc(e.start_date)}">
      <label class="switch inline"><input type="checkbox" name="allday" ${allDay ? 'checked' : ''}><span>ganztägig</span></label>
    </div>
    <div class="row times ${allDay ? 'hidden' : ''}">
      <label class="time">von <input type="time" name="start_time" value="${esc(timeShort(e.start_time))}"></label>
      <label class="time">bis <input type="time" name="end_time" value="${esc(timeShort(e.end_time))}"></label>
    </div>
    <div class="field-label">Wer ist dabei?</div>
    <div class="people">
      ${C.sortedProfiles().map((p) => `<label class="person"><input type="checkbox" name="participants" value="${p.id}" ${everyone || parts.includes(p.id) ? 'checked' : ''}>
        ${avatar(p, 'md')}<span>${esc(p.name)}</span></label>`).join('')}
    </div>
    <input name="location" placeholder="Ort (optional)" value="${esc(e.location || '')}" maxlength="200">
    <textarea name="note" placeholder="Notiz (optional)" rows="2">${esc(e.note || '')}</textarea>
    <div class="field-label">Wiederholen</div>
    <div class="row">
      <select name="repeat">${REPEATS.map(([v, l]) => `<option value="${v}" ${e.repeat === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="time until ${e.repeat === 'none' ? 'hidden' : ''}">bis <input type="date" name="repeat_until" value="${esc(e.repeat_until || '')}"></label>
    </div>
    ${ev && ev.repeat !== 'none' ? '<p class="muted small">Änderungen gelten für alle Termine dieser Serie.</p>' : ''}`;
}

function wireEvent(form) {
  const f = form.elements;
  f.allday.addEventListener('change', () => form.querySelector('.times').classList.toggle('hidden', f.allday.checked));
  f.repeat.addEventListener('change', () => form.querySelector('.until').classList.toggle('hidden', f.repeat.value === 'none'));
  f.start_time.addEventListener('change', () => {
    if (f.start_time.value && !f.end_time.value) {
      const [h, m] = f.start_time.value.split(':').map(Number);
      f.end_time.value = `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  });
}

function bdayFields(b) {
  const { esc } = C;
  const sel = parse(C.state.cal.sel);
  const x = b || { name: '', day: sel.getDate(), month: sel.getMonth() + 1, year: '', note: '' };
  return `
    <input class="big-input" name="title" placeholder="Wessen Geburtstag?" value="${esc(x.name)}" maxlength="100">
    <div class="field-label">Geburtstag</div>
    <div class="row">
      <select name="day" style="flex:0 1 90px">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${x.day === i + 1 ? 'selected' : ''}>${i + 1}.</option>`).join('')}</select>
      <select name="month">${MONTHS.map((mn, i) => `<option value="${i + 1}" ${x.month === i + 1 ? 'selected' : ''}>${mn}</option>`).join('')}</select>
      <input type="number" name="year" placeholder="Jahr (optional)" min="1900" max="2100" value="${esc(x.year ?? '')}" style="flex:1 1 140px">
    </div>
    <p class="muted small">Mit Geburtsjahr steht im Kalender, wie alt die Person wird.</p>
    <textarea name="note" placeholder="Notiz, z. B. Geschenkidee (optional)" rows="2">${esc(x.note || '')}</textarea>`;
}

// ---------- für die Startseite ----------
export function dayItems(date) {
  return itemsForRange(date, date)[date] || [];
}
export function itemsListHTML(items) {
  return `<ul class="events">${items.map(itemHTML).join('')}</ul>`;
}
export function upcomingBirthdays(from, days) {
  const map = itemsForRange(from, addDays(from, days));
  return Object.keys(map).sort().flatMap((d) => map[d].filter((it) => it.kind === 'bday'));
}
