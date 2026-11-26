-- FamilienApp – Datenbank-Schema (Version 1)
-- Einmal komplett im Supabase SQL Editor ausführen.

-- ============ Profile ============
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  name         text not null default '',
  color        text not null default '#3D7EA6',
  avatar_url   text,
  avatar_emoji text,
  sort         int  not null default 0,
  created_at   timestamptz not null default now()
);

-- Neues Konto -> Profil automatisch anlegen
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Für Konten, die schon vor dem Schema angelegt wurden
insert into public.profiles (id, name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ============ To-dos ============
create table if not exists public.todos (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  note         text,
  assignee     uuid references public.profiles(id) on delete set null,
  due          date,
  done         boolean not null default false,
  done_at      timestamptz,
  done_by      uuid references public.profiles(id) on delete set null,
  repeat       text not null default 'none'
               check (repeat in ('none', 'daily', 'weekly', 'monthly', 'days')),
  repeat_days  int,
  rotate       boolean not null default false,
  last_done_at timestamptz,
  last_done_by uuid references public.profiles(id) on delete set null,
  created_by   uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

-- ============ Zugriff für angemeldete Nutzer ============
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.todos to authenticated;

-- ============ Rechte (alle dürfen alles) ============
alter table public.profiles enable row level security;
alter table public.todos    enable row level security;

drop policy if exists "Familie liest Profile"   on public.profiles;
drop policy if exists "Eigenes Profil anlegen"  on public.profiles;
drop policy if exists "Eigenes Profil ändern"   on public.profiles;
drop policy if exists "Familie: To-dos"         on public.todos;

create policy "Familie liest Profile"  on public.profiles for select to authenticated using (true);
create policy "Eigenes Profil anlegen" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "Eigenes Profil ändern"  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "Familie: To-dos"        on public.todos for all to authenticated using (true) with check (true);

-- ============ Live-Aktualisierung ============
do $$ begin
  begin alter publication supabase_realtime add table public.todos;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;

-- ============ Avatar-Fotos ============
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "Avatare lesen"     on storage.objects;
drop policy if exists "Avatare hochladen" on storage.objects;
drop policy if exists "Avatare löschen"   on storage.objects;

create policy "Avatare lesen" on storage.objects for select to authenticated
  using (bucket_id = 'avatars');
create policy "Avatare hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Avatare löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ Version 2: Termine und Geburtstage ============

create table if not exists public.events (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  start_date    date not null,
  start_time    time,
  end_time      time,
  location      text,
  note          text,
  participants  uuid[] not null default '{}',
  repeat        text not null default 'none'
                check (repeat in ('none', 'weekly', 'biweekly', 'monthly', 'yearly')),
  repeat_until  date,
  created_by    uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);

create table if not exists public.birthdays (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  day         int not null check (day between 1 and 31),
  month       int not null check (month between 1 and 12),
  year        int,
  note        text,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

grant select, insert, update, delete on public.events    to authenticated;
grant select, insert, update, delete on public.birthdays to authenticated;

alter table public.events    enable row level security;
alter table public.birthdays enable row level security;

drop policy if exists "Familie: Termine"     on public.events;
drop policy if exists "Familie: Geburtstage" on public.birthdays;
create policy "Familie: Termine"     on public.events    for all to authenticated using (true) with check (true);
create policy "Familie: Geburtstage" on public.birthdays for all to authenticated using (true) with check (true);

do $$ begin
  begin alter publication supabase_realtime add table public.events;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.birthdays; exception when duplicate_object then null; end;
end $$;

-- ============ Essensplan ============

create table if not exists public.dishes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists public.meal_plan (
  date        date primary key,
  dish_id     uuid references public.dishes(id) on delete set null,
  dish_name   text,
  cook        uuid references public.profiles(id) on delete set null,
  note        text,
  updated_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at  timestamptz not null default now()
);

grant select, insert, update, delete on public.dishes    to authenticated;
grant select, insert, update, delete on public.meal_plan to authenticated;

alter table public.dishes    enable row level security;
alter table public.meal_plan enable row level security;

drop policy if exists "Familie: Gerichte"    on public.dishes;
drop policy if exists "Familie: Essensplan"  on public.meal_plan;
create policy "Familie: Gerichte"   on public.dishes    for all to authenticated using (true) with check (true);
create policy "Familie: Essensplan" on public.meal_plan for all to authenticated using (true) with check (true);

do $$ begin
  begin alter publication supabase_realtime add table public.dishes;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.meal_plan; exception when duplicate_object then null; end;
end $$;

-- Ein paar Gerichte zum Start (nur wenn die Liste noch leer ist)
insert into public.dishes (name)
select x from unnest(array['Spaghetti Bolognese', 'Pizza', 'Pfannkuchen', 'Schnitzel mit Pommes',
  'Gemüsesuppe', 'Lasagne', 'Fischstäbchen mit Kartoffelpüree', 'Chili con Carne', 'Reste-Essen']) as x
where not exists (select 1 from public.dishes);

-- ============ Version 4: Pinnwand und Erinnerungen ============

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
