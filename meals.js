// Essensplan: Wochenübersicht + Gerichteliste
import { todayStr, addDays, weekStart, isoWeek, shortDay, formatLong, diffDays } from './dates.js';

let C; // Kontext aus app.js
export function setup(ctx) { C = ctx; }

const NEW = '__new__';

export function initMeals() {
  C.state.mealWeek ||= weekStart(todayStr());
}

const byName = (a, b) => a.name.localeCompare(b.name, 'de');
const dishById = (id) => C.state.dishes.find((d) => d.id === id) || null;
const planFor = (date) => C.state.mealPlan.find((p) => p.date === date) || null;
const dishName = (p) => (p && (dishById(p.dish_id)?.name || p.dish_name)) || '';

// ---------- Ansicht ----------
export function mealsHTML() {
  const { esc, avatar } = C;
  if (C.state.mealsMissing) {
    return `<div class="empty"><div class="big">🛠️</div><p><b>Noch ein Schritt fehlt:</b></p>
      <p class="muted">Bitte die Datei <b>update-v3.sql</b> einmal im Supabase SQL Editor ausführen und die App neu laden.</p></div>`;
  }
  const start = C.state.mealWeek;
  const today = todayStr();
  const isThisWeek = start === weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const end = days[6];
  const sd = shortDay(start);
  const ed = shortDay(end);

  const rows = days.map((d) => {
    const p = planFor(d);
    const name = dishName(p);
    const cook = p?.cook ? C.profileById(p.cook) : null;
    const { wd, label } = shortDay(d);
    return `<li class="meal${d === today ? ' today' : ''}${d < today ? ' past' : ''}" data-act="meal-edit" data-date="${d}">
      <div class="meal-day"><b>${wd}</b><span>${label}</span></div>
      <div class="meal-body">
        ${name ? `<div class="title">${esc(name)}</div>` : '<div class="title add">+ Gericht wählen</div>'}
        ${p?.note ? `<div class="meta">${esc(p.note)}</div>` : ''}
      </div>
      ${cook ? `<div class="cook" title="Kocht: ${esc(cook.name)}">👩‍🍳${avatar(cook, 'xs')}</div>` : ''}
    </li>`;
  }).join('');

  return `
    <div class="cal-head">
      <button class="icon-btn nav-btn" data-act="meal-prev" aria-label="Vorige Woche">‹</button>
      <h2>KW ${isoWeek(start)}<small>${sd.label} – ${ed.label}</small></h2>
      <button class="icon-btn nav-btn" data-act="meal-next" aria-label="Nächste Woche">›</button>
      <span class="spacer"></span>
      ${isThisWeek ? '' : '<button class="pill" data-act="meal-today">Diese Woche</button>'}
    </div>
    <ul class="meals">${rows}</ul>
    <button class="ghost wide" data-act="dishes">📖 Gerichteliste bearbeiten (${C.state.dishes.length})</button>`;
}

export function handleMealAction(act, el) {
  const s = C.state;
  if (act === 'meal-prev' || act === 'meal-next') {
    s.mealWeek = addDays(s.mealWeek, act === 'meal-next' ? 7 : -7);
    C.render();
  } else if (act === 'meal-today') {
    s.mealWeek = weekStart(todayStr());
    C.render();
  } else if (act === 'meal-edit') {
    openMealSheet(el.dataset.date);
  } else if (act === 'dishes') {
    openDishList();
  } else {
    return false;
  }
  return true;
}

// ---------- Hilfen für Sheets ----------
function makeSheet(html) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = `<form class="sheet" novalidate><div class="grip"></div>${html}</form>`;
  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));
  const close = () => { backdrop.classList.remove('open'); setTimeout(() => backdrop.remove(), 250); };
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  return { backdrop, form: backdrop.querySelector('form'), close };
}

