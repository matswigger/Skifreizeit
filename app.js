{
const cfg = window.SKI_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TABELLEN = ['teilnehmer', 'autos', 'zimmer', 'betten', 'leihe', 'kurse'];
const SPORT = {ski: 'Ski', snowboard: 'Snowboard', beides: 'Ski & Board', keins: 'Fährt nicht'};
const REISEART = {offen:'Noch offen', fahrer:'Fährt Auto', mitfahrer:'Fährt mit', zug:'Zug', sonstiges:'Sonstiges'};
let orga = false;
// Wer bin ich? {id, pin}. Nur für diese Browser-Sitzung gemerkt (Tab zu = abgemeldet)
try { localStorage.removeItem('ski-ich'); } catch {}
let ich = (() => { try { return JSON.parse(sessionStorage.getItem('ski-ich') || 'null'); } catch { return null; } })();
const merkeIch = v => { ich = v; try { v ? sessionStorage.setItem('ski-ich', JSON.stringify(v)) : sessionStorage.removeItem('ski-ich'); } catch {} };
let masterIds = [];
const KEINRECHT = 'Das darfst nur die Person selbst (mit PIN) oder die Orga ändern.';
let S = {teilnehmer: [], autos: [], zimmer: [], betten: [], gerichte: [], leihe: [], kurse: []};

/* ---------- Datenzugriff: Supabase oder Demo ---------- */
const live = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
let api;
if (live) {
  // Jede Anfrage trägt die eigene Person und PIN mit, die Datenbank prüft sie
  const mitIch = (u, o = {}) => { const h = new Headers(o.headers || {}); if (ich) h.set('x-pins', JSON.stringify({[ich.id]: ich.pin})); return fetch(u, {...o, headers: h}); };
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {global: {fetch: mitIch}});
  const chk = ({data, error}) => { if (error) throw (error.code === '42501' || /row-level|nicht erlaubt/i.test(error.message || '') ? {message: KEINRECHT} : error.code === '23505' && /name/.test(error.message || '') ? {message: 'Diesen Namen gibt es schon. Bitte wähle oben deinen Namen aus oder nimm z. B. deinen Nachnamen dazu.'} : error); return data; };
  const genau = rows => { if (!rows?.length) throw {message: KEINRECHT}; };
  api = {
    async alles() {
      const {data: sess} = await sb.auth.getSession();
      orga = !!sess?.session && !!chk(await sb.rpc('ist_orga'));
      const r = await Promise.all(TABELLEN.map(t => sb.from(t).select('*').order('created_at')));
      TABELLEN.forEach((t, i) => S[t] = chk(r[i]));
      try { masterIds = (chk(await sb.rpc('master_ids')) || []).map(x => typeof x === 'string' ? x : x.master_ids); } catch { masterIds = []; }
      if (orga) {
        const [w, b] = await Promise.all([sb.from('zimmerwuensche').select('*'), sb.from('bettbelegung').select('*')]);
        const W = new Map(chk(w).map(x => [x.teilnehmer_id, x])), B = new Map(chk(b).map(x => [x.teilnehmer_id, x.bett_id]));
        S.teilnehmer = S.teilnehmer.map(p => ({...p, zimmerwuensche: W.get(p.id)?.wuensche || [], bett_vorliebe: W.get(p.id)?.bett_vorliebe || null, bett_id: B.get(p.id) || null}));
      }
    },
    async setzeBett(bett, wer) {
      chk(await sb.from('bettbelegung').delete().eq('bett_id', bett));
      if (wer) { chk(await sb.from('bettbelegung').delete().eq('teilnehmer_id', wer)); chk(await sb.from('bettbelegung').insert({bett_id: bett, teilnehmer_id: wer})); }
    },
    wuensche: async (tid, w, vorliebe) => chk(await sb.rpc('wuensche_setzen', {tid, w, vorliebe})),
    async login(email, password) { const {error} = await sb.auth.signInWithPassword({email, password}); if (error) throw error; },
    async logout() { await sb.auth.signOut(); },
    neu: async (t, d) => chk(await sb.from(t).insert(d).select().single()),
    aendern: async (t, id, d) => genau(chk(await sb.from(t).update(d).eq('id', id).select('id'))),
    loeschen: async (t, id) => genau(chk(await sb.from(t).delete().eq('id', id).select('id'))),
    mitfahrt: async (tid, aid) => chk(await sb.rpc('mitfahrer_setzen', {tid, aid})),
    hatPin: async tid => chk(await sb.rpc('hat_pin', {tid})),
    pinSetzen: async (tid, pin) => chk(await sb.rpc('pin_setzen', {tid, pin})),
    pinPruefen: async (tid, pin) => chk(await sb.rpc('pin_pruefen', {tid, pin})),
    stimme: async (gid, art, delta) => chk(await sb.rpc('gericht_stimme', {gid, art, delta})),
    abonnieren(cb) {
      let tm;
      sb.channel('alles').on('postgres_changes', {event: '*', schema: 'public'}, () => {
        clearTimeout(tm); tm = setTimeout(cb, 250);
      }).subscribe();
    }
  };
} else {
  const uid = () => Math.random().toString(36).slice(2, 10);
  const demo = () => {
    const p = (n, i) => ({id: uid(), name: n[0], wohnort: n[1], anreise: '2027-01-09', abreise: '2027-01-15', reiseart: n[2], auto_id: null, bett_id: null, notiz: n[3] || '',
      sportart: ['ski','snowboard','ski','beides','ski','keins','snowboard','ski'][i], lernen: i % 3 === 0, lernen_notiz: i % 3 === 0 ? 'Carven' : '', zimmerwuensche: [['Lena','Jonas','Tom'],['Mats','Clara'],['Felix'],[],['Mia'],['Lena'],['Jonas','Paul'],['Paul','Anna']][i]});
    const t = [['Mats','München','fahrer'],['Lena','München','mitfahrer'],['Jonas','Augsburg','mitfahrer'],['Sophie','Stuttgart','zug','kommt Fr. erst abends'],['Paul','Nürnberg','offen'],['Clara','München','mitfahrer'],['Felix','Ulm','fahrer'],['Mia','Ulm','offen']].map(p);
    const a = [{id: uid(), fahrer_id: t[0].id, start_ort: 'München Hbf', abfahrt: '2027-01-09T08:00', freie_plaetze: 4, rueckfahrt: '2027-01-15T10:00', notiz: 'Dachbox ist dabei'},
               {id: uid(), fahrer_id: t[6].id, start_ort: 'Ulm', abfahrt: '2027-01-09T07:00', freie_plaetze: 3, rueckfahrt: null, notiz: ''}];
    t[1].auto_id = a[0].id; t[2].auto_id = a[0].id;
    Object.assign(t[3], {zug_nummer: 'RJX 863', zug_von: 'Stuttgart Hbf', zug_abfahrt: '2027-01-09T09:12', zug_bahnhof: 'Bischofshofen', zug_ankunft: '2027-01-09T14:31'});
    const z = [{id: uid(), name: 'Zimmer 1', etage: 'EG', sortierung: 1}, {id: uid(), name: 'Matratzenlager', etage: 'DG', sortierung: 2}];
    const b = [['Doppelbett links',0],['Doppelbett rechts',0],['Einzelbett',0],['Platz 1',1],['Platz 2',1],['Platz 3',1],['Platz 4',1]].map(([n,i]) => ({id: uid(), zimmer_id: z[i].id, bezeichnung: n}));
    t[0].bett_id = b[0].id; t[1].bett_id = b[1].id; t[4].bett_id = b[3].id;
    const g = [['Kässpätzle', 'Lena', 5], ['Gemüselasagne', 'Jonas', 3], ['Kaiserschmarrn', 'Mats', 7]].map(([n, v, k]) => ({id: uid(), name: n, von: v, stimmen: k}));
    const l = [{id: uid(), teilnehmer_id: t[4].id, was: 'ski', schuhe: true, helm: true, stoecke: true, schuhgroesse: '43', koerpergroesse_cm: 182, notiz: ''},
               {id: uid(), teilnehmer_id: t[6].id, was: 'snowboard', schuhe: false, helm: false, stoecke: false, schuhgroesse: '45', koerpergroesse_cm: 190, notiz: 'Regular'}];
    return {teilnehmer: t, autos: a, zimmer: z, betten: b, gerichte: g, leihe: l, kurse: []};
  };
  const D = demo();
  orga = true;
  api = {
    async alles() { TABELLEN.forEach(t => S[t] = D[t].map(x => ({...x}))); },
    async setzeBett(bett, wer) { D.teilnehmer.forEach(p => { if (p.bett_id === bett || p.id === wer) p.bett_id = null; }); const p = D.teilnehmer.find(x => x.id === wer); if (p) p.bett_id = bett; },
    async wuensche(tid, w, vorliebe) { const p = D.teilnehmer.find(x => x.id === tid); if (p) { p.zimmerwuensche = w; p.bett_vorliebe = vorliebe; } },
    async login() {}, async logout() {},
    async mitfahrt(tid, aid) { const p = D.teilnehmer.find(x => x.id === tid); if (p) { p.auto_id = aid; if (aid) p.reiseart = 'mitfahrer'; } },
    async hatPin() { return true; }, async pinSetzen() {}, async pinPruefen(tid) { return tid; },
    async neu(t, d) { const x = {id: uid(), ...d}; D[t].push(x); return x; },
    async aendern(t, id, d) {
      Object.assign(D[t].find(x => x.id === id), d);
    },
    async loeschen(t, id) {
      D[t] = D[t].filter(x => x.id !== id);
      if (t === 'autos') D.teilnehmer.forEach(p => p.auto_id === id && (p.auto_id = null));
      if (t === 'teilnehmer') D.teilnehmer.forEach(p => D.autos.some(a => a.fahrer_id === id && a.id === p.auto_id) && (p.auto_id = null));
      if (t === 'zimmer') { const ids = D.betten.filter(b => b.zimmer_id === id).map(b => b.id); D.betten = D.betten.filter(b => b.zimmer_id !== id); D.teilnehmer.forEach(p => ids.includes(p.bett_id) && (p.bett_id = null)); }
      if (t === 'betten') D.teilnehmer.forEach(p => p.bett_id === id && (p.bett_id = null));
      if (t === 'teilnehmer') { D.autos = D.autos.filter(a => a.fahrer_id !== id); D.leihe = D.leihe.filter(l => l.teilnehmer_id !== id); D.kurse = D.kurse.filter(k => k.teilnehmer_id !== id); }
    },
    async stimme(gid, art, delta) { const g = D.gerichte.find(x => x.id === gid); if (g) { const f = art === 'ja' ? 'stimmen' : 'nein'; g[f] = Math.max(0, (g[f] || 0) + Math.sign(delta)); } },
    abonnieren() {}
  };
}

