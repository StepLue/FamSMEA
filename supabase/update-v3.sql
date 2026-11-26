-- FamilienApp – Update: Essensplan
-- Einmal im Supabase SQL Editor ausführen. Bestehende Daten bleiben erhalten.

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
