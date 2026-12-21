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

-- Orga-Bereich: Bettenplan, Zimmerwünsche und Löschen von Gerichten nur für Organisatoren
create table organisatoren (email text primary key);
alter table organisatoren enable row level security;
revoke all on organisatoren from anon, authenticated;
insert into organisatoren(email) values ('matswigger2001@gmail.com');

create or replace function ist_orga() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organisatoren where lower(email) = lower(coalesce(auth.jwt()->>'email', '')));
$$;
grant execute on function ist_orga() to anon, authenticated;

create table zimmerwuensche (
  teilnehmer_id uuid primary key references teilnehmer(id) on delete cascade,
  wuensche text[] not null default '{}',
  bett_vorliebe text,
  updated_at timestamptz default now()
);
alter table zimmerwuensche enable row level security;
create policy "orga" on zimmerwuensche for all to authenticated using (ist_orga()) with check (ist_orga());
grant select, insert, update, delete on zimmerwuensche to authenticated;

create or replace function wuensche_setzen(tid uuid, w text[], vorliebe text default null)
returns void language sql security definer set search_path = public as $$
  insert into zimmerwuensche(teilnehmer_id, wuensche, bett_vorliebe, updated_at)
  values (tid, coalesce(w[1:5], '{}'), vorliebe, now())
  on conflict (teilnehmer_id) do update set wuensche = excluded.wuensche, bett_vorliebe = excluded.bett_vorliebe, updated_at = now();
$$;
revoke all on function wuensche_setzen(uuid, text[], text) from public;
grant execute on function wuensche_setzen(uuid, text[], text) to anon, authenticated;

create table bettbelegung (
  bett_id uuid primary key references betten(id) on delete cascade,
  teilnehmer_id uuid not null unique references teilnehmer(id) on delete cascade
);
alter table bettbelegung enable row level security;
create policy "orga" on bettbelegung for all to authenticated using (ist_orga()) with check (ist_orga());
grant select, insert, update, delete on bettbelegung to authenticated;

alter publication supabase_realtime add table zimmerwuensche, bettbelegung;

alter table teilnehmer drop column zimmerwuensche, drop column bett_id;

drop policy "alle" on zimmer; drop policy "alle" on betten;
create policy "lesen" on zimmer for select to anon, authenticated using (true);
create policy "orga" on zimmer for all to authenticated using (ist_orga()) with check (ist_orga());
create policy "lesen" on betten for select to anon, authenticated using (true);
create policy "orga" on betten for all to authenticated using (ist_orga()) with check (ist_orga());

-- Gerichte: alle dürfen lesen und vorschlagen, abstimmen nur über die Funktion, löschen/ändern nur Orga
drop policy "alle" on gerichte;
create policy "lesen" on gerichte for select to anon, authenticated using (true);
create policy "vorschlagen" on gerichte for insert to anon, authenticated with check (stimmen = 1);
create policy "orga" on gerichte for all to authenticated using (ist_orga()) with check (ist_orga());
revoke update, delete on gerichte from anon;
create or replace function gericht_stimme(gid uuid, delta int default 1)
returns void language sql security definer set search_path = public as $$
  update gerichte set stimmen = greatest(stimmen + case when delta >= 0 then 1 else -1 end, 0) where id = gid;
$$;

-- Gerichte: Ja/Nein-Abstimmung
alter table gerichte add column nein int not null default 0;
drop function gericht_stimme(uuid, int);
create or replace function gericht_stimme(gid uuid, art text, delta int)
returns void language sql security definer set search_path = public as $$
  update gerichte set
    stimmen = case when art = 'ja' then greatest(stimmen + sign(delta)::int, 0) else stimmen end,
    nein = case when art = 'nein' then greatest(nein + sign(delta)::int, 0) else nein end
  where id = gid;
$$;
revoke all on function gericht_stimme(uuid, text, int) from public;
grant execute on function gericht_stimme(uuid, text, int) to anon, authenticated;
drop policy "vorschlagen" on gerichte;
create policy "vorschlagen" on gerichte for insert to anon, authenticated with check (stimmen = 1 and nein = 0);
