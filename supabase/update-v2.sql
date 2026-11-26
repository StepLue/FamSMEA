-- FamilienApp – Update auf Version 2 (Termine und Geburtstage)
-- Einmal im Supabase SQL Editor ausführen. Bestehende Daten bleiben erhalten.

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
