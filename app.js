import { sb, configured } from './supabase-client.js';
import { todayStr, nextDue, formatDue, bucket, repeatLabel, addDays, formatLong } from './dates.js';
import * as cal from './calendar.js';
import * as meals from './meals.js';
import * as board from './board.js';
import * as push from './push.js';

// ---------- Hilfen ----------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLORS = ['#E07A5F', '#3D7EA6', '#8E6BBF', '#D9A23B', '#3D8B6D', '#D45D8C', '#2A9D8F', '#6C757D', '#C0392B', '#1F2A44'];
const EMOJIS = ['😀', '😎', '🦊', '🐱', '🐶', '🐼', '🦄', '🐸', '🌻', '⚽', '🎸', '🎺', '📚', '🍕', '🚀', '⭐'];
const GROUPS = [
  ['overdue', 'Überfällig'],
  ['today', 'Heute'],
  ['week', 'Diese Woche'],
  ['later', 'Später'],
  ['nodate', 'Ohne Datum'],
];

const state = {
  session: null,
  me: null,
  profiles: [],
  todos: [],
  events: [],
  birthdays: [],
  cal: null,
  calMissing: false,
  dishes: [],
  mealPlan: [],
  mealWeek: null,
  mealsMissing: false,
  notes: [],
  notesMissing: false,
  filter: 'all',
  view: 'home',
  showDone: false,
  draft: null,
  channel: null,
};

const app = $('#app');

function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

function fail(err) {
  console.error(err);
  toast('Fehler: ' + (err?.message || err));
}

const profileById = (id) => state.profiles.find((p) => p.id === id) || null;

function textOn(hex) {
  const h = (hex || '#888888').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.4 ? '#1F2A44' : '#FFFFFF';
}

function avatar(p, size = 'md') {
  if (!p) {
    return `<span class="avatar ${size} family" title="Familie" aria-label="Familie">🏠</span>`;
  }
  const color = p.color || '#888888';
  const name = esc(p.name || '?');
  if (p.avatar_url) {
    return `<span class="avatar ${size}" style="--c:${esc(color)}" title="${name}"><img src="${esc(p.avatar_url)}" alt="${name}"></span>`;
  }
  if (p.avatar_emoji) {
    return `<span class="avatar ${size} emoji" style="--c:${esc(color)}" title="${name}" aria-label="${name}">${esc(p.avatar_emoji)}</span>`;
  }
  const initial = esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  return `<span class="avatar ${size}" style="--c:${esc(color)};color:${textOn(color)}" title="${name}" aria-label="${name}">${initial}</span>`;
}

const sortedProfiles = () =>
  [...state.profiles].sort((a, b) => (a.sort - b.sort) || (a.name || '').localeCompare(b.name || '', 'de'));

// ---------- Start ----------
async function init() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!configured) {
    app.innerHTML = `<div class="center-card"><h1>FamilienApp</h1>
      <p>Noch nicht eingerichtet: Bitte in <b>config.js</b> die Supabase-Adresse und den Schlüssel eintragen.</p></div>`;
    return;
  }
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  sb.auth.onAuthStateChange((_event, session) => {
    const before = state.session?.user?.id;
    state.session = session;
    if (before !== session?.user?.id) start();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.session) loadAll().then(render).catch(fail);
  });
  start();
}

const startView = new URLSearchParams(location.search).get('view');
if (['home', 'todos', 'calendar', 'food', 'board', 'profile'].includes(startView)) state.view = startView;

async function start() {
  if (!state.session) {
    state.channel?.unsubscribe();
    state.channel = null;
    renderLogin();
    return;
  }
  app.innerHTML = '<div class="center-card"><p>Lade …</p></div>';
  try {
    await loadAll();
    subscribe();
    render();
  } catch (err) {
    fail(err);
  }
}