function dishOptions(selectedId) {
  const { esc } = C;
  return `<option value="">– kein Gericht –</option>
    ${[...C.state.dishes].sort(byName).map((d) => `<option value="${d.id}" ${d.id === selectedId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
    <option value="${NEW}">➕ Neues Gericht …</option>`;
}

async function addDish(name) {
  const clean = name.trim();
  if (!clean) return null;
  const existing = C.state.dishes.find((d) => d.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const { data, error } = await C.sb.from('dishes').insert({ name: clean }).select().single();
  if (error) { C.fail(error); return null; }
  C.applyChange(C.state.dishes, { eventType: 'INSERT', new: data });
  return data;
}

// Vorschlag: zufälliges Gericht, das in den letzten 14 Tagen nicht dran war
function suggestion(date) {
  const recent = new Set(C.state.mealPlan
    .filter((p) => p.dish_id && Math.abs(diffDays(p.date, date)) <= 14)
    .map((p) => p.dish_id));
  const pool = C.state.dishes.filter((d) => !recent.has(d.id));
  const list = pool.length ? pool : C.state.dishes;
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

// ---------- Tag bearbeiten ----------
function openMealSheet(date) {
  const { esc, avatar } = C;
  const p = planFor(date);
  const { form, close } = makeSheet(`
    <h2>🍽 ${formatLong(date)}</h2>
    <div class="field-label">Gericht</div>
    <div class="row">
      <select name="dish">${dishOptions(p?.dish_id)}</select>
      <button type="button" class="pill" data-act="random" title="Zufälliger Vorschlag">🎲</button>
    </div>
    <div class="row new-dish hidden">
      <input name="newdish" placeholder="Name des neuen Gerichts" maxlength="100" style="flex:1">
      <button type="button" class="primary" data-act="add-dish">Hinzufügen</button>
    </div>
    <div class="field-label">Wer kocht? <span class="muted">(optional)</span></div>
    <div class="people">
      ${C.sortedProfiles().map((x) => `<label class="person"><input type="radio" name="cook" value="${x.id}" ${p?.cook === x.id ? 'checked' : ''}>
        ${avatar(x, 'md')}<span>${esc(x.name)}</span></label>`).join('')}
      <label class="person"><input type="radio" name="cook" value="" ${!p?.cook ? 'checked' : ''}>${avatar(null, 'md')}<span>offen</span></label>
    </div>
    <input name="note" placeholder="Notiz, z. B. „Oma kommt zum Essen“" value="${esc(p?.note || '')}" maxlength="200" class="plain-input">
    <div class="actions">
      ${p ? '<button type="button" class="danger" data-act="clear">Leeren</button>' : ''}
      <span class="spacer"></span>
      <button type="button" class="ghost" data-act="cancel">Abbrechen</button>
      <button type="submit" class="primary">Speichern</button>
    </div>`);
  const f = form.elements;
  const newRow = form.querySelector('.new-dish');
  let lastDish = p?.dish_id || '';

  f.dish.addEventListener('change', () => {
    if (f.dish.value === NEW) {
      newRow.classList.remove('hidden');
      f.newdish.focus();
    } else {
      lastDish = f.dish.value;
      newRow.classList.add('hidden');
    }
  });

  const doAdd = async () => {
    const d = await addDish(f.newdish.value);
    if (!d) { f.newdish.focus(); return; }
    f.dish.innerHTML = dishOptions(d.id);
    lastDish = d.id;
    f.newdish.value = '';
    newRow.classList.add('hidden');
    C.toast(`„${d.name}“ ist jetzt in der Liste ✓`);
  };
  f.newdish.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });

  form.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'add-dish') doAdd();
    if (act === 'random') {
      const d = suggestion(date);
      if (!d) return C.toast('Die Gerichteliste ist noch leer');
      f.dish.value = d.id; lastDish = d.id; newRow.classList.add('hidden');
    }
    if (act === 'clear') {
      const { error } = await C.sb.from('meal_plan').delete().eq('date', date);
      if (error) return C.fail(error);
      C.state.mealPlan = C.state.mealPlan.filter((x) => x.date !== date);
      close(); C.render();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (f.dish.value === NEW) {
      if (f.newdish.value.trim()) await doAdd(); else f.dish.value = lastDish;
    }
    const dish = dishById(f.dish.value);
    const data = {
      date,
      dish_id: dish?.id || null,
      dish_name: dish?.name || null,
      cook: f.cook.value || null,
      note: f.note.value.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const res = await C.sb.from('meal_plan').upsert(data, { onConflict: 'date' }).select().single();
    btn.disabled = false;
    if (res.error) return C.fail(res.error);
    const i = C.state.mealPlan.findIndex((x) => x.date === date);
    if (i >= 0) C.state.mealPlan[i] = res.data; else C.state.mealPlan.push(res.data);
    close(); C.render();
  });
}

// ---------- Gerichteliste ----------
function openDishList() {
  const { esc } = C;
  const { form, close } = makeSheet(`
    <h2>📖 Unsere Gerichte</h2>
    <div class="row">
      <input name="newdish" placeholder="Neues Gericht" maxlength="100" class="plain-input" style="flex:1">
      <button type="button" class="primary" data-act="add">Hinzufügen</button>
    </div>
    <ul class="dish-list"></ul>
    <div class="actions"><span class="spacer"></span><button type="button" class="ghost" data-act="cancel">Fertig</button></div>`);
  const list = form.querySelector('.dish-list');
  const draw = () => {
    const dishes = [...C.state.dishes].sort(byName);
    list.innerHTML = dishes.length
      ? dishes.map((d) => `<li data-id="${d.id}">
          <input value="${esc(d.name)}" maxlength="100" aria-label="Name">
          <button type="button" class="icon-del" data-act="del" aria-label="${esc(d.name)} löschen">🗑</button></li>`).join('')
      : '<li class="muted">Noch keine Gerichte.</li>';
  };
  draw();

  const add = async () => {
    if (await addDish(form.elements.newdish.value)) { form.elements.newdish.value = ''; draw(); C.render(); }
  };
  form.elements.newdish.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  // Umbenennen beim Verlassen des Feldes
  list.addEventListener('change', async (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const name = e.target.value.trim();
    const d = dishById(li.dataset.id);
    if (!name || !d || name === d.name) { e.target.value = d?.name || ''; return; }
    const { data, error } = await C.sb.from('dishes').update({ name }).eq('id', d.id).select().single();
    if (error) return C.fail(error);
    C.applyChange(C.state.dishes, { eventType: 'UPDATE', new: data });
    C.toast('Umbenannt ✓'); C.render();
  });

  form.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'cancel') close();
    if (act === 'add') add();
    if (act === 'del') {
      const d = dishById(e.target.closest('li').dataset.id);
      if (!d || !confirm(`„${d.name}“ aus der Liste löschen? Bereits geplante Tage behalten den Namen.`)) return;
      const { error } = await C.sb.from('dishes').delete().eq('id', d.id);
      if (error) return C.fail(error);
      C.state.dishes = C.state.dishes.filter((x) => x.id !== d.id);
      draw(); C.render();
    }
  });
  form.addEventListener('submit', (e) => e.preventDefault());
}
