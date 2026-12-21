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

-- Persönliche PIN
-- Persönliche PIN: nur die Person selbst (oder die Orga) darf ihre Einträge ändern
create table pins (
  teilnehmer_id uuid primary key references teilnehmer(id) on delete cascade,
  pin_hash text not null,
  created_at timestamptz default now()
);
alter table pins enable row level security;
revoke all on pins from anon, authenticated;

create table pin_fehlversuche (teilnehmer_id uuid not null, zeit timestamptz not null default now());
alter table pin_fehlversuche enable row level security;
revoke all on pin_fehlversuche from anon, authenticated;

-- Wer ist laut mitgeschickter Person+PIN der Absender? (null, wenn nicht bestätigt)
create or replace function ich() returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare h json; pid uuid; pin text;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  if h is null then return null; end if;
  begin pid := (h->>'x-person')::uuid; exception when others then return null; end;
  pin := h->>'x-pin';
  if pid is null or pin is null then return null; end if;
  if (select count(*) from pin_fehlversuche where teilnehmer_id = pid and zeit > now() - interval '15 minutes') >= 10 then return null; end if;
  if exists (select 1 from pins where teilnehmer_id = pid and pin_hash = crypt(pin, pin_hash)) then return pid; end if;
  return null;
end $$;
grant execute on function ich() to anon, authenticated;

create or replace function hat_pin(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from pins where teilnehmer_id = tid) $$;
grant execute on function hat_pin(uuid) to anon, authenticated;