async function loadAll() {
  const uid = state.session.user.id;
  const [p, t] = await Promise.all([
    sb.from('profiles').select('*'),
    sb.from('todos').select('*').order('created_at'),
  ]);
  if (p.error) throw p.error;
  if (t.error) throw t.error;
  state.profiles = p.data;
  state.todos = t.data;
  // Version 2: Termine und Geburtstage (Tabellen evtl. noch nicht angelegt)
  const [ev, bd] = await Promise.all([
    sb.from('events').select('*'),
    sb.from('birthdays').select('*'),
  ]);
  state.calMissing = !!(ev.error || bd.error);
  if (state.calMissing) console.warn('Kalender-Tabellen fehlen', ev.error || bd.error);
  state.events = ev.data || [];
  state.birthdays = bd.data || [];
  // Essensplan (nur die letzten 60 Tage und die Zukunft laden)
  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const [di, mp] = await Promise.all([
    sb.from('dishes').select('*'),
    sb.from('meal_plan').select('*').gte('date', since),
  ]);
  state.mealsMissing = !!(di.error || mp.error);
  if (state.mealsMissing) console.warn('Essensplan-Tabellen fehlen', di.error || mp.error);
  state.dishes = di.data || [];
  state.mealPlan = mp.data || [];
  // Pinnwand
  const nt = await sb.from('notes').select('*');
  state.notesMissing = !!nt.error;
  state.notes = nt.data || [];
  const oldNotes = state.notes.filter((n) => !n.pinned && n.created_at < board.cutoffISO());
  if (oldNotes.length) {
    state.notes = state.notes.filter((n) => !oldNotes.includes(n));
    sb.from('notes').delete().in('id', oldNotes.map((n) => n.id)).then(() => {});
  }
  board.initSeen();
  state.me = profileById(uid);
  if (!state.me) {
    const name = (state.session.user.email || '').split('@')[0];
    const { data, error } = await sb.from('profiles').insert({ id: uid, name }).select().single();
    if (error) throw error;
    state.profiles.push(data);
    state.me = data;
  }
  // Erledigte (nicht wiederkehrende) Aufgaben nach 30 Tagen aufräumen
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
  const old = state.todos.filter((x) => x.done && x.done_at && x.done_at < cutoff);
  if (old.length) {
    state.todos = state.todos.filter((x) => !old.includes(x));
    sb.from('todos').delete().in('id', old.map((x) => x.id)).then(() => {});
  }
}

function subscribe() {
  state.channel?.unsubscribe();
  state.channel = sb.channel('familie')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'todos' }, (pl) => {
      applyChange(state.todos, pl);
      if (state.view === 'todos' || state.view === 'home') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, (pl) => {
      applyChange(state.events, pl);
      if (state.view === 'calendar') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'birthdays' }, (pl) => {
      applyChange(state.birthdays, pl);
      if (state.view === 'calendar') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'dishes' }, (pl) => {
      applyChange(state.dishes, pl);
      if (state.view === 'food') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_plan' }, (pl) => {
      const key = (pl.new && pl.new.date) || (pl.old && pl.old.date);
      state.mealPlan = state.mealPlan.filter((x) => x.date !== key);
      if (pl.eventType !== 'DELETE') state.mealPlan.push(pl.new);
      if (state.view === 'food') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, (pl) => {
      applyChange(state.notes, pl);
      if (state.view !== 'profile') render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, (pl) => {
      applyChange(state.profiles, pl);
      state.me = profileById(state.session.user.id) || state.me;
      if (state.view !== 'profile') render();
    })
    .subscribe();
}

function applyChange(list, pl) {
  if (pl.eventType === 'DELETE') {
    const i = list.findIndex((x) => x.id === pl.old.id);
    if (i >= 0) list.splice(i, 1);
    return;
  }
  const i = list.findIndex((x) => x.id === pl.new.id);
  if (i >= 0) list[i] = pl.new; else list.push(pl.new);
}

// ---------- Login ----------
function renderLogin() {
  app.innerHTML = `
    <form class="center-card login" id="login">
      <div class="logo">🏠</div>
      <h1>FamilienApp</h1>
      <label>E-Mail<input type="email" name="email" autocomplete="username" required></label>
      <label>Passwort<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="primary" type="submit">Anmelden</button>
      <p class="error" id="login-error"></p>
    </form>`;
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({
      email: String(f.get('email')).trim(),
      password: String(f.get('password')),
    });
    btn.disabled = false;
    if (error) {
      $('#login-error').textContent = /invalid/i.test(error.message)
        ? 'E-Mail oder Passwort stimmt nicht.' : error.message;
    }
  });
}

// ---------- Rahmen ----------
function render() {
  if (!state.session || !state.me) return;
  const views = {
    home: ['Heute', homeHTML],
    todos: ['To-dos', todosHTML],
    board: ['Pinnwand', board.boardHTML],
    calendar: ['Kalender', cal.calendarHTML],
    food: ['Essensplan', meals.mealsHTML],
    profile: ['Mein Profil', profileHTML],
  };
  const [title, html] = views[state.view] || views.todos;
  const main = html();
  app.innerHTML = `
    <header class="topbar">
      <h1>${title}</h1>
      <button class="icon-btn" data-act="nav" data-view="profile" aria-label="Mein Profil">${avatar(state.me, 'sm')}</button>
    </header>
    <main class="content">${main}</main>
    ${state.view === 'todos' || (state.view === 'calendar' && !state.calMissing) ? '<button class="fab" data-act="new" aria-label="Neu">+</button>' : ''}
    <nav class="tabbar">
      ${tab('home', '🏠', 'Heute')}
      ${tab('todos', '✓', 'To-dos')}
      ${tab('calendar', '📅', 'Kalender')}
      ${tab('food', '🍽', 'Essen')}
      ${tab('board', '📌', 'Pinnwand')}
    </nav>`;
  if (state.view === 'profile') bindProfile();
  if (state.view === 'board') board.bindBoard();
  updateBadge();
}