/* ---------- Hilfen ---------- */
const person = id => S.teilnehmer.find(p => p.id === id);
const pname = id => person(id)?.name || 'Unbekannt';
const tag = d => { if (!d) return ''; const [y, m, t] = String(d).slice(0, 10).split('-'); return `${+t}.${+m}.`; };
const zeit = d => { if (!d) return ''; const dt = new Date(d); return isNaN(dt) ? '' : dt.toLocaleString('de-DE', {weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit'}); };
const nachName = (a, b) => (a.name || '').localeCompare(b.name || '', 'de');
const bettText = id => { const b = S.betten.find(x => x.id === id); if (!b) return ''; const z = S.zimmer.find(x => x.id === b.zimmer_id); return `${z ? z.name + ', ' : ''}${b.bezeichnung}`; };
const fuerInput = d => d ? String(d).slice(0, 16) : '';
const leer = s => s === '' || s == null ? null : s;
const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
// Wunschname einer angemeldeten Person zuordnen: exakter Name, sonst eindeutiger Vorname
function finde(wunsch, ausser) {
  const w = norm(wunsch); if (!w) return null;
  const andere = S.teilnehmer.filter(p => p.id !== ausser);
  const genau = andere.filter(p => norm(p.name) === w);
  if (genau.length === 1) return genau[0];
  const vorn = andere.filter(p => norm(p.name).split(' ')[0] === w || norm(p.name).startsWith(w + ' '));
  return vorn.length === 1 ? vorn[0] : null;
}
function wunschChips(p, extra = '') {
  const zp = zimmerVon(p);
  const ws = (p.zimmerwuensche || []).map(w => {
    const q = finde(w, p.id);
    const kl = q && zp && zimmerVon(q) === zp ? 'ok' : q ? 'da' : 'fehlt';
    const titel = q ? (kl === 'ok' ? 'im selben Zimmer' : q.name + (q.bett_id ? ', schläft in ' + bettText(q.bett_id) : ', noch ohne Bett')) : 'noch nicht zugeordnet';
    return `<span class="w ${kl}" title="${esc(titel)}">${esc(q ? q.name : w)}</span>`;
  }).join('');
  const vl = p.bett_vorliebe ? `<span class="w da">${p.bett_vorliebe === 'oben' ? 'oben' : 'unten'}</span>` : '';
  return ws || vl ? `<div class="wzeile ${extra}">Wünscht sich: ${ws}${vl}</div>` : '';
}
const zimmerVon = p => S.betten.find(b => b.id === p?.bett_id)?.zimmer_id;
const bettSort = (a, b) => (a.bezeichnung || '').localeCompare(b.bezeichnung || '', 'de', {numeric: true});

function meldung(text) {
  const h = $('hinweis');
  h.hidden = !text; h.textContent = text || '';
  if (text) setTimeout(() => { if (h.textContent === text) h.hidden = true; }, 6000);
}
async function tu(fn) {
  try { await fn(); await laden(); }
  catch (e) { if (!e?.abbruch) meldung('Das hat nicht geklappt: ' + (e.message || e)); await laden(); }
}

/* ---------- Anzeige ---------- */
function zeichne() {
  document.body.classList.toggle('orga', orga);
  $('orga-login').hidden = orga; $('orga-inhalt').hidden = !orga;
  $('orga-raus').hidden = !orga || !live;
  if (ich && !person(ich.id) && S.teilnehmer.length) merkeIch(null);
  const iw = $('ich-waehlen');
  if (document.activeElement !== iw) iw.innerHTML = '<option value="">Wer bist du?</option>' + [...S.teilnehmer].sort(nachName).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  const T = S.teilnehmer;
  const mitBett = T.filter(p => p.bett_id).length;
  const plaetze = S.autos.reduce((s, a) => s + (+a.freie_plaetze || 0), 0);
  const belegt = T.filter(p => p.auto_id).length;
  const ski = T.filter(p => p.sportart === 'ski' || p.sportart === 'beides').length;
  const board = T.filter(p => p.sportart === 'snowboard' || p.sportart === 'beides').length;
  $('zahlen').innerHTML = [
    [T.length, 'angemeldet'],
    [`${ski} / ${board}`, 'Ski / Snowboard'],
    [T.filter(p => p.lernen).length, 'wollen was lernen'],
    ...(orga ? [[`${mitBett}/${S.betten.length}`, 'Betten vergeben']] : []),
    [Math.max(plaetze - belegt, 0), 'freie Mitfahrplätze'],
  ].map(([z, l]) => `<div class="zahl"><b>${esc(z)}</b><span>${l}</span></div>`).join('');

  // Teilnehmer
  const q = $('suche').value.trim().toLowerCase();
  const liste = [...T].sort(nachName).filter(p => !q || [p.name, p.wohnort, p.notiz].join(' ').toLowerCase().includes(q));
  $('personen').innerHTML = liste.length ? liste.map(p => {
    const auto = S.autos.find(a => a.id === p.auto_id);
    const art = p.reiseart === 'mitfahrer' && auto ? `Fährt mit ${esc(pname(auto.fahrer_id))}` : p.reiseart === 'zug' && p.zug_nummer ? `Zug ${esc(p.zug_nummer)}${p.zug_ankunft ? ', an ' + esc(zeit(p.zug_ankunft)) : ''}` : REISEART[p.reiseart] || p.reiseart;
    const kl = p.reiseart === 'fahrer' ? 'fahrer' : (p.reiseart === 'offen' || (p.reiseart === 'mitfahrer' && !auto)) ? 'offen' : '';
    return `<tr>
      <td><span class="name">${esc(p.name)}</span>${p.notiz ? `<span class="notiz">${esc(p.notiz)}</span>` : ''}</td>
      <td>${esc(SPORT[p.sportart] || '')}${p.lernen ? `<span class="notiz">will lernen${p.lernen_notiz ? ': ' + esc(p.lernen_notiz) : ''}</span>` : ''}</td>
      <td>${esc(p.wohnort)}</td>
      <td>${p.anreise || p.abreise ? `${esc(tag(p.anreise))} bis ${esc(tag(p.abreise))}` : ''}</td>
      <td><span class="tag ${kl}">${art}</span></td>
      <td class="nur-orga">${esc(bettText(p.bett_id)) || '<span class="leer">noch keins</span>'}</td>
      <td><button class="mini" data-act="person" data-id="${esc(p.id)}">Bearbeiten</button></td></tr>`;
  }).join('') : `<tr><td colspan="7" class="leer">${T.length ? 'Niemand gefunden.' : 'Noch niemand eingetragen. Leg mit „+ Person“ los.'}</td></tr>`;

  const kopf = [...document.querySelectorAll('.liste thead th')].map(th => th.textContent);
  document.querySelectorAll('#personen tr').forEach(tr => [...tr.cells].forEach((td, i) => td.dataset.l = kopf[i] || ''));

  // Anreise
  const frei = T.filter(p => !p.auto_id && p.reiseart !== 'fahrer').sort(nachName);
  $('autos').innerHTML = S.autos.length ? S.autos.map(a => {
    const mit = T.filter(p => p.auto_id === a.id).sort(nachName);
    const n = +a.freie_plaetze || 0;
    const sitze = Array.from({length: Math.max(n, mit.length)}, (_, i) => `<span class="sitz ${i < mit.length ? 'voll' : ''}"></span>`).join('');
    return `<article class="karte">
      <header><div><h3>${esc(pname(a.fahrer_id))}</h3>
        <div class="meta">ab ${esc(a.start_ort || '?')}${a.abfahrt ? ', ' + esc(zeit(a.abfahrt)) : ''}</div>
        ${a.rueckfahrt ? `<div class="meta">Rückfahrt ${esc(zeit(a.rueckfahrt))}</div>` : ''}</div>
        <button class="mini" data-act="auto" data-id="${esc(a.id)}">Bearbeiten</button></header>
      <div class="sitze" title="${mit.length} von ${n} Plätzen belegt">${sitze}</div>
      <div class="meta">${mit.length} von ${n} Mitfahrplätzen belegt</div>
      ${a.notiz ? `<div class="meta">${esc(a.notiz)}</div>` : ''}
      <ul class="mitf">${mit.map(p => `<li><span>${esc(p.name)}</span><button class="mini" data-act="aussteigen" data-id="${esc(p.id)}">Raus</button></li>`).join('')}</ul>
      ${mit.length < n ? `<select data-act="einsteigen" data-auto="${esc(a.id)}" aria-label="Mitfahrer hinzufügen">
        <option value="">+ Mitfahrer hinzufügen</option>${frei.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.wohnort ? ' (' + esc(p.wohnort) + ')' : ''}</option>`).join('')}</select>` : '<div class="meta">Auto ist voll.</div>'}
    </article>`;
  }).join('') : '<p class="leer">Noch kein Auto eingetragen.</p>';

  const li = (arr, extra) => arr.length ? arr.map(p => `<li><span><b>${esc(p.name)}</b>${p.wohnort ? ' aus ' + esc(p.wohnort) : ''}${p.anreise ? ', ab ' + esc(tag(p.anreise)) : ''}</span>${extra ? extra(p) : ''}</li>`).join('') : '<li class="leer">Niemand.</li>';
  $('suchende').innerHTML = li(T.filter(p => p.reiseart === 'mitfahrer' && !p.auto_id).sort((a, b) => (a.wohnort || '').localeCompare(b.wohnort || '', 'de')), p => p.notiz ? `<span class="notiz">${esc(p.notiz)}</span>` : '');
  $('zug').innerHTML = li(T.filter(p => p.reiseart === 'sonstiges').sort(nachName), p => p.notiz ? `<span class="notiz">${esc(p.notiz)}</span>` : '');
  // Züge nach Zugnummer und Ankunftstag gruppieren
  const zg = new Map();
  T.filter(p => p.reiseart === 'zug').forEach(p => {
    const k = p.zug_nummer ? norm(p.zug_nummer).replace(/\s/g, '') + '|' + String(p.zug_ankunft || p.zug_abfahrt || '').slice(0, 10) : '';
    if (!zg.has(k)) zg.set(k, []); zg.get(k).push(p);
  });
  const nichtZug = T.filter(p => p.reiseart !== 'zug' && p.reiseart !== 'fahrer' && !p.auto_id).sort(nachName);
  const zkarten = [...zg].filter(([k]) => k).sort((a, b) => String(a[1][0].zug_ankunft || '').localeCompare(String(b[1][0].zug_ankunft || ''))).map(([k, ps]) => {
    const z = ps.find(p => p.zug_ankunft) || ps[0];
    const rueck = [...new Set(ps.filter(p => p.rueck_zug_nummer).map(p => `${p.name}: ${p.rueck_zug_nummer}${p.rueck_zug_abfahrt ? ', ' + zeit(p.rueck_zug_abfahrt) : ''}`))];
    return `<article class="karte">
      <header><div><h3>${esc(z.zug_nummer)}</h3>
        <div class="meta">${z.zug_von ? 'ab ' + esc(z.zug_von) + (z.zug_abfahrt ? ', ' + esc(zeit(z.zug_abfahrt)) : '') : ''}</div>
        <div class="meta"><b>an ${esc(z.zug_bahnhof || 'Bischofshofen')}${z.zug_ankunft ? ', ' + esc(zeit(z.zug_ankunft)) : ''}</b></div></div></header>
      <ul class="mitf">${ps.sort(nachName).map(p => `<li><span>${esc(p.name)}</span><button class="mini" data-act="zug" data-id="${esc(p.id)}">Bearbeiten</button></li>`).join('')}</ul>
      ${rueck.length ? `<div class="meta">Rückfahrt: ${rueck.map(esc).join('; ')}</div>` : ''}
      <select data-act="zug-dazu" data-von="${esc(z.id)}" aria-label="Auch mit diesem Zug fahren">
        <option value="">+ Ich nehme auch diesen Zug</option>${nichtZug.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
    </article>`;
  });
  const ohneNr = zg.get('') || [];
  if (ohneNr.length) zkarten.push(`<article class="karte"><header><div><h3>Zug, Verbindung noch offen</h3><div class="meta">Kommen mit dem Zug, haben aber noch keine Zugnummer eingetragen.</div></div></header>
    <ul class="mitf">${ohneNr.sort(nachName).map(p => `<li><span>${esc(p.name)}</span><button class="mini" data-act="zug" data-id="${esc(p.id)}">Zug eintragen</button></li>`).join('')}</ul></article>`);
  $('zuege').innerHTML = zkarten.join('') || '<p class="leer">Noch keine Zugverbindung eingetragen.</p>';
  $('offen').innerHTML = li(T.filter(p => p.reiseart === 'offen').sort(nachName), p => `<button class="mini" data-act="person" data-id="${esc(p.id)}">Eintragen</button>`);

  // Betten
  const ohne = T.filter(p => !p.bett_id).sort(nachName);
  const zim = [...S.zimmer].sort((a, b) => (a.sortierung || 0) - (b.sortierung || 0) || (a.name || '').localeCompare(b.name || '', 'de', {numeric: true}));
  $('zimmer').innerHTML = zim.length ? zim.map(z => {
    const bs = S.betten.filter(b => b.zimmer_id === z.id).sort(bettSort);
    const voll = bs.filter(b => T.some(p => p.bett_id === b.id)).length;
    return `<article class="karte">
      <header><div><h3>${esc(z.name)}</h3><div class="meta">${z.etage ? esc(z.etage) + ', ' : ''}${voll} von ${bs.length} belegt</div></div>
        <button class="mini" data-act="zimmer" data-id="${esc(z.id)}">Bearbeiten</button></header>
      <div class="belegung"><i style="width:${bs.length ? Math.round(voll / bs.length * 100) : 0}%"></i></div>
      ${bs.map(b => {
        const wer = T.find(p => p.bett_id === b.id);
        const opts = [wer, ...ohne].filter(Boolean);
        return `<div class="bett"><label for="b-${esc(b.id)}">${esc(b.bezeichnung)}</label>
          <select id="b-${esc(b.id)}" class="${wer ? '' : 'frei'}" data-act="bett" data-bett="${esc(b.id)}" data-alt="${esc(wer?.id || '')}">
            <option value="">frei</option>${opts.map(p => `<option value="${esc(p.id)}" ${wer && p.id === wer.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>${wer ? wunschChips(wer, 'klein-w') : ''}</div>`;
      }).join('') || '<p class="leer">Noch keine Betten.</p>'}
    </article>`;
  }).join('') : '<p class="leer">Noch keine Zimmer angelegt. Leg mit „+ Zimmer“ die Zimmer der Hütte an.</p>';
  const wl = [...T].filter(p => (p.zimmerwuensche || []).length || p.bett_vorliebe).sort(nachName);
  $('wunschliste').innerHTML = wl.length ? wl.map(p => {
    const zp = zimmerVon(p);
    const chips = (p.zimmerwuensche || []).map(w => {
      const q = finde(w, p.id);
      const kl = q && zp && zimmerVon(q) === zp ? 'ok' : q ? 'da' : 'fehlt';
      const titel = q ? (kl === 'ok' ? 'im selben Zimmer' : q.name + (q.bett_id ? ', schläft in ' + bettText(q.bett_id) : ', noch ohne Bett')) : 'noch nicht zugeordnet';
      return `<span class="w ${kl}" title="${esc(titel)}">${esc(q ? q.name : w)}</span>`;
    }).join('');
    const vl = p.bett_vorliebe ? ` <span class="notiz">Stockbett: ${esc(p.bett_vorliebe)}</span>` : '';
    return `<li><b>${esc(p.name)}</b><span>${chips}${vl}</span><button class="mini" data-act="person" data-id="${esc(p.id)}">Bearbeiten</button></li>`;
  }).join('') : '<li class="leer">Noch keine Zimmerwünsche eingetragen.</li>';

  // Anmeldung
  const sel = $('a-wer'), alt = sel.value;
  if (document.activeElement !== sel) {
    sel.innerHTML = '<option value="">Nein, neu anmelden</option>' + [...T].sort(nachName).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    sel.value = T.some(p => p.id === alt) ? alt : '';
  }
  $('namen').innerHTML = [...T].sort(nachName).map(p => `<option value="${esc(p.name)}">`).join('');
  zeichneIch();
  $('a-zahl').textContent = `${T.length} von 30 Plätzen vergeben`;
  $('a-liste').innerHTML = [...T].sort(nachName).map(p => `<li>${esc(p.name)}</li>`).join('') || '<li class="leer" style="background:none">Noch niemand. Sei die erste Person!</li>';

  // Verleih
  const ls = S.leihe.filter(l => person(l.teilnehmer_id)).sort((a, b) => a.was.localeCompare(b.was) || pname(a.teilnehmer_id).localeCompare(pname(b.teilnehmer_id), 'de'));
  const n = f => ls.filter(f).length;
  $('l-zahlen').innerHTML = [[n(l => l.was === 'ski'), 'Ski'], [n(l => l.was === 'snowboard'), 'Snowboards'], [n(l => l.schuhe), 'Paar Schuhe'], [n(l => l.helm), 'Helme']]
    .map(([z, t]) => `<div class="zahl"><b>${z}</b><span>${t}</span></div>`).join('');
  $('leihen').innerHTML = ls.length ? ls.map(l => `<tr>
      <td><span class="name">${esc(pname(l.teilnehmer_id))}</span>${l.notiz ? `<span class="notiz">${esc(l.notiz)}</span>` : ''}</td>
      <td><span class="tag">${l.was === 'ski' ? 'Ski' : 'Snowboard'}</span></td>
      <td>${esc(l.schuhgroesse || '')}</td>
      <td>${l.koerpergroesse_cm ? esc(l.koerpergroesse_cm) + ' cm' : ''}</td>
      <td>${esc(dazu(l))}</td>
      <td><button class="mini" data-act="leihe" data-id="${esc(l.id)}">Bearbeiten</button></td></tr>`).join('')
    : '<tr><td colspan="6" class="leer">Noch niemand will etwas leihen.</td></tr>';
  // Skikurs
  const ks = S.kurse.filter(k => person(k.teilnehmer_id)).sort((a, b) => a.sport.localeCompare(b.sport) || a.art.localeCompare(b.art) || pname(a.teilnehmer_id).localeCompare(pname(b.teilnehmer_id), 'de'));
  const kn = f => ks.filter(f).length;
  $('k-zahlen').innerHTML = [[kn(k => k.sport === 'ski' && k.art === 'brauche'), 'Ski, brauchen Kurs'], [kn(k => k.sport === 'ski' && k.art === 'tag'), 'Ski, ein Tag'], [kn(k => k.sport === 'snowboard' && k.art === 'brauche'), 'Board, brauchen Kurs'], [kn(k => k.sport === 'snowboard' && k.art === 'tag'), 'Board, ein Tag']]
    .map(([z, t]) => `<div class="zahl"><b>${z}</b><span>${t}</span></div>`).join('');
  $('kurse').innerHTML = ks.length ? ks.map(k => `<tr>
      <td><span class="name">${esc(pname(k.teilnehmer_id))}</span>${k.notiz ? `<span class="notiz">${esc(k.notiz)}</span>` : ''}</td>
      <td><span class="tag">${k.sport === 'ski' ? 'Skikurs' : 'Snowboardkurs'}</span></td>
      <td>${esc(KURSART[k.art] || '')}</td>
      <td><button class="mini" data-act="kurs" data-id="${esc(k.id)}">Bearbeiten</button></td></tr>`).join('')
    : '<tr><td colspan="4" class="leer">Noch niemand hat sich für einen Kurs eingetragen.</td></tr>';
  const kk = [...document.querySelectorAll('#k-tabelle thead th')].map(th => th.textContent);
  document.querySelectorAll('#kurse tr').forEach(tr => [...tr.cells].forEach((td, i) => td.dataset.l = kk[i] || ''));
  const lk = [...document.querySelectorAll('#l-tabelle thead th')].map(th => th.textContent);
  document.querySelectorAll('#leihen tr').forEach(tr => [...tr.cells].forEach((td, i) => td.dataset.l = lk[i] || ''));


  $('ohnebett').innerHTML = ohne.length ? ohne.map(p => `<li>${esc(p.name)}</li>`).join('') : '<li class="leer" style="background:none">Alle haben ein Bett.</li>';

  $('fuss').textContent = live ? 'Änderungen werden live für alle gespeichert.' : 'Demo-Modus mit Beispieldaten: Änderungen werden nicht gespeichert, bis die Datenbank in config.js eingetragen ist.';
}

async function laden() {
  try { await api.alles(); } catch (e) { meldung('Daten konnten nicht geladen werden: ' + (e.message || e)); }
  if (!document.activeElement || !document.activeElement.closest('#v-betten select, #v-anreise select, #a-wer')) zeichne();
  else setTimeout(laden, 1500);
}

/* ---------- Wer bin ich? PIN-Abfrage ---------- */
const istMaster = () => !!ich && masterIds.includes(ich.id);
const istIch = pid => orga || (!!ich && (ich.id === pid || istMaster()));
let pinFertig = null;
async function als(pid, grund = '') {
  if (!pid) throw {message: 'Bitte eine Person auswählen.'};
  if (istIch(pid)) return;
  const p = person(pid);
  let neu = false;
  try { neu = !(await api.hatPin(pid)); } catch {}
  $('pin-titel').textContent = neu ? `PIN festlegen für ${p?.name || ''}` : `Bist du ${p?.name || ''}?`;
  $('pin-text').textContent = neu
    ? 'Lege eine PIN (4 bis 8 Ziffern) fest. Damit kannst nur du deine Einträge ändern. Merk sie dir gut!'
    : (grund || 'Gib deine PIN ein, um diesen Eintrag zu ändern.') + ' Du bleibst angemeldet, bis du das Browserfenster schließt oder dich oben abmeldest.';
  $('pin2-feld').hidden = !neu;
  $('pin1').value = ''; $('pin2').value = ''; $('pin-fehler').textContent = '';
  $('pin-dlg').dataset.pid = pid; $('pin-dlg').dataset.neu = neu ? '1' : '';
  $('pin-dlg').showModal(); $('pin1').focus();
  return new Promise((ok, nein) => { pinFertig = {ok, nein}; });
}
$('pin-form').addEventListener('submit', async e => {
  e.preventDefault();
  const d = $('pin-dlg'), pid = d.dataset.pid, pin = $('pin1').value.trim();
  $('pin-fehler').textContent = '';
  if (!/^\d{4,8}$/.test(pin)) { $('pin-fehler').textContent = 'Die PIN muss aus 4 bis 8 Ziffern bestehen.'; return; }
  try {
    if (d.dataset.neu) {
      if (pin !== $('pin2').value.trim()) { $('pin-fehler').textContent = 'Die beiden PINs stimmen nicht überein.'; return; }
      await api.pinSetzen(pid, pin);
    }
    const wer = await api.pinPruefen(pid, pin);
    if (!wer) { $('pin-fehler').textContent = 'Falsche PIN.'; return; }
    if (wer !== pid && !masterIds.includes(wer)) masterIds.push(wer);
    merkeIch({id: wer, pin});
    d.close(); zeichneIch();
    pinFertig?.ok(); pinFertig = null;
  } catch (err) { $('pin-fehler').textContent = err.message || String(err); }
});
$('pin-abbrechen').addEventListener('click', () => $('pin-dlg').close());
$('pin-dlg').addEventListener('close', () => { if (pinFertig) { pinFertig.nein({abbruch: true, message: 'Abgebrochen.'}); pinFertig = null; } });
let formIch;
function zeichneIch() {
  const p = ich && person(ich.id);
  // Mit PIN angemeldet: keine neue Anmeldung, nur die eigenen Angaben ändern
  const id = p ? p.id : '';
  if (formIch !== id && S.teilnehmer.length + (ich ? 0 : 1)) {
    formIch = id;
    $('a-wer').value = id; $('a-wer').disabled = !!id;
    $('a-ich-hinweis').hidden = !id;
    $('a-wer-feld').hidden = !!id;
    $('a-wer').dispatchEvent(new Event('change'));
  }
  $('ich-name').textContent = p ? p.name + (istMaster() ? ' (Master-PIN)' : '') : '';
  $('ich-an').hidden = !p; $('ich-aus').hidden = !!p;
}
$('ich-wechseln').addEventListener('click', () => { merkeIch(null); zeichneIch(); });
$('ich-waehlen').addEventListener('change', async e => {
  const pid = e.target.value; e.target.value = '';
  if (!pid) return;
  try { merkeIch(null); await als(pid); meldung(`Hallo ${pname(pid)}! Du kannst jetzt deine Einträge ändern.`); } catch {}
});

/* ---------- Dialog ---------- */
let onSave = null, onDel = null;
function dialog(titel, html, save, del) {
  $('dlg-titel').textContent = titel;
  $('dlg-felder').innerHTML = html;
  $('dlg-fehler').textContent = '';
  $('dlg-loeschen').hidden = !del;
  onSave = save; onDel = del;
  $('dlg').showModal();
  $('dlg-felder').querySelector('input,select')?.focus();
}
const feld = (id, label, val = '', typ = 'text', extra = '') => `<label>${label}<input id="${id}" type="${typ}" value="${esc(val)}" ${extra}></label>`;
const meinWert = v => v || (ich && person(ich.id) ? ich.id : v);
const wahl = (id, label, opts, val) => `<label>${label}<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const wert = id => $(id).value.trim();

function personDialog(p = {}) {
  dialog(p.id ? 'Person bearbeiten' : 'Neue Person',
    feld('f-name', 'Name', p.name, 'text', 'required autocomplete="off"') +
    feld('f-ort', 'Wohnort / Startort', p.wohnort) +
    `<div class="reihe">${feld('f-an', 'Anreise', p.anreise || cfg.standardAnreise || '', 'date')}${feld('f-ab', 'Abreise', p.abreise || cfg.standardAbreise || '', 'date')}</div>` +
    wahl('f-art', 'Wie reist die Person an?', Object.entries(REISEART), p.reiseart || 'offen') +
    wahl('f-sport', 'Fährt', [['', 'Keine Angabe'], ...Object.entries(SPORT)], p.sportart || '') +
    `<label class="haken"><input type="checkbox" id="f-lernen" ${p.lernen ? 'checked' : ''}> Will noch etwas lernen</label>` +
    feld('f-lnotiz', 'Was lernen?', p.lernen_notiz) +
    (!orga ? '' : `<label>Zimmerwünsche (bis zu 5)<span class="wuensche">${[0,1,2,3,4].map(i => `<input id="f-w${i}" list="namen" value="${esc((p.zimmerwuensche || [])[i] || '')}" placeholder="Wunsch ${i + 1}">`).join('')}</span></label>` + wahl('f-vl', 'Stockbett', [['', 'Egal'], ['oben', 'Lieber oben'], ['unten', 'Lieber unten']], p.bett_vorliebe || '')) +
    feld('f-notiz', 'Notiz (z. B. kommt später, Allergien)', p.notiz),
    async () => {
      const d = {name: wert('f-name'), wohnort: leer(wert('f-ort')), anreise: leer(wert('f-an')), abreise: leer(wert('f-ab')), reiseart: wert('f-art'), notiz: leer(wert('f-notiz')),
        sportart: leer(wert('f-sport')), lernen: $('f-lernen').checked, lernen_notiz: leer(wert('f-lnotiz'))};
      if (!d.name) throw {message: 'Bitte einen Namen eingeben.'};
      if (d.reiseart !== 'mitfahrer') d.auto_id = null;
      if (p.id) await als(p.id);
      const tid = p.id ? (await api.aendern('teilnehmer', p.id, d), p.id) : (await api.neu('teilnehmer', d)).id;
      if (orga && $('f-w0')) await api.wuensche(tid, [0,1,2,3,4].map(i => wert('f-w' + i)).filter(Boolean), leer(wert('f-vl')));
    },
    p.id && (async () => {
      await als(p.id);
      await api.loeschen('teilnehmer', p.id);
      if (ich?.id === p.id) merkeIch(null);
    }));
}

function autoDialog(a = {}) {
  const leute = [...S.teilnehmer].sort(nachName).map(p => [p.id, p.name]);
  if (!leute.length) { meldung('Trag zuerst die Fahrerin oder den Fahrer als Person ein.'); return; }
  dialog(a.id ? 'Auto bearbeiten' : 'Neues Auto',
    wahl('f-fahrer', 'Wer fährt?', leute, meinWert(a.fahrer_id)) +
    feld('f-start', 'Abfahrtsort', a.start_ort) +
    `<div class="reihe">${feld('f-abf', 'Abfahrt', fuerInput(a.abfahrt), 'datetime-local')}${feld('f-plaetze', 'Freie Plätze', a.freie_plaetze ?? 3, 'number', 'min="0" max="8"')}</div>` +
    feld('f-rueck', 'Rückfahrt', fuerInput(a.rueckfahrt), 'datetime-local') +
    feld('f-notiz', 'Notiz (z. B. Dachbox, Spritkosten teilen)', a.notiz),
    async () => {
      const d = {fahrer_id: wert('f-fahrer'), start_ort: leer(wert('f-start')), abfahrt: leer(wert('f-abf')), freie_plaetze: +wert('f-plaetze') || 0, rueckfahrt: leer(wert('f-rueck')), notiz: leer(wert('f-notiz'))};
      if (a.id) await als(a.fahrer_id);
      await als(d.fahrer_id);
      if (a.id) await api.aendern('autos', a.id, d); else await api.neu('autos', d);
      await api.aendern('teilnehmer', d.fahrer_id, {reiseart: 'fahrer', auto_id: null});
    },
    a.id && (async () => {
      await als(a.fahrer_id);
      await api.loeschen('autos', a.id);
      if (person(a.fahrer_id)?.reiseart === 'fahrer') await api.aendern('teilnehmer', a.fahrer_id, {reiseart: 'offen'});
    }));
}

const dazu = l => [l.schuhe && 'Schuhe', l.stoecke && l.was === 'ski' && 'Stöcke', l.helm && 'Helm'].filter(Boolean).join(', ');
function leiheDialog(l = {}) {
  const vergeben = new Set(S.leihe.filter(x => x.id !== l.id).map(x => x.teilnehmer_id));
  const leute = [...S.teilnehmer].filter(p => !vergeben.has(p.id)).sort(nachName).map(p => [p.id, p.name]);
  if (!leute.length) { meldung(S.teilnehmer.length ? 'Alle Angemeldeten haben schon einen Eintrag.' : 'Melde dich zuerst an.'); return; }
  const neu = !l.id;
  const was = l.was || (person(leute[0][0])?.sportart === 'snowboard' ? 'snowboard' : 'ski');
  const hk = (id, t, an) => `<label class="haken"><input type="checkbox" id="${id}" ${an ? 'checked' : ''}> ${t}</label>`;
  dialog(neu ? 'Ausrüstung leihen' : 'Leih-Eintrag bearbeiten',
    wahl('l-wer', 'Wer?', leute, meinWert(l.teilnehmer_id)) +
    wahl('l-was', 'Was willst du leihen?', [['ski', 'Ski'], ['snowboard', 'Snowboard']], was) +
    `<div class="reihe">${feld('l-schuh', 'Schuhgröße (EU)', l.schuhgroesse, 'text', 'inputmode="decimal" placeholder="z. B. 42"')}${feld('l-groesse', 'Körpergröße in cm', l.koerpergroesse_cm, 'number', 'min="100" max="220" placeholder="z. B. 178"')}</div>` +
    hk('l-schuhe', 'Schuhe dazu', neu ? true : l.schuhe) + hk('l-stoecke', 'Stöcke dazu (nur Ski)', neu ? true : l.stoecke) + hk('l-helm', 'Helm dazu', l.helm) +
    feld('l-notiz', 'Notiz (z. B. Regular/Goofy, Anfänger)', l.notiz),
    async () => {
      const d = {teilnehmer_id: wert('l-wer'), was: wert('l-was'), schuhgroesse: leer(wert('l-schuh')), koerpergroesse_cm: +wert('l-groesse') || null,
        schuhe: $('l-schuhe').checked, stoecke: $('l-stoecke').checked, helm: $('l-helm').checked, notiz: leer(wert('l-notiz'))};
      if (!d.schuhgroesse || !d.koerpergroesse_cm) throw {message: 'Bitte Schuhgröße und Körpergröße eintragen.'};
      if (l.id) await als(l.teilnehmer_id);
      await als(d.teilnehmer_id);
      if (l.id) await api.aendern('leihe', l.id, d); else await api.neu('leihe', d);
    },
    l.id && (async () => { await als(l.teilnehmer_id); await api.loeschen('leihe', l.id); }));
}

const KURSART = {brauche: 'Brauche einen Kurs, weil ich es noch nicht kann', tag: 'Würde gerne einen Tag Kurs machen'};
function kursDialog(k = {}) {
  const vergeben = new Set(S.kurse.filter(x => x.id !== k.id).map(x => x.teilnehmer_id));
  const leute = [...S.teilnehmer].filter(p => !vergeben.has(p.id)).sort(nachName).map(p => [p.id, p.name]);
  if (!leute.length) { meldung(S.teilnehmer.length ? 'Alle Angemeldeten haben schon einen Eintrag.' : 'Melde dich zuerst an.'); return; }
  const sport = k.sport || (person(meinWert(k.teilnehmer_id) || leute[0][0])?.sportart === 'snowboard' ? 'snowboard' : 'ski');
  dialog(k.id ? 'Kurs-Eintrag bearbeiten' : 'Für einen Kurs eintragen',
    wahl('k-wer', 'Wer?', leute, meinWert(k.teilnehmer_id)) +
    wahl('k-sport', 'Welcher Kurs?', [['ski', 'Skikurs'], ['snowboard', 'Snowboardkurs']], sport) +
    wahl('k-art', 'Was trifft zu?', Object.entries(KURSART), k.art || 'brauche') +
    feld('k-notiz', 'Notiz (optional, z. B. schon mal gefahren)', k.notiz),
    async () => {
      const d = {teilnehmer_id: wert('k-wer'), sport: wert('k-sport'), art: wert('k-art'), notiz: leer(wert('k-notiz'))};
      if (k.id) await als(k.teilnehmer_id);
      await als(d.teilnehmer_id);
      if (k.id) await api.aendern('kurse', k.id, d); else await api.neu('kurse', d);
    },
    k.id && (async () => { await als(k.teilnehmer_id); await api.loeschen('kurse', k.id); }));
}

function sucheDialog() {
  const leute = [...S.teilnehmer].filter(p => !p.auto_id && p.reiseart !== 'fahrer').sort(nachName).map(p => [p.id, p.name]);
  if (!leute.length) { meldung('Melde dich zuerst unter „Anmelden“ an.'); return; }
  const erst = person(meinWert('') && leute.some(l => l[0] === ich.id) ? ich.id : leute[0][0]);
  dialog('Ich suche eine Mitfahrt',
    wahl('s-wer', 'Wer?', leute, meinWert('')) +
    feld('s-ort', 'Von wo startest du?', erst?.wohnort, 'text', 'placeholder="z. B. München"') +
    feld('s-an', 'Wann willst du anreisen?', erst?.anreise || cfg.standardAnreise || '', 'date') +
    feld('s-notiz', 'Notiz (z. B. kann erst ab 16 Uhr, viel Gepäck)', erst?.notiz),
    async () => {
      const d = {reiseart: 'mitfahrer', wohnort: leer(wert('s-ort')), anreise: leer(wert('s-an')), notiz: leer(wert('s-notiz'))};
      if (!d.wohnort) throw {message: 'Bitte deinen Startort eintragen, damit Fahrer aus der Nähe dich finden.'};
      await als(wert('s-wer'));
      await api.aendern('teilnehmer', wert('s-wer'), d);
    });
  $('s-wer').addEventListener('change', () => { const p = person(wert('s-wer')); $('s-ort').value = p?.wohnort || ''; $('s-notiz').value = p?.notiz || ''; });
}

const ZUGFELDER = ['zug_nummer', 'zug_von', 'zug_abfahrt', 'zug_bahnhof', 'zug_ankunft', 'rueck_zug_nummer', 'rueck_zug_abfahrt'];
function zugDialog(p = {}, vorlage = null) {
  const leute = [...S.teilnehmer].sort(nachName).map(x => [x.id, x.name]);
  if (!leute.length) { meldung('Melde dich zuerst an, dann kannst du deinen Zug eintragen.'); return; }
  const v = vorlage || p;
  dialog('Zugverbindung',
    wahl('z-wer', 'Wer?', leute, meinWert(p.id)) +
    `<div class="reihe">${feld('z-nr', 'Zugnummer', v.zug_nummer, 'text', 'placeholder="z. B. RJX 863" required')}${feld('z-von', 'Abfahrt in', v.zug_von, 'text', 'placeholder="z. B. München Hbf"')}</div>` +
    feld('z-abf', 'Abfahrtszeit', fuerInput(v.zug_abfahrt), 'datetime-local') +
    `<div class="reihe">${feld('z-bhf', 'Ankunft in', v.zug_bahnhof || 'Bischofshofen')}${feld('z-an', 'Ankunftszeit', fuerInput(v.zug_ankunft), 'datetime-local')}</div>` +
    `<div class="reihe">${feld('z-rnr', 'Rückfahrt: Zugnummer', v.rueck_zug_nummer)}${feld('z-rab', 'Rückfahrt: Abfahrt', fuerInput(v.rueck_zug_abfahrt), 'datetime-local')}</div>`,
    async () => {
      const d = {reiseart: 'zug', auto_id: null, zug_nummer: leer(wert('z-nr')), zug_von: leer(wert('z-von')), zug_abfahrt: leer(wert('z-abf')), zug_bahnhof: leer(wert('z-bhf')),
        zug_ankunft: leer(wert('z-an')), rueck_zug_nummer: leer(wert('z-rnr')), rueck_zug_abfahrt: leer(wert('z-rab'))};
      if (!d.zug_nummer) throw {message: 'Bitte die Zugnummer eintragen.'};
      await als(wert('z-wer'));
      await api.aendern('teilnehmer', wert('z-wer'), d);
    },
    p.id && p.reiseart === 'zug' && (async () => {
      await als(p.id);
      const d = {reiseart: 'offen'}; ZUGFELDER.forEach(f => d[f] = null);
      await api.aendern('teilnehmer', p.id, d);
    }));
}

function zimmerDialog(z = {}) {
  const bs = S.betten.filter(b => b.zimmer_id === z.id);
  dialog(z.id ? 'Zimmer bearbeiten' : 'Neues Zimmer',
    feld('f-zname', 'Name', z.name || `Zimmer ${S.zimmer.length + 1}`, 'text', 'required') +
    `<div class="reihe">${feld('f-etage', 'Etage', z.etage)}${feld('f-sort', 'Reihenfolge', z.sortierung ?? S.zimmer.length + 1, 'number')}</div>` +
    `<label>Betten, eine Zeile pro Schlafplatz<textarea id="f-betten" rows="5">${esc(bs.length ? bs.map(b => b.bezeichnung).join('\n') : 'Bett 1\nBett 2')}</textarea></label>`,
    async () => {
      const d = {name: wert('f-zname'), etage: leer(wert('f-etage')), sortierung: +wert('f-sort') || 0};
      if (!d.name) throw {message: 'Bitte einen Namen eingeben.'};
      const namen = $('f-betten').value.split('\n').map(s => s.trim()).filter(Boolean);
      let id = z.id;
      if (id) await api.aendern('zimmer', id, d); else id = (await api.neu('zimmer', d)).id;
      for (let i = 0; i < Math.max(namen.length, bs.length); i++) {
        if (i < bs.length && i < namen.length) { if (bs[i].bezeichnung !== namen[i]) await api.aendern('betten', bs[i].id, {bezeichnung: namen[i]}); }
        else if (i < namen.length) await api.neu('betten', {zimmer_id: id, bezeichnung: namen[i]});
        else {
          await api.loeschen('betten', bs[i].id);
        }
      }
    },
    z.id && (async () => {
      await api.loeschen('zimmer', z.id);
    }));
}

/* ---------- Ereignisse ---------- */
$('dlg-form').addEventListener('submit', async e => {
  e.preventDefault();
  try { await onSave(); $('dlg').close(); await laden(); }
  catch (err) { $('dlg-fehler').textContent = err?.abbruch ? '' : err.message || String(err); }
});
$('dlg-abbrechen').addEventListener('click', () => $('dlg').close());
$('dlg-loeschen').addEventListener('click', async () => {
  const b = $('dlg-loeschen');
  if (b.dataset.sicher !== '1') { b.dataset.sicher = '1'; b.textContent = 'Wirklich löschen?'; return; }
  b.dataset.sicher = ''; b.textContent = 'Löschen';
  try { await onDel(); $('dlg').close(); await laden(); }
  catch (err) { $('dlg-fehler').textContent = err?.abbruch ? '' : err.message || String(err); }
});
$('dlg').addEventListener('close', () => { const b = $('dlg-loeschen'); b.dataset.sicher = ''; b.textContent = 'Löschen'; });

$('neu-person').addEventListener('click', () => personDialog());
$('neu-suche').addEventListener('click', () => sucheDialog());
$('neu-auto').addEventListener('click', () => autoDialog());
$('neu-zug').addEventListener('click', () => zugDialog());
$('neu-leihe').addEventListener('click', () => leiheDialog());
$('l-kopieren').addEventListener('click', async () => {
  const zeilen = S.leihe.filter(l => person(l.teilnehmer_id)).map(l => `${pname(l.teilnehmer_id)}: ${l.was === 'ski' ? 'Ski' : 'Snowboard'}, Schuhgröße ${l.schuhgroesse || '?'}, ${l.koerpergroesse_cm || '?'} cm${dazu(l) ? ', mit ' + dazu(l) : ''}${l.notiz ? ' (' + l.notiz + ')' : ''}`);
  try { await navigator.clipboard.writeText(zeilen.join('\n')); meldung('Liste kopiert.'); } catch { meldung('Kopieren hat nicht geklappt.'); }
});
$('neu-kurs').addEventListener('click', () => kursDialog());
$('k-kopieren').addEventListener('click', async () => {
  const zeilen = S.kurse.filter(k => person(k.teilnehmer_id)).map(k => `${pname(k.teilnehmer_id)}: ${k.sport === 'ski' ? 'Skikurs' : 'Snowboardkurs'}, ${k.art === 'brauche' ? 'braucht Kurs' : 'ein Tag'}${k.notiz ? ' (' + k.notiz + ')' : ''}`);
  try { await navigator.clipboard.writeText(zeilen.join('\n')); meldung('Liste kopiert.'); } catch { meldung('Kopieren hat nicht geklappt.'); }
});
$('neu-zimmer').addEventListener('click', () => zimmerDialog());
$('suche').addEventListener('input', zeichne);

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  // Fremde Einträge: erst PIN bestätigen, dann öffnet sich das Formular
  const erst = (pid, f) => als(pid).then(f, e => { if (!e?.abbruch) meldung(e.message || String(e)); });
  if (b.dataset.act === 'person') erst(id, () => personDialog(person(id)));
  if (b.dataset.act === 'auto') { const a = S.autos.find(a => a.id === id); erst(a?.fahrer_id, () => autoDialog(a)); }
  if (b.dataset.act === 'zug') erst(id, () => zugDialog(person(id)));
  if (b.dataset.act === 'leihe') { const l = S.leihe.find(l => l.id === id); erst(l?.teilnehmer_id, () => leiheDialog(l)); }
  if (b.dataset.act === 'kurs') { const k = S.kurse.find(k => k.id === id); erst(k?.teilnehmer_id, () => kursDialog(k)); }
  if (b.dataset.act === 'zimmer') zimmerDialog(S.zimmer.find(z => z.id === id));
  if (b.dataset.act === 'aussteigen') tu(async () => {
    const fahrer = S.autos.find(a => a.id === person(id)?.auto_id)?.fahrer_id;
    if (!istIch(fahrer)) await als(id);
    await api.mitfahrt(id, null);
  });
});
document.addEventListener('change', e => {
  const s = e.target;
  if (s.dataset.act === 'einsteigen' && s.value) {
    const pid = s.value, aid = s.dataset.auto, fahrer = S.autos.find(a => a.id === aid)?.fahrer_id;
    tu(async () => { if (!istIch(fahrer)) await als(pid); await api.mitfahrt(pid, aid); });
  }
  if (s.dataset.act === 'zug-dazu' && s.value) {
    const v = person(s.dataset.von), d = {reiseart: 'zug', auto_id: null};
    ZUGFELDER.filter(f => !f.startsWith('rueck')).forEach(f => d[f] = v?.[f] ?? null);
    const pid = s.value;
    tu(async () => { await als(pid); await api.aendern('teilnehmer', pid, d); });
  }
  if (s.dataset.act === 'bett') tu(async () => {
    await api.setzeBett(s.dataset.bett, s.value || null);
  }).then(() => s.blur());
});

/* ---------- Anmeldung ---------- */
const TIPPS = {mitfahrer: 'Du erscheinst dann unter Anreise bei „Sucht noch eine Mitfahrgelegenheit“, und Fahrer können dich in ihr Auto holen.',
  fahrer: 'Trag danach unter Anreise dein Auto mit freien Plätzen ein.', zug: 'Trag danach unter Anreise deine Zugnummer ein, dann können andere denselben Zug buchen.'};
function reiseTipp() { $('a-reise-tipp').textContent = TIPPS[document.querySelector('input[name="a-reise"]:checked')?.value] || ''; }
document.querySelectorAll('input[name="a-reise"]').forEach(r => r.addEventListener('change', reiseTipp));
const wIds = [1,2,3,4,5].map(i => 'a-w' + i);
$('a-lernen').addEventListener('change', () => $('a-lernen-feld').hidden = !$('a-lernen').checked);
$('a-wer').addEventListener('change', async () => {
  if ($('a-wer').value) {
    try { await als($('a-wer').value); } catch { $('a-wer').value = ''; }
  }
  const p = person($('a-wer').value) || {};
  $('a-pin-feld').hidden = !!p.id;
  $('a-name').value = p.name || '';
  const sp = document.querySelector(`input[name="a-sport"][value="${p.sportart || 'ski'}"]`); if (sp) sp.checked = true;
  $('a-lernen').checked = !!p.lernen; $('a-lernen-feld').hidden = !p.lernen;
  $('a-lernen-notiz').value = p.lernen_notiz || '';
  wIds.forEach(id => $(id).value = '');
  $('a-whinweis').hidden = !p.id;
  $('a-ort').value = p.wohnort || '';
  const rs = document.querySelector(`input[name="a-reise"][value="${['mitfahrer','fahrer','zug'].includes(p.reiseart) ? p.reiseart : 'offen'}"]`); if (rs) rs.checked = true;
  reiseTipp();
  $('a-senden').textContent = p.id ? 'Änderungen speichern' : 'Anmelden';
});
$('anm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = wert('a-name');
  const fehler = $('a-fehler'); fehler.textContent = '';
  const id = $('a-wer').value;
  if (!name) { fehler.textContent = 'Bitte deinen Namen eintragen.'; return; }
  if (S.teilnehmer.some(p => p.id !== id && norm(p.name) === norm(name))) { fehler.textContent = 'Diesen Namen gibt es schon. Wähle ihn oben aus, um deine Angaben zu ändern.'; return; }
  const pin = $('a-pin').value.trim();
  if (!id && !/^\d{4,8}$/.test(pin)) { fehler.textContent = 'Bitte eine PIN aus 4 bis 8 Ziffern festlegen.'; return; }
  if (!id && pin !== $('a-pin2').value.trim()) { fehler.textContent = 'Die beiden PINs stimmen nicht überein.'; return; }
  const reise = document.querySelector('input[name="a-reise"]:checked')?.value || 'offen';
  const alt = person(id);
  const d = {name, wohnort: leer(wert('a-ort')), reiseart: reise, ...(reise !== 'mitfahrer' && alt?.auto_id ? {auto_id: null} : {}),
    sportart: document.querySelector('input[name="a-sport"]:checked')?.value || null, lernen: $('a-lernen').checked,
    lernen_notiz: $('a-lernen').checked ? leer(wert('a-lernen-notiz')) : null};
  const wue = wIds.map(wert).filter(Boolean), vl = document.querySelector('input[name="a-vl"]:checked')?.value || '';
  const btn = $('a-senden'); btn.disabled = true;
  try {
    if (id) await als(id);
    const tid = id ? (await api.aendern('teilnehmer', id, d), id) : (await api.neu('teilnehmer', {...d, anreise: cfg.standardAnreise || null, abreise: cfg.standardAbreise || null})).id;
    if (!id) { await api.pinSetzen(tid, pin); merkeIch({id: tid, pin}); }
    if (!id || wue.length || vl) await api.wuensche(tid, wue, leer(vl));
    $('anm').reset(); reiseTipp(); $('a-pin-feld').hidden = false; formIch = undefined; $('a-lernen-feld').hidden = true; $('a-whinweis').hidden = true; $('a-senden').textContent = 'Anmelden';
    await laden();
    meldung(id ? `Gespeichert, ${name}.` : `Danke ${name}, du bist angemeldet!`);
    scrollTo({top: 0, behavior: 'smooth'});
  } catch (err) { if (!err?.abbruch) fehler.textContent = 'Das hat nicht geklappt: ' + (err.message || err); }
  btn.disabled = false;
});

/* ---------- Orga-Login ---------- */
$('orga-form').addEventListener('submit', async e => {
  e.preventDefault();
  $('o-fehler').textContent = '';
  try {
    await api.login(wert('o-mail'), $('o-pw').value);
    $('o-pw').value = '';
    await laden();
    if (!orga) { $('o-fehler').textContent = 'Angemeldet, aber diese E-Mail ist nicht als Orga eingetragen.'; await api.logout(); }
  } catch (err) { $('o-fehler').textContent = 'Login fehlgeschlagen: ' + (err.message || err); }
});
$('orga-raus').addEventListener('click', async () => { await api.logout(); await laden(); });

/* ---------- Ansichten über #hash ---------- */
function ansicht() {
  const v = ['anmelden', 'teilnehmer', 'anreise', 'betten', 'verleih', 'skikurs', 'regeln'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'anmelden';
  document.querySelectorAll('.view').forEach(x => x.hidden = x.id !== 'v-' + v);
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
}
addEventListener('hashchange', ansicht);

if (cfg.untertitel) $('untertitel').textContent = cfg.untertitel;
if (cfg.titel) { $('titel').textContent = cfg.titel; document.title = cfg.titel; }
ansicht();
laden().then(() => api.abonnieren(laden));
if (!live) meldung('Demo-Modus: Noch keine Datenbank verbunden, du siehst Beispieldaten.');
}
