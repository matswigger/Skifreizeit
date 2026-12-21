{
const cfg = window.SKI_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TABELLEN = ['teilnehmer', 'autos', 'zimmer', 'betten'];
const REISEART = {offen:'Noch offen', fahrer:'Fährt Auto', mitfahrer:'Fährt mit', zug:'Zug', sonstiges:'Sonstiges'};
let S = {teilnehmer: [], autos: [], zimmer: [], betten: []};

/* ---------- Datenzugriff: Supabase oder Demo ---------- */
const live = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
let api;
if (live) {
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const chk = ({data, error}) => { if (error) throw error; return data; };
  api = {
    async alles() {
      const r = await Promise.all(TABELLEN.map(t => sb.from(t).select('*').order('created_at')));
      TABELLEN.forEach((t, i) => S[t] = chk(r[i]));
    },
    neu: async (t, d) => chk(await sb.from(t).insert(d).select().single()),
    aendern: async (t, id, d) => chk(await sb.from(t).update(d).eq('id', id)),
    loeschen: async (t, id) => chk(await sb.from(t).delete().eq('id', id)),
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
    const p = n => ({id: uid(), name: n[0], wohnort: n[1], anreise: '2027-02-13', abreise: '2027-02-20', reiseart: n[2], auto_id: null, bett_id: null, notiz: n[3] || ''});
    const t = [['Mats','München','fahrer'],['Lena','München','mitfahrer'],['Jonas','Augsburg','mitfahrer'],['Sophie','Stuttgart','zug','kommt Fr. erst abends'],['Paul','Nürnberg','offen'],['Clara','München','mitfahrer'],['Felix','Ulm','fahrer'],['Mia','Ulm','offen']].map(p);
    const a = [{id: uid(), fahrer_id: t[0].id, start_ort: 'München Hbf', abfahrt: '2027-02-13T08:00', freie_plaetze: 4, rueckfahrt: '2027-02-20T10:00', notiz: 'Dachbox ist dabei'},
               {id: uid(), fahrer_id: t[6].id, start_ort: 'Ulm', abfahrt: '2027-02-13T07:00', freie_plaetze: 3, rueckfahrt: null, notiz: ''}];
    t[1].auto_id = a[0].id; t[2].auto_id = a[0].id;
    const z = [{id: uid(), name: 'Zimmer 1', etage: 'EG', sortierung: 1}, {id: uid(), name: 'Matratzenlager', etage: 'DG', sortierung: 2}];
    const b = [['Doppelbett links',0],['Doppelbett rechts',0],['Einzelbett',0],['Platz 1',1],['Platz 2',1],['Platz 3',1],['Platz 4',1]].map(([n,i]) => ({id: uid(), zimmer_id: z[i].id, bezeichnung: n}));
    t[0].bett_id = b[0].id; t[1].bett_id = b[1].id; t[4].bett_id = b[3].id;
    return {teilnehmer: t, autos: a, zimmer: z, betten: b};
  };
  const D = demo();
  api = {
    async alles() { TABELLEN.forEach(t => S[t] = D[t].map(x => ({...x}))); },
    async neu(t, d) { const x = {id: uid(), ...d}; D[t].push(x); return x; },
    async aendern(t, id, d) {
      if (t === 'teilnehmer' && d.bett_id && D.teilnehmer.some(p => p.bett_id === d.bett_id && p.id !== id)) throw {message: 'Das Bett ist schon belegt.'};
      Object.assign(D[t].find(x => x.id === id), d);
    },
    async loeschen(t, id) {
      D[t] = D[t].filter(x => x.id !== id);
      if (t === 'autos') D.teilnehmer.forEach(p => p.auto_id === id && (p.auto_id = null));
      if (t === 'zimmer') { const ids = D.betten.filter(b => b.zimmer_id === id).map(b => b.id); D.betten = D.betten.filter(b => b.zimmer_id !== id); D.teilnehmer.forEach(p => ids.includes(p.bett_id) && (p.bett_id = null)); }
      if (t === 'betten') D.teilnehmer.forEach(p => p.bett_id === id && (p.bett_id = null));
      if (t === 'teilnehmer') { D.autos = D.autos.filter(a => a.fahrer_id !== id); }
    },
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

function meldung(text) {
  const h = $('hinweis');
  h.hidden = !text; h.textContent = text || '';
  if (text) setTimeout(() => { if (h.textContent === text) h.hidden = true; }, 6000);
}
async function tu(fn) {
  try { await fn(); await laden(); }
  catch (e) { meldung('Das hat nicht geklappt: ' + (e.message || e)); await laden(); }
}

/* ---------- Anzeige ---------- */
function zeichne() {
  const T = S.teilnehmer;
  const mitBett = T.filter(p => p.bett_id).length;
  const plaetze = S.autos.reduce((s, a) => s + (+a.freie_plaetze || 0), 0);
  const belegt = T.filter(p => p.auto_id).length;
  $('zahlen').innerHTML = [
    [T.length, 'Teilnehmer'],
    [`${mitBett}/${S.betten.length}`, 'Betten vergeben'],
    [S.autos.length, 'Autos'],
    [Math.max(plaetze - belegt, 0), 'freie Mitfahrplätze'],
  ].map(([z, l]) => `<div class="zahl"><b>${esc(z)}</b><span>${l}</span></div>`).join('');

  // Teilnehmer
  const q = $('suche').value.trim().toLowerCase();
  const liste = [...T].sort(nachName).filter(p => !q || [p.name, p.wohnort, p.notiz].join(' ').toLowerCase().includes(q));
  $('personen').innerHTML = liste.length ? liste.map(p => {
    const auto = S.autos.find(a => a.id === p.auto_id);
    const art = p.reiseart === 'mitfahrer' && auto ? `Fährt mit ${esc(pname(auto.fahrer_id))}` : REISEART[p.reiseart] || p.reiseart;
    const kl = p.reiseart === 'fahrer' ? 'fahrer' : (p.reiseart === 'offen' || (p.reiseart === 'mitfahrer' && !auto)) ? 'offen' : '';
    return `<tr>
      <td><span class="name">${esc(p.name)}</span>${p.notiz ? `<span class="notiz">${esc(p.notiz)}</span>` : ''}</td>
      <td>${esc(p.wohnort)}</td>
      <td>${p.anreise || p.abreise ? `${esc(tag(p.anreise))} bis ${esc(tag(p.abreise))}` : ''}</td>
      <td><span class="tag ${kl}">${art}</span></td>
      <td>${esc(bettText(p.bett_id)) || '<span class="leer">noch keins</span>'}</td>
      <td><button class="mini" data-act="person" data-id="${esc(p.id)}">Bearbeiten</button></td></tr>`;
  }).join('') : `<tr><td colspan="6" class="leer">${T.length ? 'Niemand gefunden.' : 'Noch niemand eingetragen. Leg mit „+ Person“ los.'}</td></tr>`;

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
  $('suchende').innerHTML = li(T.filter(p => p.reiseart === 'mitfahrer' && !p.auto_id).sort((a, b) => (a.wohnort || '').localeCompare(b.wohnort || '', 'de')));
  $('zug').innerHTML = li(T.filter(p => p.reiseart === 'zug' || p.reiseart === 'sonstiges').sort(nachName), p => p.notiz ? `<span class="notiz">${esc(p.notiz)}</span>` : '');
  $('offen').innerHTML = li(T.filter(p => p.reiseart === 'offen').sort(nachName), p => `<button class="mini" data-act="person" data-id="${esc(p.id)}">Eintragen</button>`);

  // Betten
  const ohne = T.filter(p => !p.bett_id).sort(nachName);
  const zim = [...S.zimmer].sort((a, b) => (a.sortierung || 0) - (b.sortierung || 0) || (a.name || '').localeCompare(b.name || '', 'de', {numeric: true}));
  $('zimmer').innerHTML = zim.length ? zim.map(z => {
    const bs = S.betten.filter(b => b.zimmer_id === z.id);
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
          </select></div>`;
      }).join('') || '<p class="leer">Noch keine Betten.</p>'}
    </article>`;
  }).join('') : '<p class="leer">Noch keine Zimmer angelegt. Leg mit „+ Zimmer“ die Zimmer der Hütte an.</p>';
  $('ohnebett').innerHTML = ohne.length ? ohne.map(p => `<li>${esc(p.name)}</li>`).join('') : '<li class="leer" style="background:none">Alle haben ein Bett.</li>';

  $('fuss').textContent = live ? 'Änderungen werden live für alle gespeichert.' : 'Demo-Modus mit Beispieldaten: Änderungen werden nicht gespeichert, bis die Datenbank in config.js eingetragen ist.';
}

async function laden() {
  try { await api.alles(); } catch (e) { meldung('Daten konnten nicht geladen werden: ' + (e.message || e)); }
  if (!document.activeElement || !document.activeElement.closest('#v-betten select, #v-anreise select')) zeichne();
  else setTimeout(laden, 1500);
}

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
const wahl = (id, label, opts, val) => `<label>${label}<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const wert = id => $(id).value.trim();

function personDialog(p = {}) {
  dialog(p.id ? 'Person bearbeiten' : 'Neue Person',
    feld('f-name', 'Name', p.name, 'text', 'required autocomplete="off"') +
    feld('f-ort', 'Wohnort / Startort', p.wohnort) +
    `<div class="reihe">${feld('f-an', 'Anreise', p.anreise || cfg.standardAnreise || '', 'date')}${feld('f-ab', 'Abreise', p.abreise || cfg.standardAbreise || '', 'date')}</div>` +
    wahl('f-art', 'Wie reist die Person an?', Object.entries(REISEART), p.reiseart || 'offen') +
    feld('f-notiz', 'Notiz (z. B. kommt später, vegetarisch)', p.notiz),
    async () => {
      const d = {name: wert('f-name'), wohnort: leer(wert('f-ort')), anreise: leer(wert('f-an')), abreise: leer(wert('f-ab')), reiseart: wert('f-art'), notiz: leer(wert('f-notiz'))};
      if (!d.name) throw {message: 'Bitte einen Namen eingeben.'};
      if (d.reiseart !== 'mitfahrer') d.auto_id = null;
      if (p.id) await api.aendern('teilnehmer', p.id, d); else await api.neu('teilnehmer', d);
    },
    p.id && (async () => {
      for (const a of S.autos.filter(a => a.fahrer_id === p.id)) for (const m of S.teilnehmer.filter(m => m.auto_id === a.id)) await api.aendern('teilnehmer', m.id, {auto_id: null});
      await api.loeschen('teilnehmer', p.id);
    }));
}

function autoDialog(a = {}) {
  const leute = [...S.teilnehmer].sort(nachName).map(p => [p.id, p.name]);
  if (!leute.length) { meldung('Trag zuerst die Fahrerin oder den Fahrer als Person ein.'); return; }
  dialog(a.id ? 'Auto bearbeiten' : 'Neues Auto',
    wahl('f-fahrer', 'Wer fährt?', leute, a.fahrer_id) +
    feld('f-start', 'Abfahrtsort', a.start_ort) +
    `<div class="reihe">${feld('f-abf', 'Abfahrt', fuerInput(a.abfahrt), 'datetime-local')}${feld('f-plaetze', 'Freie Plätze', a.freie_plaetze ?? 3, 'number', 'min="0" max="8"')}</div>` +
    feld('f-rueck', 'Rückfahrt', fuerInput(a.rueckfahrt), 'datetime-local') +
    feld('f-notiz', 'Notiz (z. B. Dachbox, Spritkosten teilen)', a.notiz),
    async () => {
      const d = {fahrer_id: wert('f-fahrer'), start_ort: leer(wert('f-start')), abfahrt: leer(wert('f-abf')), freie_plaetze: +wert('f-plaetze') || 0, rueckfahrt: leer(wert('f-rueck')), notiz: leer(wert('f-notiz'))};
      if (a.id) await api.aendern('autos', a.id, d); else await api.neu('autos', d);
      await api.aendern('teilnehmer', d.fahrer_id, {reiseart: 'fahrer', auto_id: null});
    },
    a.id && (async () => {
      for (const m of S.teilnehmer.filter(m => m.auto_id === a.id)) await api.aendern('teilnehmer', m.id, {auto_id: null});
      await api.loeschen('autos', a.id);
      if (person(a.fahrer_id)?.reiseart === 'fahrer') await api.aendern('teilnehmer', a.fahrer_id, {reiseart: 'offen'});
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
          const wer = S.teilnehmer.find(p => p.bett_id === bs[i].id);
          if (wer) await api.aendern('teilnehmer', wer.id, {bett_id: null});
          await api.loeschen('betten', bs[i].id);
        }
      }
    },
    z.id && (async () => {
      for (const p of S.teilnehmer.filter(p => bs.some(b => b.id === p.bett_id))) await api.aendern('teilnehmer', p.id, {bett_id: null});
      await api.loeschen('zimmer', z.id);
    }));
}

/* ---------- Ereignisse ---------- */
$('dlg-form').addEventListener('submit', async e => {
  e.preventDefault();
  try { await onSave(); $('dlg').close(); await laden(); }
  catch (err) { $('dlg-fehler').textContent = err.message || String(err); }
});
$('dlg-abbrechen').addEventListener('click', () => $('dlg').close());
$('dlg-loeschen').addEventListener('click', async () => {
  const b = $('dlg-loeschen');
  if (b.dataset.sicher !== '1') { b.dataset.sicher = '1'; b.textContent = 'Wirklich löschen?'; return; }
  b.dataset.sicher = ''; b.textContent = 'Löschen';
  try { await onDel(); $('dlg').close(); await laden(); }
  catch (err) { $('dlg-fehler').textContent = err.message || String(err); }
});
$('dlg').addEventListener('close', () => { const b = $('dlg-loeschen'); b.dataset.sicher = ''; b.textContent = 'Löschen'; });

$('neu-person').addEventListener('click', () => personDialog());
$('neu-auto').addEventListener('click', () => autoDialog());
$('neu-zimmer').addEventListener('click', () => zimmerDialog());
$('suche').addEventListener('input', zeichne);

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.act === 'person') personDialog(person(id));
  if (b.dataset.act === 'auto') autoDialog(S.autos.find(a => a.id === id));
  if (b.dataset.act === 'zimmer') zimmerDialog(S.zimmer.find(z => z.id === id));
  if (b.dataset.act === 'aussteigen') tu(() => api.aendern('teilnehmer', id, {auto_id: null}));
});
document.addEventListener('change', e => {
  const s = e.target;
  if (s.dataset.act === 'einsteigen' && s.value) tu(() => api.aendern('teilnehmer', s.value, {auto_id: s.dataset.auto, reiseart: 'mitfahrer'}));
  if (s.dataset.act === 'bett') tu(async () => {
    if (s.dataset.alt) await api.aendern('teilnehmer', s.dataset.alt, {bett_id: null});
    if (s.value) await api.aendern('teilnehmer', s.value, {bett_id: s.dataset.bett});
  }).then(() => s.blur());
});

/* ---------- Ansichten über #hash ---------- */
function ansicht() {
  const v = ['teilnehmer', 'anreise', 'betten'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'teilnehmer';
  document.querySelectorAll('.view').forEach(x => x.hidden = x.id !== 'v-' + v);
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
}
addEventListener('hashchange', ansicht);

if (cfg.titel) { $('titel').textContent = cfg.titel; document.title = cfg.titel; }
ansicht();
laden().then(() => api.abonnieren(laden));
if (!live) meldung('Demo-Modus: Noch keine Datenbank verbunden, du siehst Beispieldaten.');
}