function tab(view, icon, label) {
  const active = state.view === view ? ' active' : '';
  const badge = view === 'board' && state.view !== 'board' ? board.unreadCount() : 0;
  return `<button class="tab${active}" data-act="nav" data-view="${view}">
    <span class="ti">${icon}${badge ? `<b class="badge">${badge}</b>` : ''}</span><span>${label}</span></button>`;
}

// ---------- Startseite „Heute“ ----------
function homeCard(view, title, body) {
  return `<section class="home-card">
    <button class="home-head" data-act="nav" data-view="${view}"><h3>${title}</h3><span aria-hidden="true">›</span></button>
    ${body}</section>`;
}

function homeHTML() {
  const today = todayStr();
  const me = state.me;
  const h = new Date().getHours();
  const greet = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
  let html = `<div class="hello">${avatar(me, 'md')}<div><h2>${greet}, ${esc(me.name)}!</h2>
    <p class="muted">${formatLong(today).replace('Heute · ', '')}</p></div></div>`;

  if (!state.calMissing) {
    const ev = cal.dayItems(today);
    html += homeCard('calendar', '📅 Heute im Kalender',
      ev.length ? cal.itemsListHTML(ev) : '<p class="muted none">Keine Termine heute.</p>');
  }

  // Nur Überfälliges, Heutiges, die nächsten 2 Tage und To-dos ohne Datum
  const horizon = addDays(today, 2);
  const soon = (t) => !t.due || t.due <= horizon;
  const myOpen = state.todos.filter((t) => myPartOpen(t, me.id));
  const mine = myOpen.filter(soon).sort(todoSort);
  const later = myOpen.length - mine.length;
  const others = state.todos.filter((t) => !t.done && !isMine(t, me.id) && soon(t)).length;
  const extra = [
    later ? `${later} ${later === 1 ? 'spätere Aufgabe' : 'spätere Aufgaben'} von dir` : '',
    others ? `${others} ${others === 1 ? 'Aufgabe' : 'Aufgaben'} der anderen` : '',
  ].filter(Boolean).join(' · ');
  html += homeCard('todos', '✓ Meine Aufgaben',
    (mine.length ? `<ul class="todos">${mine.map((t) => todoItem(t, today)).join('')}</ul>` : '<p class="muted none">Alles erledigt 🎉</p>')
    + (extra ? `<p class="muted small more">+ ${extra} (unter To-dos)</p>` : ''));

  if (!state.mealsMissing) {
    const p = state.mealPlan.find((x) => x.date === today);
    const dish = p && (state.dishes.find((d) => d.id === p.dish_id)?.name || p.dish_name);
    const cook = p?.cook ? profileById(p.cook) : null;
    html += homeCard('food', '🍽 Heute gibt’s',
      dish ? `<div class="home-meal"><b>${esc(dish)}</b>${cook ? `<span class="muted">👩‍🍳 ${esc(cook.name)} kocht</span>` : ''}${p.note ? `<span class="muted">${esc(p.note)}</span>` : ''}</div>`
        : '<p class="muted none">Noch nichts geplant. Antippen zum Planen.</p>');
  }

  if (!state.notesMissing) {
    const notes = board.sortedNotes().slice(0, 2);
    const unread = board.unreadCount();
    html += homeCard('board', `📌 Pinnwand${unread ? ` <span class="badge inline">${unread} neu</span>` : ''}`,
      notes.length ? `<ul class="notes compact">${notes.map((n) => board.noteHTML(n, true)).join('')}</ul>` : '<p class="muted none">Keine Nachrichten.</p>');
  }

  if (!state.calMissing) {
    const bdays = cal.upcomingBirthdays(today, 14);
    if (bdays.length) {
      html += homeCard('calendar', '🎂 Geburtstage in den nächsten 2 Wochen', `<ul class="bday-list">${bdays.map((it) =>
        `<li><span>🎂 <b>${esc(it.b.name)}</b>${it.age != null ? ` wird ${it.age}` : ''}</span><span class="muted">${formatDue(it.date, today)}</span></li>`).join('')}</ul>`);
    }
    const tomorrow = addDays(today, 1);
    const evT = cal.dayItems(tomorrow).filter((it) => it.kind === 'event');
    if (evT.length) html += homeCard('calendar', '🌙 Morgen', cal.itemsListHTML(evT));
  }
  return html;
}

