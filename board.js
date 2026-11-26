// Pinnwand: kurze Nachrichten an alle
import { relTime } from './dates.js';

let C;
export function setup(ctx) { C = ctx; }

const KEEP_DAYS = 21; // nicht angepinnte Zettel verschwinden nach 3 Wochen
const SEEN_KEY = 'familienapp.boardSeen';

export function sortedNotes() {
  return [...C.state.notes].sort((a, b) =>
    (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at));
}

export function cutoffISO() {
  return new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
}

// ---------- ungelesen ----------
function seenAt() {
  try { return localStorage.getItem(SEEN_KEY) || ''; } catch { return ''; }
}
export function markSeen() {
  try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch { /* egal */ }
}
export function unreadCount() {
  const seen = seenAt();
  if (!seen) return 0;
  return C.state.notes.filter((n) => n.created_at > seen && n.author !== C.state.me?.id).length;
}
export function initSeen() {
  if (!seenAt()) markSeen();
}

// ---------- Ansicht ----------
export function noteHTML(n, compact = false) {
  const { esc, avatar } = C;
  const who = C.profileById(n.author);
  return `<li class="note${n.pinned ? ' pinned' : ''}" data-id="${n.id}" style="--c:${esc(who?.color || '#9AA3B2')}">
    <div class="note-head">
      ${avatar(who, 'sm')}
      <div class="note-who"><b>${esc(who?.name || 'Unbekannt')}</b><span>${relTime(n.created_at)}</span></div>
      ${n.pinned ? '<span class="pin-badge" title="angepinnt">📌</span>' : ''}
      ${compact ? '' : `<button class="icon-del" data-act="note-pin" aria-label="${n.pinned ? 'Loslösen' : 'Anpinnen'}">${n.pinned ? '📍' : '📌'}</button>
      <button class="icon-del" data-act="note-del" aria-label="Löschen">🗑</button>`}
    </div>
    <div class="note-text">${esc(n.text)}</div>
  </li>`;
}

export function boardHTML() {
  if (C.state.notesMissing) {
    return `<div class="empty"><div class="big">🛠️</div><p><b>Noch ein Schritt fehlt:</b></p>
      <p class="muted">Bitte die Datei <b>update-v4.sql</b> einmal im Supabase SQL Editor ausführen und die App neu laden.</p></div>`;
  }
  markSeen();
  const notes = sortedNotes();
  return `
    <form class="compose" id="compose">
      <textarea name="text" rows="2" maxlength="1000" placeholder="Nachricht an alle …"></textarea>
      <div class="row">
        <label class="switch inline"><input type="checkbox" name="pinned"><span>📌 anpinnen</span></label>
        <span class="spacer"></span>
        <button class="primary" type="submit">Senden</button>
      </div>
    </form>
    ${notes.length ? `<ul class="notes">${notes.map((n) => noteHTML(n)).join('')}</ul>`
      : '<div class="empty"><div class="big">📌</div><p>Noch keine Nachrichten.</p></div>'}
    <p class="muted small center">Nicht angepinnte Zettel verschwinden nach ${KEEP_DAYS} Tagen.</p>`;
}

export function bindBoard() {
  const form = document.getElementById('compose');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = form.elements.text.value.trim();
    if (!text) return form.elements.text.focus();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const { data, error } = await C.sb.from('notes')
      .insert({ text, pinned: form.elements.pinned.checked }).select().single();
    btn.disabled = false;
    if (error) return C.fail(error);
    C.applyChange(C.state.notes, { eventType: 'INSERT', new: data });
    C.render();
  });
}

export async function handleBoardAction(act, el) {
  if (act !== 'note-pin' && act !== 'note-del') return false;
  const id = el.closest('.note')?.dataset.id;
  const n = C.state.notes.find((x) => x.id === id);
  if (!n) return true;
  if (act === 'note-pin') {
    const { data, error } = await C.sb.from('notes').update({ pinned: !n.pinned }).eq('id', id).select().single();
    if (error) { C.fail(error); return true; }
    C.applyChange(C.state.notes, { eventType: 'UPDATE', new: data });
  } else {
    if (!confirm('Diese Nachricht löschen?')) return true;
    const { error } = await C.sb.from('notes').delete().eq('id', id);
    if (error) { C.fail(error); return true; }
    C.state.notes = C.state.notes.filter((x) => x.id !== id);
  }
  C.render();
  return true;
}