create or replace function pin_setzen(tid uuid, pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if pin !~ '^\d{4,8}$' then raise exception 'Die PIN muss aus 4 bis 8 Ziffern bestehen.'; end if;
  if exists (select 1 from pins where teilnehmer_id = tid) and not (ist_orga() or ich() = tid) then
    raise exception 'Für diese Person gibt es schon eine PIN.';
  end if;
  insert into pins(teilnehmer_id, pin_hash) values (tid, crypt(pin, gen_salt('bf')))
  on conflict (teilnehmer_id) do update set pin_hash = excluded.pin_hash;
end $$;
grant execute on function pin_setzen(uuid, text) to anon, authenticated;

create or replace function pin_pruefen(tid uuid, pin text) returns boolean
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if (select count(*) from pin_fehlversuche where teilnehmer_id = tid and zeit > now() - interval '15 minutes') >= 10 then
    raise exception 'Zu viele falsche Versuche. Bitte in 15 Minuten nochmal probieren.';
  end if;
  if exists (select 1 from pins where teilnehmer_id = tid and pin_hash = crypt(pin, pin_hash)) then return true; end if;
  insert into pin_fehlversuche(teilnehmer_id) values (tid);
  return false;
end $$;
grant execute on function pin_pruefen(uuid, text) to anon, authenticated;

-- Mitfahrer ein- und austragen: die Person selbst, der Fahrer des Autos oder die Orga
create or replace function mitfahrer_setzen(tid uuid, aid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := ich(); alt uuid;
begin
  select a.fahrer_id into alt from teilnehmer t join autos a on a.id = t.auto_id where t.id = tid;
  if not (ist_orga() or me = tid
          or (aid is not null and me = (select fahrer_id from autos where id = aid))
          or (aid is null and me = alt)) then
    raise exception 'Das darfst nur die Person selbst (mit PIN) oder die Orga ändern.';
  end if;
  update teilnehmer set auto_id = aid, reiseart = case when aid is null then reiseart else 'mitfahrer' end where id = tid;
end $$;
grant execute on function mitfahrer_setzen(uuid, uuid) to anon, authenticated;

-- Zimmerwünsche nur für sich selbst (oder solange noch keine PIN gesetzt ist)
create or replace function wuensche_setzen(tid uuid, w text[], vorliebe text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (ist_orga() or ich() = tid or not exists (select 1 from pins where teilnehmer_id = tid)) then
    raise exception 'Das darfst nur die Person selbst (mit PIN) oder die Orga ändern.';
  end if;
  insert into zimmerwuensche(teilnehmer_id, wuensche, bett_vorliebe, updated_at)
  values (tid, coalesce(w[1:5], '{}'), vorliebe, now())
  on conflict (teilnehmer_id) do update set wuensche = excluded.wuensche, bett_vorliebe = excluded.bett_vorliebe, updated_at = now();
end $$;

-- Regeln für Teilnehmer, Autos, Verleih
drop policy "alle" on teilnehmer;
create policy "lesen" on teilnehmer for select to anon, authenticated using (true);
create policy "anmelden" on teilnehmer for insert to anon, authenticated with check (true);
create policy "selbst aendern" on teilnehmer for update to anon, authenticated using (ist_orga() or ich() = id) with check (ist_orga() or ich() = id);
create policy "selbst loeschen" on teilnehmer for delete to anon, authenticated using (ist_orga() or ich() = id);

drop policy "alle" on autos;
create policy "lesen" on autos for select to anon, authenticated using (true);
create policy "eigenes auto" on autos for insert to anon, authenticated with check (ist_orga() or ich() = fahrer_id);
create policy "eigenes auto aendern" on autos for update to anon, authenticated using (ist_orga() or ich() = fahrer_id) with check (ist_orga() or ich() = fahrer_id);
create policy "eigenes auto loeschen" on autos for delete to anon, authenticated using (ist_orga() or ich() = fahrer_id);

drop policy "alle" on leihe;
create policy "lesen" on leihe for select to anon, authenticated using (true);
create policy "eigene leihe" on leihe for insert to anon, authenticated with check (ist_orga() or ich() = teilnehmer_id);
create policy "eigene leihe aendern" on leihe for update to anon, authenticated using (ist_orga() or ich() = teilnehmer_id) with check (ist_orga() or ich() = teilnehmer_id);
create policy "eigene leihe loeschen" on leihe for delete to anon, authenticated using (ist_orga() or ich() = teilnehmer_id);

-- =====================================================================
-- Master-PIN und PIN-Liste im Header x-pins (Stand 21.12.2026)
-- Der Browser schickt x-pins = {"<teilnehmer_id>": "<pin>"}.
-- darf(owner): Orga, oder PIN der Person selbst, oder eine Master-PIN.
-- =====================================================================
alter table pins add column if not exists ist_master boolean not null default false;
-- Master festlegen (per Hand): update pins set ist_master = true where teilnehmer_id = '<id>';

create or replace function public.darf(owner uuid) returns boolean
language plpgsql stable security definer set search_path to 'public','extensions' as $$
declare h json; m json; k text; v text;
begin
  if ist_orga() then return true; end if;
  if owner is null then return false; end if;
  h := nullif(current_setting('request.headers', true), '')::json;
  if h is null or h->>'x-pins' is null then return false; end if;
  begin m := (h->>'x-pins')::json; exception when others then return false; end;
  for k, v in select * from json_each_text(m) loop
    if (select count(*) from pin_fehlversuche where teilnehmer_id::text = k and zeit > now() - interval '15 minutes') >= 10 then continue; end if;
    if k = owner::text and exists (select 1 from pins where teilnehmer_id = owner and pin_hash = crypt(v, pin_hash)) then return true; end if;
    if exists (select 1 from pins where ist_master and teilnehmer_id::text = k and pin_hash = crypt(v, pin_hash)) then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.master_ids() returns setof uuid
language sql stable security definer set search_path to 'public' as
$$ select teilnehmer_id from pins where ist_master $$;

drop function if exists public.pin_pruefen(uuid, text);
create function public.pin_pruefen(tid uuid, pin text) returns text
language plpgsql security definer set search_path to 'public','extensions' as $$
begin
  if (select count(*) from pin_fehlversuche where teilnehmer_id = tid and zeit > now() - interval '15 minutes') >= 10 then
    raise exception 'Zu viele falsche Versuche. Bitte in 15 Minuten nochmal probieren.';
  end if;
  if exists (select 1 from pins where teilnehmer_id = tid and pin_hash = crypt(pin, pin_hash)) then return tid::text; end if;
  if exists (select 1 from pins where ist_master and pin_hash = crypt(pin, pin_hash)) then
    return (select teilnehmer_id::text from pins where ist_master and pin_hash = crypt(pin, pin_hash) limit 1);
  end if;
  insert into pin_fehlversuche(teilnehmer_id) values (tid);
  return null;
end $$;

create or replace function public.pin_setzen(tid uuid, pin text) returns void
language plpgsql security definer set search_path to 'public','extensions' as $$
begin
  if pin !~ '^\d{4,8}$' then raise exception 'Die PIN muss aus 4 bis 8 Ziffern bestehen.'; end if;
  if exists (select 1 from pins where teilnehmer_id = tid) and not darf(tid) then
    raise exception 'Für diese Person gibt es schon eine PIN.';
  end if;
  insert into pins(teilnehmer_id, pin_hash) values (tid, crypt(pin, gen_salt('bf')))
  on conflict (teilnehmer_id) do update set pin_hash = excluded.pin_hash;
end $$;

create or replace function public.mitfahrer_setzen(tid uuid, aid uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare alt uuid;
begin
  select a.fahrer_id into alt from teilnehmer t join autos a on a.id = t.auto_id where t.id = tid;
  if not (darf(tid)
          or (aid is not null and darf((select fahrer_id from autos where id = aid)))
          or (aid is null and darf(alt))) then
    raise exception 'Das darfst nur die Person selbst (mit PIN) oder die Orga ändern.';
  end if;
  update teilnehmer set auto_id = aid, reiseart = case when aid is null then reiseart else 'mitfahrer' end where id = tid;
end $$;

create or replace function public.wuensche_setzen(tid uuid, w text[], vorliebe text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not (darf(tid) or not exists (select 1 from pins where teilnehmer_id = tid)) then
    raise exception 'Das darfst nur die Person selbst (mit PIN) oder die Orga ändern.';
  end if;
  insert into zimmerwuensche(teilnehmer_id, wuensche, bett_vorliebe, updated_at)
  values (tid, coalesce(w[1:5], '{}'), vorliebe, now())
  on conflict (teilnehmer_id) do update set wuensche = excluded.wuensche, bett_vorliebe = excluded.bett_vorliebe, updated_at = now();
end $$;

grant execute on function public.master_ids(), public.pin_pruefen(uuid, text) to anon, authenticated;
-- Update/Delete-Policies auf teilnehmer (darf(id)), autos (darf(fahrer_id)) und leihe (darf(teilnehmer_id)).
-- Alte Funktionen ich() und pin_passt() wurden entfernt.

-- =====================================================================
-- Skikurs (21.12.2026): wer braucht einen Kurs / will einen Tag Kurs
-- =====================================================================
create table public.kurse (
  id uuid primary key default gen_random_uuid(),
  teilnehmer_id uuid not null unique references public.teilnehmer(id) on delete cascade,
  sport text not null check (sport in ('ski','snowboard')),
  art text not null check (art in ('brauche','tag')),
  notiz text,
  created_at timestamptz not null default now()
);
alter table public.kurse enable row level security;
create policy "lesen" on public.kurse for select to anon, authenticated using (true);
create policy "eigener kurs" on public.kurse for insert to anon, authenticated with check (darf(teilnehmer_id));
create policy "eigener kurs aendern" on public.kurse for update to anon, authenticated using (darf(teilnehmer_id)) with check (darf(teilnehmer_id));
create policy "eigener kurs loeschen" on public.kurse for delete to anon, authenticated using (darf(teilnehmer_id));
grant select, insert, update, delete on public.kurse to anon, authenticated;
alter publication supabase_realtime add table public.kurse;
-- Essen-Tab entfernt; Tabelle gerichte ist leer und wird nicht mehr genutzt.

-- Jeder Name nur einmal (ohne Unterschied bei Groß-/Kleinschreibung und Leerzeichen)
create unique index teilnehmer_name_eindeutig on public.teilnehmer (lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));