// ---------- To-dos ----------
function todosHTML() {
  const today = todayStr();
  const list = state.todos.filter((t) => state.filter === 'all' || assigneesOf(t).includes(state.filter));
  const chips = [`<button class="chip${state.filter === 'all' ? ' active' : ''}" data-act="filter" data-id="all">Alle</button>`]
    .concat(sortedProfiles().map((p) =>
      `<button class="chip${state.filter === p.id ? ' active' : ''}" data-act="filter" data-id="${p.id}" style="--c:${esc(p.color)}">
        ${avatar(p, 'xs')}<span>${esc(p.name)}</span></button>`)).join('');

  const byGroup = {};
  for (const t of list) (byGroup[bucket(t, today)] ||= []).push(t);
  const sortFn = todoSort;

  let html = `<div class="chips">${chips}</div>`;
  let open = 0;
  for (const [key, label] of GROUPS) {
    const items = (byGroup[key] || []).sort(sortFn);
    if (!items.length) continue;
    open += items.length;
    html += `<section class="group ${key}"><h2>${label} <span class="count">${items.length}</span></h2>
      <ul class="todos">${items.map((t) => todoItem(t, today)).join('')}</ul></section>`;
  }
  if (!open) {
    html += `<div class="empty"><div class="big">🎉</div><p>Nichts zu tun${state.filter === 'all' ? '' : ' für ' + esc(profileById(state.filter)?.name)}.</p>
      <p class="muted">Mit + legst du eine neue Aufgabe an.</p></div>`;
  }
  const done = (byGroup.done || []).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
  if (done.length) {
    html += `<section class="group done"><button class="toggle-done" data-act="toggle-done">
      ${state.showDone ? '▾' : '▸'} Erledigt <span class="count">${done.length}</span></button>
      ${state.showDone ? `<ul class="todos">${done.map((t) => todoItem(t, today)).join('')}</ul>` : ''}</section>`;
  }
  return html;
}

// Mehrere Personen pro To-do: leer = für alle (einer erledigt es),
// mehrere = jeder hakt seinen Teil ab.
const assigneesOf = (t) => (t.assignees && t.assignees.length ? t.assignees : (t.assignee ? [t.assignee] : []));
const doneListOf = (t) => t.done_list || [];
const isMine = (t, uid) => { const a = assigneesOf(t); return !a.length || a.includes(uid); };
const myPartOpen = (t, uid) => !t.done && isMine(t, uid) && !(assigneesOf(t).length > 1 && doneListOf(t).includes(uid));
const todoSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.created_at.localeCompare(b.created_at);

function todoItem(t, today) {
  const people = assigneesOf(t).map(profileById).filter(Boolean);
  const multi = people.length > 1;
  const dl = doneListOf(t);
  const meta = [];
  if (t.due && !t.done) meta.push(`<span class="due ${bucket(t, today)}">${formatDue(t.due, today)}</span>`);
  if (t.repeat !== 'none') meta.push(`<span>↻ ${repeatLabel(t.repeat, t.repeat_days)}${t.rotate && !multi ? ' · reihum' : ''}</span>`);
  if (multi && !t.done) {
    const open = people.filter((p) => !dl.includes(p.id)).map((p) => p.name);
    if (dl.length) meta.push(`<span>noch offen: ${esc(open.join(', '))}</span>`);
  }
  if (t.done) {
    const by = profileById(t.done_by);
    meta.push(`<span>erledigt${by && !multi ? ' von ' + esc(by.name) : ''}</span>`);
  }
  if (t.note) meta.push('<span title="Notiz">📝</span>');
  const color = people[0]?.color || '#9AA3B2';
  const mineDone = multi && dl.includes(state.me.id) && !t.done;
  const progress = multi && !t.done && dl.length ? `${dl.length}/${people.length}` : '';
  const faces = people.length
    ? people.map((p) => `<span class="face${multi && dl.includes(p.id) ? ' part-done' : ''}">${avatar(p, 'sm')}</span>`).join('')
    : avatar(null, 'sm');
  return `<li class="todo${t.done ? ' is-done' : ''}${mineDone ? ' mine-done' : ''}" data-id="${t.id}" style="--c:${esc(color)}">
    <button class="check" data-act="toggle" aria-label="${t.done ? 'Wieder öffnen' : 'Erledigt'}">${t.done || mineDone ? '✓' : progress}</button>
    <div class="body" data-act="edit">
      <div class="title">${esc(t.title)}</div>
      ${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}
    </div>
    <div class="faces" data-act="edit">${faces}</div>
  </li>`;
}

