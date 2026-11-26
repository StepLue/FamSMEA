// @ts-nocheck
// FamilienApp – Erinnerungs-Dienst (Supabase Edge Function „erinnerungen“)
// Wird alle 15 Minuten vom Zeitplan aufgerufen und verschickt fällige Benachrichtigungen.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

// --- LOGIK START ---
const TZ = 'Europe/Berlin';
const pad = (n) => String(n).padStart(2, '0');
const toStr = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return toStr(d); };
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 86400000);
const addMonths = (s, n) => {
  const d = parse(s);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d.getUTCDate(), last));
  return toStr(t);
};
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const fmtDate = (s) => { const d = parse(s); return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}.${d.getUTCMonth() + 1}.`; };
const hm = (t) => (t ? String(t).slice(0, 5) : '');
const minutesOf = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

export function berlinNow(date = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function occursOn(ev, day) {
  const s = ev.start_date;
  if (s > day || (ev.repeat_until && day > ev.repeat_until)) return false;
  switch (ev.repeat) {
    case 'weekly': return diffDays(day, s) % 7 === 0;
    case 'biweekly': return diffDays(day, s) % 14 === 0;
    case 'monthly':
    case 'yearly': {
      const step = ev.repeat === 'yearly' ? 12 : 1;
      const a = parse(s); const b = parse(day);
      const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
      return months % step === 0 && addMonths(s, months) === day;
    }
    default: return s === day;
  }
}

function birthdayOn(b, day) {
  const d = parse(day);
  const y = d.getUTCFullYear();
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const bd = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
  return d.getUTCMonth() + 1 === b.month && d.getUTCDate() === bd ? { age: b.year ? y - b.year : null } : null;
}

// Liefert die fälligen Erinnerungen: [{ key, users, payload }]
export function collect({ profiles, events, birthdays, todos, notes, sent }, now) {
  const out = [];
  const all = profiles.map((p) => p.id);
  const nameOf = (id) => profiles.find((p) => p.id === id)?.name || 'Jemand';
  const add = (key, users, payload) => { if (!sent.has(key) && users.length) out.push({ key, users, payload: { tag: key, ...payload } }); };
  const today = now.date;
  const tomorrow = addDays(today, 1);
  const awake = now.minutes >= 7 * 60 && now.minutes < 22 * 60;
  const evening = now.minutes >= 18 * 60 && now.minutes < 22 * 60;
  const who = (ev) => (ev.participants && ev.participants.length ? ev.participants : all);

  for (const ev of events) {
    // 1 Stunde vorher
    if (ev.start_time && occursOn(ev, today)) {
      const diff = minutesOf(ev.start_time) - now.minutes;
      if (diff > 0 && diff <= 75) {
        add(`ev1h:${ev.id}:${today}`, who(ev), {
          title: `⏰ Um ${hm(ev.start_time)}: ${ev.title}`,
          body: ev.location ? `📍 ${ev.location}` : 'Gleich geht’s los.',
          view: 'calendar',
        });
      }
    }
    // Am Vorabend
    if (evening && occursOn(ev, tomorrow)) {
      add(`evday:${ev.id}:${tomorrow}`, who(ev), {
        title: `📅 Morgen: ${ev.title}`,
        body: [ev.start_time ? `${hm(ev.start_time)} Uhr` : 'ganztägig', ev.location].filter(Boolean).join(' · '),
        view: 'calendar',
      });
    }
  }

  // Aufgaben: morgens einmal pro Person
  if (awake) {
    for (const uid of all) {
      const list = todos.filter((t) => !t.done && t.due && t.due <= today && (t.assignee === uid || !t.assignee));
      if (!list.length) continue;
      const overdue = list.filter((t) => t.due < today).length;
      const names = list.slice(0, 4).map((t) => t.title).join(', ') + (list.length > 4 ? ` und ${list.length - 4} weitere` : '');
      add(`todo:${today}:${uid}`, [uid], {
        title: `✓ ${list.length === 1 ? 'Deine Aufgabe' : `Deine ${list.length} Aufgaben`} für heute`,
        body: names + (overdue ? ` (${overdue} überfällig)` : ''),
        view: 'todos',
      });
    }
  }

  // Geburtstage
  for (const b of birthdays) {
    const t = birthdayOn(b, today);
    if (t && awake) {
      add(`bday0:${b.id}:${today}`, all, {
        title: `🎂 Heute hat ${b.name} Geburtstag!`,
        body: t.age != null ? `${b.name} wird ${t.age}. Glückwünsche nicht vergessen!` : 'Glückwünsche nicht vergessen!',
        view: 'calendar',
      });
    }
    const in3 = addDays(today, 3);
    const t3 = birthdayOn(b, in3);
    if (t3 && evening) {
      add(`bday3:${b.id}:${in3}`, all, {
        title: `🎁 In 3 Tagen: ${b.name}`,
        body: `${t3.age != null ? `wird ${t3.age}, ` : ''}am ${fmtDate(in3)} – schon an ein Geschenk gedacht?`,
        view: 'calendar',
      });
    }
  }

  // Neue Pinnwand-Nachrichten (der letzten 12 Stunden)
  if (awake) {
    const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
    for (const n of notes) {
      if (n.created_at < since) continue;
      const text = n.text.length > 140 ? n.text.slice(0, 137) + '…' : n.text;
      add(`note:${n.id}`, all.filter((u) => u !== n.author), {
        title: `📌 ${nameOf(n.author)} an der Pinnwand`,
        body: text,
        view: 'board',
      });
    }
  }
  return out;
}
// --- LOGIK ENDE ---

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) {
    return new Response('Nicht erlaubt', { status: 401 });
  }
  const key = Deno.env.get('SB_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(Deno.env.get('SUPABASE_URL'), key, { auth: { persistSession: false } });
  webpush.setVapidDetails('https://steplue.github.io/FamSMEA/', Deno.env.get('VAPID_PUBLIC_KEY'), Deno.env.get('VAPID_PRIVATE_KEY'));

  const now = berlinNow();
  const weekAgo = new Date(Date.now() - 10 * 86400000).toISOString();
  const [p, s, e, b, t, n, l] = await Promise.all([
    db.from('profiles').select('id, name'),
    db.from('push_subscriptions').select('*'),
    db.from('events').select('*'),
    db.from('birthdays').select('*'),
    db.from('todos').select('id, title, due, done, assignee').eq('done', false),
    db.from('notes').select('id, text, author, created_at').gte('created_at', new Date(Date.now() - 12 * 3600 * 1000).toISOString()),
    db.from('reminder_log').select('key').gte('sent_at', weekAgo),
  ]);
  const firstError = [p, s, e, b, t, n, l].find((r) => r.error)?.error;
  if (firstError) return Response.json({ ok: false, error: firstError.message }, { status: 500 });

  const due = collect({
    profiles: p.data, events: e.data, birthdays: b.data, todos: t.data, notes: n.data,
    sent: new Set(l.data.map((x) => x.key)),
  }, now);

  let sentCount = 0;
  const dead = new Set();
  for (const r of due) {
    const body = JSON.stringify(r.payload);
    for (const sub of s.data.filter((x) => r.users.includes(x.user_id))) {
      if (dead.has(sub.endpoint)) continue;
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, { TTL: 6 * 3600 });
        sentCount++;
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) dead.add(sub.endpoint);
        else console.error('Push fehlgeschlagen', err?.statusCode, err?.body || err?.message);
      }
    }
  }
  if (due.length) await db.from('reminder_log').upsert(due.map((r) => ({ key: r.key })), { onConflict: 'key' });
  if (dead.size) await db.from('push_subscriptions').delete().in('endpoint', [...dead]);
  await db.from('reminder_log').delete().lt('sent_at', new Date(Date.now() - 30 * 86400000).toISOString());

  return Response.json({ ok: true, berlin: now, reminders: due.length, pushes: sentCount, removedDevices: dead.size });
});
