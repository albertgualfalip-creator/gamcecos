// UCT game, player's screen: the incident card and the map with the units; choose which units to activate (or
// none) and whether to request the HEMS, as fast as possible. Then the right answer and the points.
import { LLETRA, NOM_TIPUS, nouMapa, pintaIncident, pintaHospitals, pintaUnitats, enquadra } from './mapa-chronos.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const guardat = (clau, valor) => {
  try { if (valor !== undefined) localStorage.setItem(clau, valor); return localStorage.getItem(clau) ?? valor; } catch { return valor; }
};
const codi = (new URLSearchParams(location.search).get('codi') || '').trim().toUpperCase();
const client = guardat('gamcecos-client') || guardat('gamcecos-client', Math.random().toString(36).slice(2) + Date.now().toString(36));
let nom = guardat(`gamcecos-uct-nom-${codi}`) || '';
let vista = null, pantalla = '', consola = null, enviant = false;
const HEMS_TEXT = { no: 'No calia', si: 'Calia demanar-lo', opcional: 'Opcional' };

async function post(ruta, dades) {
  const r = await fetch(`${ruta}?codi=${codi}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client, nom, ...dades }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
}

// ---------- entry ----------

function entrada(error = '') {
  pantalla = 'entrada';
  $('ju-contingut').innerHTML = `<form id="ju-entra" class="panell ju-entra">
    <h1>Joc UCT · ${esc(codi)}</h1>
    <p class="suau">Entrarà un incident amb la carta del 112. Decideix tan ràpid com puguis quines unitats actives i si demanes el HEMS.</p>
    <label>El teu nom <input name="nom" maxlength="30" required autocomplete="off" value="${esc(nom)}"></label>
    <button class="boto gran-boto">Entrar ▶</button><p class="error">${esc(error)}</p></form>`;
  $('ju-entra').onsubmit = async e => {
    e.preventDefault();
    nom = e.target.nom.value.trim();
    try { vista = await post('/api/uct/entra'); guardat(`gamcecos-uct-nom-${codi}`, nom); pinta(); } catch (err) { entrada(err.message); }
  };
  document.querySelector('#ju-entra input').focus();
}

// ---------- the decision console ----------

function construeixConsola(inc, segons) {
  surtConsola();
  pantalla = `consola-${inc.numero}`;
  const unitats = [...inc.unitats].sort((a, b) => a.ocupada - b.ocupada || a.eta - b.eta);
  consola = { sel: new Set(), hems: false, inici: Date.now() - (segons || 0) * 1000, objectiu: inc.objectiu };
  $('ju-contingut').innerHTML = `<div class="ju-consola">
    <section class="ju-fitxa">
      <div class="ju-alerta"><span>INCIDENT ${inc.numero}/${inc.total}</span><span class="ju-temps" id="ju-temps">00:00</span></div>
      <div class="ju-camps"><div><label>Municipi</label><b>${esc(inc.lloc.municipi)}</b></div><div><label>Zona</label>${esc(inc.lloc.zona || '')}</div></div>
      <div class="ju-carta"><label>Informació 112</label>${esc(inc.carta)}</div>
      <div><label>Unitats a activar</label><div id="ju-triades" class="ju-triades"></div></div>
      <button type="button" class="ju-hems" id="ju-hems">🚁 Sol·licitar HEMS</button>
      <button type="button" class="boto gran-boto ju-activa" id="ju-activa" disabled></button>
      <button type="button" class="boto secundari" id="ju-cap"></button>
      <p class="suau ju-tecles"><b>Enter</b> activa · <b>H</b> HEMS · objectiu ${inc.objectiu} s</p>
    </section>
    <section class="ju-mapa"><div id="ju-mapa"></div>${llegenda()}</section>
    <section class="ju-llista"><label>Unitats per temps d'arribada</label>
      <div>${unitats.map(u => `<button type="button" class="ju-unitat ${u.ocupada ? 'ocupada' : ''}" data-u="${esc(u.indicatiu)}" ${u.ocupada ? 'disabled' : ''}>
        <span class="chr-unitat petita ${u.ocupada ? 'ocupada' : ''}">${LLETRA[u.tipus] || '?'}</span><b>${esc(u.indicatiu)}</b>
        <span class="ju-tipus" title="${esc(NOM_TIPUS[u.tipus] || u.tipus)}">${esc(u.tipus)}</span><span class="ju-eta">${u.ocupada ? 'OCUPADA' : `${u.eta}'`}</span>
        <span class="ju-base">${esc(u.base)}</span></button>`).join('')}</div></section>
  </div>`;
  const mapa = nouMapa('ju-mapa');
  pintaHospitals(mapa, inc.hospitals);
  pintaIncident(mapa, inc.lloc);
  consola.marques = pintaUnitats(mapa, unitats, { onClick: commuta });
  enquadra(mapa, inc.lloc, unitats);
  document.querySelectorAll('[data-u]').forEach(b => b.onclick = () => commuta(b.dataset.u));
  $('ju-hems').onclick = () => { consola.hems = !consola.hems; resum(); };
  $('ju-activa').onclick = () => consola.sel.size && decideix([...consola.sel]);
  $('ju-cap').onclick = () => decideix([]);
  document.onkeydown = e => {
    if (!consola || e.target.closest?.('input, textarea')) return;
    if (e.key === 'Enter' && consola.sel.size) { e.preventDefault(); decideix([...consola.sel]); }
    if (e.key.toLowerCase() === 'h') { consola.hems = !consola.hems; resum(); }
  };
  const rellotge = () => {
    const s = Math.round((Date.now() - consola.inici) / 1000), el = $('ju-temps');
    el.textContent = mmss(s);
    el.classList.toggle('tard', s > consola.objectiu);
  };
  consola.rellotge = setInterval(rellotge, 250);
  rellotge();
  resum();
}

function commuta(id) {
  const { sel, marques } = consola;
  sel.has(id) ? sel.delete(id) : sel.add(id);
  marques.get(id).posa(sel.has(id) ? 'triada' : '', sel.has(id));
  document.querySelector(`[data-u="${id}"]`)?.classList.toggle('triada', sel.has(id));
  resum();
}

function resum() {
  const ids = [...consola.sel];
  $('ju-triades').innerHTML = ids.map(id => { const { u } = consola.marques.get(id); return `<span class="ju-xip"><span class="chr-unitat petita triada">${LLETRA[u.tipus] || '?'}</span>${esc(id)} · ${u.eta}'</span>`; }).join('')
    + (consola.hems ? '<span class="ju-xip hems">🚁 HEMS</span>' : '') || '<span class="suau">Toca les unitats al mapa o a la llista</span>';
  $('ju-hems').classList.toggle('actiu', consola.hems);
  $('ju-hems').textContent = consola.hems ? '🚁 HEMS sol·licitat ✓' : '🚁 Sol·licitar HEMS';
  $('ju-activa').disabled = !ids.length;
  $('ju-activa').textContent = ids.length ? `🚑 Activar ${ids.join(' · ')}${consola.hems ? ' + HEMS' : ''}` : '🚑 Activar';
  $('ju-cap').textContent = consola.hems ? '🚁 Només el HEMS, cap unitat' : '📞 No activar cap unitat';
}

async function decideix(recursos) {
  if (enviant) return;
  enviant = true;
  const hems = consola.hems;
  try { vista = await post('/api/uct/resposta', { recursos, hems }); surtConsola(); pinta(); }
  catch (e) { alert(e.message); }
  finally { enviant = false; }
}

function surtConsola() {
  if (!consola) return;
  clearInterval(consola.rellotge);
  document.onkeydown = null;
  consola = null;
}

const llegenda = () => `<div class="chr-llegenda">${Object.entries(LLETRA).map(([t, l]) => `<span><span class="chr-unitat petita">${l}</span>${t}</span>`).join('')}
  <span><span class="chr-unitat petita ocupada">B</span>ocupada</span><span><span class="chr-hospital">H</span>hospital</span></div>`;

// ---------- results ----------

function resultats(v) {
  const inc = v.incident, s = inc.solucio, r = v.resposta, p = v.puntuacio;
  pantalla = `resultats-${inc.numero}`;
  const meves = r?.recursos || [];
  const bona = id => s.correctes.includes(id) || s.acceptables.includes(id);
  $('ju-contingut').innerHTML = `<div class="ju-resultat">
    <section class="ju-fitxa">
      <div class="ju-alerta fosca"><span>INCIDENT ${inc.numero}/${inc.total} · RESULTAT</span></div>
      <p class="ju-punts">${p ? `${p.punts}<small> / ${p.maxim}</small>` : '—'}</p>
      ${p ? `<div class="ju-desglos"><span>🚑 Unitats <b>${p.unitats}</b>/6</span><span>🚁 HEMS <b>${p.hems}</b>/2</span><span>⏱ Rapidesa <b>${p.rapidesa}</b>/2</span></div>` : ''}
      <div class="ju-carta"><label>${esc(inc.lloc.municipi)}</label>${esc(inc.carta)}</div>
      <p><span class="suau">Correcte:</span> <b>${esc(s.text)}</b>${s.correctes.length ? ` <span class="suau">(${esc(s.correctes.join(', '))})</span>` : ''}<br>
        <span class="suau">HEMS:</span> <b>${HEMS_TEXT[s.hems]}</b></p>
      <p><span class="suau">La teva decisió:</span> <b>${r ? `${esc(meves.join(', ') || 'cap unitat')}${r.hems ? ' + HEMS' : ''}` : 'no has decidit'}</b>${r ? ` <span class="suau">en ${r.temps} s</span>` : ''}</p>
      ${p?.avisos.length ? `<ul class="ju-avisos">${p.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : p ? '<p class="encert">✓ Decisió perfecta</p>' : ''}
      ${s.explicacio ? `<div class="explicacio"><b>Per què</b><p>${esc(s.explicacio)}</p></div>` : ''}
      <p class="suau">Vas ${v.jo.posicio}è de ${v.jugadors} amb ${v.jo.punts} punts. Espera el següent incident.</p>
    </section>
    <section class="ju-mapa"><div id="ju-mapa"></div>${llegenda()}</section>
  </div>`;
  const mapa = nouMapa('ju-mapa');
  pintaHospitals(mapa, inc.hospitals);
  pintaIncident(mapa, inc.lloc);
  const marques = pintaUnitats(mapa, inc.unitats);
  for (const id of s.correctes) marques.get(id)?.posa(meves.includes(id) ? 'correcta triada' : 'correcta', true);
  for (const id of meves) if (!s.correctes.includes(id)) marques.get(id)?.posa(bona(id) ? 'acceptable triada' : 'error triada', true);
  enquadra(mapa, inc.lloc, inc.unitats.filter(u => s.correctes.includes(u.indicatiu) || meves.includes(u.indicatiu)), 12);
}

// ---------- screens ----------

function pinta() {
  const v = vista;
  $('ju-jo').textContent = v.jo ? `${v.jo.nom} · ${v.jo.punts} punts${v.jo.posicio ? ` · ${v.jo.posicio}è/${v.jugadors}` : ''}` : '';
  $('ju-incident').textContent = v.incident ? `Incident ${v.incident.numero} de ${v.incident.total}` : '';
  if (!v.jo) { if (pantalla !== 'entrada') entrada(); return; }
  document.body.classList.toggle('ju-ample', ['oberta', 'resultats'].includes(v.estat) && !(v.estat === 'oberta' && v.resposta));
  if (v.estat === 'oberta' && !v.resposta) { if (pantalla !== `consola-${v.incident.numero}`) construeixConsola(v.incident, v.segons); return; }
  surtConsola();
  if (v.estat === 'resultats') { if (pantalla !== `resultats-${v.incident.numero}`) resultats(v); return; }
  const clau = `${v.estat}-${v.incident?.numero}-${v.decidits}-${v.jugadors}`;
  if (pantalla === clau) return;
  pantalla = clau;
  const missatge = v.estat === 'espera' ? `<h2>Hola, ${esc(v.jo.nom)}!</h2><p>Ja ets dins. Quan el tutor llanci el primer incident, sortirà aquí.</p><p class="suau">${v.jugadors} jugadors connectats.</p>`
    : v.estat === 'oberta' ? `<h2>Decisió enviada ✓</h2><p>${v.resposta.recursos.length ? `Has activat <b>${esc(v.resposta.recursos.join(', '))}</b>` : 'No has activat cap unitat'}${v.resposta.hems ? ' i has demanat el <b>HEMS</b>' : ''} en <b>${v.resposta.temps} s</b>.</p>
        <p class="suau">Esperant la resta: ${v.decidits} de ${v.jugadors} han decidit.</p>`
    : `<h2>🏆 Final</h2><ol class="ju-podi">${(v.podi || []).map(x => `<li><b>${esc(x.nom)}</b> · ${x.punts} punts</li>`).join('')}</ol>
        <p>Has quedat <b>${v.jo.posicio}è</b> de ${v.jugadors} amb <b>${v.jo.punts}</b> punts.</p>`;
  $('ju-contingut').innerHTML = `<div class="panell ju-espera">${missatge}</div>`;
}

async function actualitza() {
  try {
    const r = await fetch(`/api/uct/estat?codi=${codi}&client=${encodeURIComponent(client)}`, { cache: 'no-store' });
    if (r.status === 404) { $('ju-contingut').innerHTML = `<div class="panell ju-espera"><h2>No hi ha cap partida amb el codi ${esc(codi)}</h2><p><a href="/">Torna a l'inici</a> i revisa el codi.</p></div>`; pantalla = 'error'; return; }
    vista = await r.json();
    if (pantalla !== 'entrada' || vista.jo) pinta();
  } catch { /* next time */ }
}

if (!codi) location.href = '/';
else { actualitza(); setInterval(actualitza, 1000); }