// Kleine Bestätigungsabfrage
function confirmDialog(title, text = '', okLabel = 'Ja, erledigt') {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'dialog-backdrop';
    d.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      <div class="actions"><span class="spacer"></span>
        <button type="button" class="ghost" data-r="0">Abbrechen</button>
        <button type="button" class="primary" data-r="1">${esc(okLabel)}</button></div></div>`;
    document.body.appendChild(d);
    requestAnimationFrame(() => d.classList.add('open'));
    const finish = (v) => { d.classList.remove('open'); setTimeout(() => d.remove(), 200); resolve(v); };
    d.addEventListener('click', (e) => {
      if (e.target === d) return finish(false);
      const b = e.target.closest('[data-r]');
      if (b) finish(b.dataset.r === '1');
    });
  });
}

async function toggleTodo(id, li) {
  const t = state.todos.find((x) => x.id === id);
  if (!t) return;
  const uid = state.me.id;
  const people = assigneesOf(t);
  const multi = people.length > 1;
  const dl = doneListOf(t);
  const names = (ids) => ids.map((x) => profileById(x)?.name).filter(Boolean).join(', ');
  const now = new Date().toISOString();
  let patch;
  let msg = '';

  // To-dos für bestimmte Personen dürfen nur diese abhaken
  if (people.length && !people.includes(uid)) {
    const list = names(people).replace(/, ([^,]*)$/, ' und $1');
    toast(`Das ist die Aufgabe von ${list}.`, 3500);
    return;
  }

  if (t.done) {
    if (!(await confirmDialog(`„${t.title}“ wieder öffnen?`, '', 'Wieder öffnen'))) return;
    patch = { done: false, done_at: null, done_by: null, done_list: [] };
  } else if (multi && people.includes(uid) && dl.includes(uid)) {
    if (!(await confirmDialog(`Deinen Teil von „${t.title}“ wieder öffnen?`, '', 'Wieder öffnen'))) return;
    patch = { done_list: dl.filter((x) => x !== uid) };
  } else {
    const partial = multi && people.includes(uid);
    const newList = partial ? [...dl, uid] : dl;
    const allDone = !partial || people.every((x) => newList.includes(x));
    let question = `„${t.title}“ als erledigt markieren?`;
    let hint = '';
    if (partial && !allDone) {
      question = `Deinen Teil von „${t.title}“ als erledigt markieren?`;
      hint = `Danach fehlt noch: ${names(people.filter((x) => !newList.includes(x)))}`;
    } else if (!people.length) {
      hint = 'Das To-do ist für alle und damit für alle erledigt.';
    }
    if (!(await confirmDialog(question, hint))) return;

    if (!allDone) {
      patch = { done_list: newList };
      msg = 'Dein Teil ist erledigt ✓';
    } else if (t.repeat !== 'none') {
      const due = nextDue(t.due, t.repeat, t.repeat_days);
      let next = people;
      if (t.rotate && people.length === 1) {
        const all = sortedProfiles();
        const i = all.findIndex((p) => p.id === people[0]);
        next = [all[(i + 1) % all.length]?.id ?? people[0]];
      }
      patch = { due, assignees: next, assignee: next.length === 1 ? next[0] : null, done_list: [], last_done_at: now, last_done_by: uid };
      const np = t.rotate && next.length === 1 ? profileById(next[0]) : null;
      msg = `Erledigt ✓ Nächstes Mal: ${formatDue(due)}${np ? ' · ' + np.name : ''}`;
    } else {
      patch = { done: true, done_at: now, done_by: uid, done_list: newList };
      msg = 'Erledigt ✓';
    }
  }
  li?.classList.add('checking');
  const backup = { ...t };
  setTimeout(async () => {
    Object.assign(t, patch);
    render();
    if (msg) toast(msg);
    const { error } = await sb.from('todos').update(patch).eq('id', id);
    if (error) { Object.assign(t, backup); render(); fail(error); }
  }, li ? 250 : 0);
}

// App-Symbol: Punkt/Zahl, solange eigene To-dos offen sind (wo das Handy es unterstützt)
function updateBadge() {
  if (!('setAppBadge' in navigator) || !state.me) return;
  const today = todayStr();
  const n = state.todos.filter((t) => myPartOpen(t, state.me.id) && (!t.due || t.due <= today)).length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- Formular (Sheet) ----------
function openSheet(todo) {
  const isNew = !todo;
  const t = todo || {
    title: '', note: '',
    assignees: [state.filter !== 'all' ? state.filter : state.me.id],
    due: '', repeat: 'none', repeat_days: 3, rotate: false,
  };
  const today = todayStr();
  const people = sortedProfiles();
  const sheet = document.createElement('div');
  sheet.className = 'sheet-backdrop';
  sheet.innerHTML = `
    <form class="sheet" novalidate>
      <div class="grip"></div>
      <h2>${isNew ? 'Neue Aufgabe' : 'Aufgabe bearbeiten'}</h2>
      <input class="big-input" name="title" placeholder="Was ist zu tun?" value="${esc(t.title)}" maxlength="200" required>
      <textarea name="note" placeholder="Notiz (optional)" rows="2">${esc(t.note || '')}</textarea>

      <div class="field-label">Für wen?</div>
      <div class="people">
        ${people.map((p) => `<label class="person"><input type="checkbox" name="assignees" value="${p.id}" ${assigneesOf(t).includes(p.id) ? 'checked' : ''}>
          ${avatar(p, 'md')}<span>${esc(p.name)}</span></label>`).join('')}
        <label class="person"><input type="checkbox" name="alle" ${!isNew && !assigneesOf(t).length ? 'checked' : ''}>
          ${avatar(null, 'md')}<span>Alle</span></label>
      </div>
      <p class="muted small who-hint"></p>

      <div class="field-label">Wann?</div>
      <div class="row">
        <input type="date" name="due" value="${esc(t.due || '')}">
        <button type="button" class="pill" data-due="${today}">Heute</button>
        <button type="button" class="pill" data-due="${nextDue(today, 'daily')}">Morgen</button>
        <button type="button" class="pill" data-due="">Kein Datum</button>
      </div>

      <div class="field-label">Wiederholen</div>
      <div class="row">
        <select name="repeat">
          ${[['none', 'Nie'], ['daily', 'Täglich'], ['weekly', 'Wöchentlich'], ['days', 'Alle X Tage'], ['monthly', 'Monatlich']]
            .map(([v, l]) => `<option value="${v}" ${t.repeat === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <label class="days ${t.repeat === 'days' ? '' : 'hidden'}">alle <input type="number" name="repeat_days" min="1" max="365" value="${Number(t.repeat_days) || 3}"> Tage</label>
      </div>
      <label class="switch rotate-switch ${t.repeat === 'none' ? 'hidden' : ''}">
        <input type="checkbox" name="rotate" ${t.rotate ? 'checked' : ''}>
        <span>Reihum: nach dem Erledigen ist die nächste Person dran</span>
      </label>

      <div class="actions">
        ${isNew ? '' : '<button type="button" class="danger" data-act="delete">Löschen</button>'}
        <span class="spacer"></span>
        <button type="button" class="ghost" data-act="cancel">Abbrechen</button>
        <button type="submit" class="primary">Speichern</button>
      </div>
    </form>`;
  document.body.appendChild(sheet);
  requestAnimationFrame(() => sheet.classList.add('open'));
  const form = $('form', sheet);
  if (isNew) setTimeout(() => form.elements.title.focus(), 200);

  const close = () => { sheet.classList.remove('open'); setTimeout(() => sheet.remove(), 250); };
  sheet.addEventListener('click', async (e) => {
    if (e.target === sheet) return close();
    const dueBtn = e.target.closest('[data-due]');
    if (dueBtn) { form.elements.due.value = dueBtn.dataset.due; return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'delete') {
      if (!confirm('Aufgabe wirklich löschen?')) return;
      const { error } = await sb.from('todos').delete().eq('id', todo.id);
      if (error) return fail(error);
      state.todos = state.todos.filter((x) => x.id !== todo.id);
      close(); render(); toast('Gelöscht');
    }
  });
  const picked = () => [...form.querySelectorAll('input[name=assignees]:checked')].map((x) => x.value);
  const alle = form.elements.alle;
  const updateWho = () => {
    const n = picked().length;
    const hint = $('.who-hint', form);
    hint.classList.remove('error');
    hint.textContent = alle.checked ? '🏠 Für alle: Einer hakt ab, dann ist es für alle erledigt.'
      : n > 1 ? 'Jede ausgewählte Person hakt ihren Teil selbst ab.'
      : n === 1 ? '' : 'Bitte „Alle“ oder Personen auswählen.';
    $('.rotate-switch', form).classList.toggle('hidden', form.elements.repeat.value === 'none' || n !== 1);
  };
  // Entweder „Alle“ oder Personen
  alle.addEventListener('change', () => {
    if (alle.checked) form.querySelectorAll('input[name=assignees]').forEach((x) => { x.checked = false; });
    updateWho();
  });
  form.querySelectorAll('input[name=assignees]').forEach((x) => x.addEventListener('change', () => {
    if (x.checked) alle.checked = false;
    updateWho();
  }));
  form.elements.repeat.addEventListener('change', () => {
    $('.days', form).classList.toggle('hidden', form.elements.repeat.value !== 'days');
    updateWho();
  });
  updateWho();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = form.elements.title.value.trim();
    if (!title) { form.elements.title.focus(); form.elements.title.classList.add('invalid'); return; }
    const repeat = form.elements.repeat.value;
    const assignees = alle.checked ? [] : picked();
    if (!alle.checked && !assignees.length) {
      const hint = $('.who-hint', form);
      hint.textContent = 'Bitte „Alle“ oder mindestens eine Person auswählen.';
      hint.classList.add('error');
      hint.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const data = {
      title,
      note: form.elements.note.value.trim() || null,
      assignees,
      assignee: assignees.length === 1 ? assignees[0] : null,
      done_list: isNew ? [] : doneListOf(todo).filter((x) => assignees.includes(x)),
      due: form.elements.due.value || (repeat !== 'none' ? today : null),
      repeat,
      repeat_days: repeat === 'days' ? Math.max(1, Number(form.elements.repeat_days.value) || 1) : null,
      rotate: repeat !== 'none' && assignees.length === 1 && form.elements.rotate.checked,
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const res = isNew
      ? await sb.from('todos').insert(data).select().single()
      : await sb.from('todos').update(data).eq('id', todo.id).select().single();
    btn.disabled = false;
    if (res.error) return fail(res.error);
    applyChange(state.todos, { eventType: 'UPDATE', new: res.data });
    close(); render();
  });
}

// ---------- Profil ----------
function profileHTML() {
  const d = state.draft || (state.draft = { ...state.me });
  return `
    <div class="profile">
      <div class="preview">${avatar(d, 'xl')}</div>
      <label class="field-label" for="p-name">Name</label>
      <input id="p-name" class="big-input" value="${esc(d.name)}" maxlength="40">

      <div class="field-label">Meine Farbe</div>
      <div class="swatches">
        ${COLORS.map((c) => `<button class="swatch${d.color?.toLowerCase() === c.toLowerCase() ? ' active' : ''}" data-color="${c}" style="--c:${c}" aria-label="Farbe ${c}"></button>`).join('')}
        <label class="swatch custom" title="Eigene Farbe" style="--c:${esc(d.color)}"><input type="color" id="p-color" value="${esc(d.color)}"><span>+</span></label>
      </div>

      <div class="field-label">Mein Avatar</div>
      <div class="emojis">
        <button class="emoji-btn${!d.avatar_url && !d.avatar_emoji ? ' active' : ''}" data-emoji="" title="Anfangsbuchstabe">${esc((d.name || '?').charAt(0).toUpperCase())}</button>
        ${EMOJIS.map((e) => `<button class="emoji-btn${!d.avatar_url && d.avatar_emoji === e ? ' active' : ''}" data-emoji="${e}">${e}</button>`).join('')}
      </div>
      <div class="row">
        <button class="ghost" id="p-photo-btn">📷 Foto wählen</button>
        <input type="file" id="p-file" accept="image/*" hidden>
      </div>

      <button class="primary wide" id="p-save">Speichern</button>

      <div class="box push-box">
        <b>🔔 Erinnerungen auf diesem Gerät</b>
        <p class="muted small" id="push-status">Prüfe …</p>
        <div class="row" id="push-actions"></div>
        <p class="muted small">Du bekommst: deine Aufgaben morgens um 7 Uhr, Termine am Vorabend und eine Stunde vorher, Geburtstage, neue Pinnwand-Nachrichten.</p>
      </div>

      <details class="box">
        <summary>Passwort ändern</summary>
        <input type="password" id="p-pass" placeholder="Neues Passwort (mind. 6 Zeichen)" autocomplete="new-password">
        <button class="ghost" id="p-pass-btn">Passwort speichern</button>
      </details>

      <details class="box">
        <summary>App auf dem Handy installieren</summary>
        <p><b>Android (Chrome):</b> Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.</p>
        <p><b>iPhone (Safari):</b> Teilen-Symbol → „Zum Home-Bildschirm“.</p>
      </details>

      <div class="field-label">Familie</div>
      <ul class="family-list">
        ${sortedProfiles().map((p) => `<li>${avatar(p, 'sm')}<span>${esc(p.name)}</span></li>`).join('')}
      </ul>

      <button class="ghost wide" id="p-logout">Abmelden</button>
      <p class="muted small center">FamilienApp · Version 5.1</p>
    </div>`;
}

function refreshPreview() {
  const d = state.draft;
  $('.preview').innerHTML = avatar(d.photoPreview ? { ...d, avatar_url: d.photoPreview } : d, 'xl');
  document.querySelectorAll('.swatch[data-color]').forEach((b) =>
    b.classList.toggle('active', b.dataset.color.toLowerCase() === (d.color || '').toLowerCase()));
  $('.swatch.custom').style.setProperty('--c', d.color);
  document.querySelectorAll('.emoji-btn').forEach((b) =>
    b.classList.toggle('active', !d.avatar_url && !d.photoPreview && (b.dataset.emoji || null) === (d.avatar_emoji || null)));
}

function bindProfile() {
  const d = state.draft;
  $('#p-name').addEventListener('input', (e) => { d.name = e.target.value; refreshPreview(); });
  $('#p-color').addEventListener('input', (e) => { d.color = e.target.value; refreshPreview(); });
  document.querySelectorAll('.swatch[data-color]').forEach((b) =>
    b.addEventListener('click', () => { d.color = b.dataset.color; refreshPreview(); }));
  document.querySelectorAll('.emoji-btn').forEach((b) =>
    b.addEventListener('click', () => {
      d.avatar_emoji = b.dataset.emoji || null;
      d.avatar_url = null; d.photoBlob = null; d.photoPreview = null;
      refreshPreview();
    }));
  $('#p-photo-btn').addEventListener('click', () => $('#p-file').click());
  $('#p-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      d.photoBlob = await squareImage(file, 320);
      d.photoPreview = URL.createObjectURL(d.photoBlob);
      d.avatar_emoji = null;
      refreshPreview();
    } catch (err) { fail('Bild konnte nicht gelesen werden'); }
  });
  $('#p-save').addEventListener('click', saveProfile);
  $('#p-pass-btn').addEventListener('click', async () => {
    const pw = $('#p-pass').value;
    if (pw.length < 6) return toast('Mindestens 6 Zeichen');
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return fail(error);
    $('#p-pass').value = '';
    toast('Passwort geändert ✓');
  });
  $('#p-logout').addEventListener('click', () => sb.auth.signOut());
  updatePushBox();
}

