// UCT game, tutor's screen (made to be projected): choose the incidents, then launch them one by one, close each to
// show the right answer on the map and the class decisions, and finish with the ranking.
// Keyboard: space or → does the next step.
import { nouMapa, pintaIncident, pintaHospitals, pintaUnitats, enquadra, fitxaIncident, alarma } from './mapa-chronos.mjs';
import { netejaRespostes, textRespostes } from './respostes-uct.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const codi = (new URLSearchParams(location.search).get('codi') || '').toUpperCase();
const ESTAT_PETICIO = { no: 'No calia', si: 'Calia', opcional: 'Opcional' };
let vista = null, pantalla = '', rellotge = null;

// ---------- choosing the incidents ----------

async function triaIncidents() {
  const r = await fetch('/api/uct/incidents', { cache: 'no-store' });
  if (r.status === 401) { location.href = '/'; return; }
  const { incidents } = await r.json();
  const { peticions = [] } = await fetch('/api/uct/camps', { cache: 'no-store' }).then(x => x.json()).catch(() => ({}));
  const nomPeticio = id => peticions.find(p => p.id === id)?.nom || id;
  const perfils = [...new Set(incidents.flatMap(i => i.perfils || []))].sort();
  $('ju-contingut').innerHTML = `<div class="panell ju-tria">
    <h1>Nova partida del joc UCT</h1>
    <p class="suau">Trieu els incidents i l'ordre en què sortiran. Els jugadors entren amb el codi des de l'ordinador o el mòbil.</p>
    ${perfils.length ? `<label>Perfil <select id="ju-perfil"><option value="">Tots</option>${perfils.map(p => `<option>${esc(p)}</option>`).join('')}</select></label>` : ''}
    <div class="ju-tria-accions"><button type="button" class="boto-petit" id="ju-tots">Marcar tots</button><button type="button" class="boto-petit" id="ju-cap">Desmarcar</button>
      <a class="boto-petit" href="/app/uct-incidents.html">✎ Preparar incidents</a></div>
    <ol id="ju-llista" class="ju-llista-incidents">${incidents.map(i => `<li data-perfils="${esc((i.perfils || []).join('|'))}"><label class="casella"><input type="checkbox" value="${esc(i.id)}" checked>
      <b>${esc(i.titol)}</b> <span class="suau">· ${esc(i.lloc?.municipi || '')} · ${i.mode === 'manual' ? 'unitats triades' : esc(textRespostes(netejaRespostes(i.respostes, i.nombre)))}${Object.entries(i.peticions || {}).filter(([, e]) => e === 'si').map(([id]) => ` + ${esc(nomPeticio(id))}`).join('')} · ${i.objectiu} s</span></label></li>`).join('')}</ol>
    ${incidents.length ? '' : '<p>Encara no hi ha cap incident. <a href="/app/uct-incidents.html">Creeu-ne</a>.</p>'}
    <button class="boto gran-boto" id="ju-crea">▶ Crear la partida</button><p class="error" id="ju-error"></p></div>`;
  const caselles = () => [...document.querySelectorAll('#ju-llista input')].filter(c => !c.closest('li').hidden);
  $('ju-tots').onclick = () => caselles().forEach(c => { c.checked = true; });
  $('ju-cap').onclick = () => caselles().forEach(c => { c.checked = false; });
  $('ju-perfil')?.addEventListener('change', e => document.querySelectorAll('#ju-llista li').forEach(li => { li.hidden = !!e.target.value && !li.dataset.perfils.split('|').includes(e.target.value); }));
  $('ju-crea').onclick = async () => {
    const ids = caselles().filter(c => c.checked).map(c => c.value);
    const r2 = await fetch('/api/uct/nova', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const d = await r2.json();
    if (!r2.ok) { $('ju-error').textContent = d.error; return; }
    location.search = `?codi=${d.codi}`;
  };
}

// ---------- running the game ----------

async function ordre(tipus) {
  const r = await fetch(`/api/uct/ordre?codi=${codi}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipus }) });
  if (!r.ok) alert((await r.json()).error);
  actualitza();
}

function controls(v) {
  const queden = v.index + 1 < v.incidents.length;
  const seguent = queden ? `▶ Llançar l'incident ${v.index + 2} de ${v.incidents.length}` : null;
  const accions = v.estat === 'espera' ? [['seguent', seguent]]
    : v.estat === 'oberta' ? [['tanca', '■ Tancar i corregir']]
      : v.estat === 'resultats' ? [queden && ['seguent', seguent], ['final', '🏆 Classificació final']] : [];
  const botons = accions.filter(Boolean);
  $('ju-control').hidden = !botons.length;
  $('ju-control').innerHTML = botons.map(([t, text], i) => `<button class="boto ${i ? 'secundari' : ''}" data-ordre="${t}">${text}</button>`).join('')
    + '<span class="suau">Espai o → per continuar</span>';
  $('ju-control').querySelectorAll('[data-ordre]').forEach(b => b.onclick = () => ordre(b.dataset.ordre));
  document.onkeydown = e => {
    if (![' ', 'ArrowRight'].includes(e.key) || !botons.length) return;
    e.preventDefault();
    ordre(botons[0][0]);
  };
}

const xips = jugadors => jugadors.map(j => `<span class="ju-jugador ${j.decidit ? 'fet' : ''}">${j.decidit ? '✓ ' : ''}${esc(j.nom)}</span>`).join('') || '<span class="suau">Encara no hi ha ningú.</span>';

function espera(v) {
  const url = `${location.host}/${codi}`;
  if (pantalla !== 'espera') {
    pantalla = 'espera';
    $('ju-contingut').innerHTML = `<div class="ju-espera-sala">
      <div class="panell ju-codi"><p>Entreu a</p><b class="ju-url">${esc(url)}</b><p>o amb el codi</p><b class="ju-codi-gran">${esc(codi)}</b><div id="ju-qr"></div></div>
      <div class="panell"><h2>Jugadors <span id="ju-n"></span></h2><div id="ju-jugadors" class="ju-jugadors"></div>
        <p class="suau">Sortiran ${v.incidents.length} incidents. A cada un: llegiu la carta i decidiu de seguida quines unitats activeu i si cal fer alguna petició (HEMS, risc afegit, UIS...). Compten l'encert i la rapidesa.</p></div></div>`;
    if (window.QRCode) new QRCode($('ju-qr'), { text: `${location.origin}/${codi}`, width: 180, height: 180 });
  }
  $('ju-n').textContent = `(${v.jugadors.length})`;
  $('ju-jugadors').innerHTML = xips(v.jugadors);
}

function oberta(v) {
  const inc = v.incident;
  if (pantalla !== `oberta-${inc.numero}`) {
    pantalla = `oberta-${inc.numero}`;
    $('ju-contingut').innerHTML = `<div class="ju-sala-incident">
      <section class="ju-fitxa">
        <div class="ju-alerta"><span>INCIDENT ${inc.numero}/${inc.total}</span><span class="ju-temps" id="ju-temps">00:00</span></div>
        ${fitxaIncident(inc)}
        <div class="ju-carta gran"><label>Informació 112</label>${esc(inc.carta)}</div>
        <p class="ju-progres" id="ju-progres"></p><div id="ju-jugadors" class="ju-jugadors"></div>
      </section>
      <section class="ju-mapa"><div id="ju-mapa"></div></section></div>`;
    if ((v.segons || 0) < 10) alarma();
    const mapa = nouMapa('ju-mapa');
    pintaHospitals(mapa, inc.hospitals);
    pintaIncident(mapa, inc.lloc);
    pintaUnitats(mapa, inc.unitats);
    enquadra(mapa, inc.lloc, inc.unitats, 8);
    const inici = Date.now() - (v.segons || 0) * 1000;
    clearInterval(rellotge);
    rellotge = setInterval(() => {
      const s = Math.round((Date.now() - inici) / 1000), el = $('ju-temps');
      if (!el) return clearInterval(rellotge);
      el.textContent = mmss(s);
      el.classList.toggle('tard', s > inc.objectiu);
    }, 250);
  }
  $('ju-progres').innerHTML = `<b>${v.decidits}</b> de ${v.jugadors.length} han decidit · objectiu ${inc.objectiu} s`;
  $('ju-jugadors').innerHTML = xips(v.jugadors);
}

function barres(files) {
  const max = Math.max(1, ...files.map(f => f.n));
  return files.map(f => `<div class="ju-barra-fila ${f.classe || ''}"><span>${f.text}</span><span class="ju-barra-fons"><span style="width:${(100 * f.n) / max}%"></span></span><b>${f.n}</b></div>`).join('');
}

const ranquing = (llista, n, darrer = true) => `<ol class="ju-ranquing">${llista.slice(0, n).map(x => `<li><b>${esc(x.nom)}</b><span>${x.punts}${darrer && x.darrer != null ? ` <small>+${x.darrer}</small>` : ''}</span></li>`).join('')}</ol>`;

function resultats(v) {
  const inc = v.incident, s = inc.solucio, d = v.distribucio;
  if (pantalla === `resultats-${inc.numero}`) return;
  pantalla = `resultats-${inc.numero}`;
  clearInterval(rellotge);
  const unitat = id => inc.unitats.find(u => u.indicatiu === id);
  const bona = id => s.correctes.includes(id) || s.acceptables.includes(id);
  const triades = Object.entries(d.unitats).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => {
    const u = unitat(id);
    return { n, classe: id === 'cap' ? (s.correctes.length ? 'mala' : 'bona') : bona(id) ? 'bona' : 'mala',
      text: id === 'cap' ? 'Cap unitat' : `<b>${esc(id)}</b> ${esc(u?.tipus || '')} · ${u?.eta ?? '?'}'` };
  });
  const mitjana = d.temps.length ? Math.round(d.temps.reduce((a, b) => a + b, 0) / d.temps.length) : null;
  const dins = d.temps.filter(t => t <= inc.objectiu).length;
  $('ju-contingut').innerHTML = `<div class="ju-sala-incident">
    <section class="ju-fitxa">
      <div class="ju-alerta fosca"><span>INCIDENT ${inc.numero}/${inc.total} · ${esc(inc.lloc.municipi.toUpperCase())}${inc.hora ? ` · ${esc(inc.hora)}` : ''}</span></div>
      <div class="ju-solucio"><label>Correcte</label>${(s.alternatives || [{ text: s.text, correctes: s.correctes }]).map((a, i) => `${i ? '<label>o bé</label>' : ''}<b>${esc(a.text)}</b>${a.correctes.length ? `<span>${esc(a.correctes.join(' · '))}</span>` : ''}`).join('')}
        ${s.peticions.map(x => { const p = inc.peticions.find(y => y.id === x.id); return `<span>${esc(p.icona || '')} ${esc(p.nom)}: ${ESTAT_PETICIO[x.estat]}</span>`; }).join('')}</div>
      ${s.explicacio ? `<p class="ju-explicacio">${esc(s.explicacio)}</p>` : ''}
      <div class="ju-xifres"><div><b>${d.encerts}</b><span>unitats perfectes</span></div><div><b>${mitjana ?? '—'}${mitjana != null ? ' s' : ''}</b><span>temps mitjà</span></div>
        <div><b>${dins}</b><span>en ${inc.objectiu} s o menys</span></div></div>
      <h3>Peticions</h3>${barres(inc.peticions.map(p => { const e = s.peticions.find(x => x.id === p.id).estat;
        return { n: d.peticions[p.id] || 0, classe: e === 'no' ? 'mala' : 'bona', text: `${esc(p.icona || '')} ${esc(p.nom)} <span class="suau">· ${ESTAT_PETICIO[e].toLowerCase()}</span>` }; }))}
      <h3>Què han activat</h3>${barres(triades) || '<p class="suau">Ningú ha decidit.</p>'}
      <h3>Classificació</h3>${ranquing(v.classificacio, 5)}
    </section>
    <section class="ju-mapa"><div id="ju-mapa"></div></section></div>`;
  const mapa = nouMapa('ju-mapa');
  pintaHospitals(mapa, inc.hospitals);
  pintaIncident(mapa, inc.lloc);
  const marques = pintaUnitats(mapa, inc.unitats);
  for (const id of s.correctes) marques.get(id)?.posa('correcta', true);
  for (const [id] of Object.entries(d.unitats)) if (id !== 'cap' && !s.correctes.includes(id)) marques.get(id)?.posa(bona(id) ? 'acceptable' : 'error', true);
  enquadra(mapa, inc.lloc, inc.unitats.filter(u => s.correctes.includes(u.indicatiu) || d.unitats[u.indicatiu]), 12);
}

function final(v) {
  if (pantalla === `final-${v.classificacio.length}`) return;
  pantalla = `final-${v.classificacio.length}`;
  const [a, b, c] = v.classificacio;
  const graó = (x, lloc) => x ? `<div class="ju-grao g${lloc}"><span class="ju-nom">${esc(x.nom)}</span><span class="ju-pt">${x.punts} punts</span><div>${lloc}</div></div>` : '';
  $('ju-contingut').innerHTML = `<div class="panell ju-final"><h1>🏆 Classificació final</h1>
    <div class="ju-podi-grafic">${graó(b, 2)}${graó(a, 1)}${graó(c, 3)}</div>${ranquing(v.classificacio, 30, false)}
    <p><a class="boto secundari" href="/app/uct-joc.html">Nova partida</a></p></div>`;
}

function pinta(v) {
  $('ju-incident').textContent = v.incident ? `Incident ${v.incident.numero} de ${v.incident.total}` : '';
  $('ju-info').textContent = `Codi ${codi} · ${v.jugadors.length} jugadors`;
  document.body.classList.toggle('ju-ample', ['oberta', 'resultats'].includes(v.estat));
  controls(v);
  ({ espera, oberta, resultats, final })[v.estat](v);
}

async function actualitza() {
  try {
    const r = await fetch(`/api/uct/tutor?codi=${codi}`, { cache: 'no-store' });
    if (r.status === 404) { $('ju-contingut').innerHTML = '<div class="panell"><h2>Aquesta partida ja no existeix</h2><p><a href="/app/uct-joc.html">Crear-ne una de nova</a></p></div>'; return; }
    vista = await r.json();
    pinta(vista);
  } catch { /* next time */ }
}

if (codi) { actualitza(); setInterval(actualitza, 1000); } else triaIncidents();
