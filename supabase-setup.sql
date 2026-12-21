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