async function updatePushBox() {
  const st = await push.status().catch(() => 'unsupported');
  const el = $('#push-status');
  const actions = $('#push-actions');
  if (!el || !actions) return;
  const texts = {
    on: '✅ Aktiv auf diesem Gerät.',
    off: 'Aus. Tippe auf „Einschalten“.',
    denied: 'Benachrichtigungen sind für diese App in den Handy-Einstellungen blockiert. Bitte dort erlauben.',
    unsupported: 'Dieses Gerät oder dieser Browser unterstützt keine Benachrichtigungen.',
    'ios-install': 'Auf dem iPhone funktionieren Erinnerungen nur, wenn die App über Safari → Teilen → „Zum Home-Bildschirm“ installiert und von dort geöffnet wird.',
  };
  el.textContent = texts[st];
  actions.innerHTML = st === 'on'
    ? '<button class="ghost" data-push="test">Test</button><button class="ghost" data-push="off">Ausschalten</button>'
    : st === 'off' ? '<button class="primary" data-push="on">Einschalten</button>' : '';
  actions.querySelectorAll('[data-push]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      if (b.dataset.push === 'on') await push.enable();
      if (b.dataset.push === 'off') await push.disable();
      if (b.dataset.push === 'test') await push.test();
    } catch (err) { fail(err); }
    updatePushBox();
  }));
}

