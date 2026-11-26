-- FamilienApp – Update auf Version 4 (Pinnwand und Erinnerungen)
-- Einmal im Supabase SQL Editor ausführen. Bestehende Daten bleiben erhalten.

-- ============ Pinnwand ============
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  text        text not null,
  author      uuid references public.profiles(id) on delete set null default auth.uid(),
  pinned      boolean not null default false,
  created_at  timestamptz not null default now()
);

grant select, insert, update, delete on public.notes to authenticated;
alter table public.notes enable row level security;
drop policy if exists "Familie: Pinnwand" on public.notes;
create policy "Familie: Pinnwand" on public.notes for all to authenticated using (true) with check (true);

do $$ begin
  begin alter publication supabase_realtime add table public.notes; exception when duplicate_object then null; end;
end $$;

-- ============ Erinnerungen: Geräte für Benachrichtigungen ============
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
alter table public.push_subscriptions enable row level security;
drop policy if exists "Eigene Geräte" on public.push_subscriptions;
create policy "Eigene Geräte" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Merkt sich, welche Erinnerung schon verschickt wurde (nur für den Erinnerungs-Dienst)
create table if not exists public.reminder_log (
  key      text primary key,
  sent_at  timestamptz not null default now()
);
alter table public.reminder_log enable row level security;

-- Für den Zeitplan (alle 15 Minuten) werden zwei Erweiterungen gebraucht
create extension if not exists pg_cron;
create extension if not exists pg_net;
