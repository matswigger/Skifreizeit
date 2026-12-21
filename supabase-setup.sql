-- Skifreizeit-App: Tabellen anlegen
-- In Supabase: SQL Editor > New query > alles einfügen > Run

create table zimmer (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  etage text,
  sortierung int default 0,
  created_at timestamptz default now()
);

create table betten (
  id uuid primary key default gen_random_uuid(),
  zimmer_id uuid not null references zimmer(id) on delete cascade,
  bezeichnung text not null,          -- z.B. "Doppelbett links", "Stockbett oben"
  created_at timestamptz default now()
);

create table teilnehmer (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  wohnort text,                        -- Startort für die Anreise
  anreise date,
  abreise date,
  reiseart text not null default 'offen'
    check (reiseart in ('offen','fahrer','mitfahrer','zug','sonstiges')),
  auto_id uuid,                        -- bei Mitfahrern: in welchem Auto
  bett_id uuid unique references betten(id) on delete set null,
  notiz text,
  created_at timestamptz default now()
);

create table autos (
  id uuid primary key default gen_random_uuid(),
  fahrer_id uuid not null references teilnehmer(id) on delete cascade,
  start_ort text,
  abfahrt timestamptz,
  freie_plaetze int not null default 3,
  rueckfahrt timestamptz,
  notiz text,
  created_at timestamptz default now()
);

alter table teilnehmer
  add constraint teilnehmer_auto_fk foreign key (auto_id) references autos(id) on delete set null;

-- Zugriff: Jeder mit dem Link darf lesen und schreiben (Freundeskreis-App, kein Login)
alter table zimmer     enable row level security;
alter table betten     enable row level security;
alter table teilnehmer enable row level security;
alter table autos      enable row level security;

create policy "alle" on zimmer     for all to anon, authenticated using (true) with check (true);
create policy "alle" on betten     for all to anon, authenticated using (true) with check (true);
create policy "alle" on teilnehmer for all to anon, authenticated using (true) with check (true);
create policy "alle" on autos      for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on zimmer, betten, teilnehmer, autos to anon, authenticated;

-- Live-Aktualisierung: Änderungen erscheinen sofort bei allen
alter publication supabase_realtime add table zimmer, betten, teilnehmer, autos;

-- Erweiterung: Anmeldung, Zimmerwünsche, Essen, Züge
alter table autos alter column abfahrt type timestamp, alter column rueckfahrt type timestamp;
alter table teilnehmer
  add column sportart text check (sportart in ('ski','snowboard','beides','keins')),
  add column lernen boolean not null default false,
  add column lernen_notiz text,
  add column zimmerwuensche text[] not null default '{}',
  add column zug_nummer text, add column zug_von text, add column zug_abfahrt timestamp,
  add column zug_bahnhof text, add column zug_ankunft timestamp,
  add column rueck_zug_nummer text, add column rueck_zug_abfahrt timestamp;

create table gerichte (
  id uuid primary key default gen_random_uuid(),
  name text not null, beschreibung text, von text,
  stimmen int not null default 1,
  created_at timestamptz default now()
);
alter table gerichte enable row level security;
create policy "alle" on gerichte for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on gerichte to anon, authenticated;
alter publication supabase_realtime add table gerichte;

create or replace function gericht_stimme(gid uuid, delta int default 1)
returns void language sql security invoker set search_path = public as $$
  update gerichte set stimmen = greatest(stimmen + case when delta >= 0 then 1 else -1 end, 0) where id = gid;
$$;
grant execute on function gericht_stimme(uuid, int) to anon, authenticated;

-- Erweiterung: Ausrüstungsverleih
create table leihe (
  id uuid primary key default gen_random_uuid(),
  teilnehmer_id uuid not null unique references teilnehmer(id) on delete cascade,
  was text not null check (was in ('ski','snowboard')),
  schuhe boolean not null default true, helm boolean not null default false, stoecke boolean not null default true,
  schuhgroesse text, koerpergroesse_cm int, notiz text,
  created_at timestamptz default now()
);
alter table leihe enable row level security;
create policy "alle" on leihe for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on leihe to anon, authenticated;
alter publication supabase_realtime add table leihe;