async function saveProfile() {
  const d = state.draft;
  const me = state.me;
  const btn = $('#p-save');
  btn.disabled = true;
  try {
    let avatar_url = d.avatar_url || null;
    if (d.photoBlob) {
      const path = `${me.id}/avatar-${Date.now()}.jpg`;
      const up = await sb.storage.from('avatars').upload(path, d.photoBlob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      avatar_url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    }
    const patch = {
      name: (d.name || '').trim() || me.name,
      color: d.color,
      avatar_emoji: avatar_url ? null : (d.avatar_emoji || null),
      avatar_url,
    };
    const { data, error } = await sb.from('profiles').update(patch).eq('id', me.id).select().single();
    if (error) throw error;
    // altes Foto entfernen
    if (me.avatar_url && me.avatar_url !== avatar_url) {
      const old = me.avatar_url.split('/avatars/')[1];
      if (old) sb.storage.from('avatars').remove([decodeURIComponent(old)]).then(() => {});
    }
    applyChange(state.profiles, { eventType: 'UPDATE', new: data });
    state.me = data;
    state.draft = null;
    render();
    toast('Profil gespeichert ✓');
  } catch (err) {
    fail(err);
  } finally {
    btn.disabled = false;
  }
}

function squareImage(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img,
        (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.85);
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ---------- Klicks ----------
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'note-pin' || act === 'note-del') { board.handleBoardAction(act, el); return; }
  if (cal.handleCalAction(act, el)) return;
  if (meals.handleMealAction(act, el)) return;
  const li = el.closest('.todo');
  if (act === 'nav') {
    state.view = el.dataset.view;
    state.draft = null;
    render();
    window.scrollTo(0, 0);
  } else if (act === 'filter') {
    state.filter = el.dataset.id;
    render();
  } else if (act === 'toggle') {
    toggleTodo(li.dataset.id, li);
  } else if (act === 'edit') {
    openSheet(state.todos.find((x) => x.id === li.dataset.id));
  } else if (act === 'new') {
    if (state.view === 'calendar') cal.openNew(); else openSheet(null);
  } else if (act === 'toggle-done') {
    state.showDone = !state.showDone;
    render();
  }
});

cal.setup({ state, sb, avatar, esc, toast, fail, render, sortedProfiles, profileById, applyChange });
cal.initCal();
board.setup({ state, sb, avatar, esc, toast, fail, render, profileById, applyChange });
push.setup({ state, sb, toast, fail });
meals.setup({ state, sb, avatar, esc, toast, fail, render, sortedProfiles, profileById, applyChange });
meals.initMeals();

init().catch((err) => {
  console.error(err);
  app.innerHTML = `<div class="center-card"><h1>FamilienApp</h1><p class="error">Fehler beim Start:</p><pre style="white-space:pre-wrap">${esc(err?.message || err)}</pre></div>`;
});
