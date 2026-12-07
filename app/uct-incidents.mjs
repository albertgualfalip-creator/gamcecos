// UCT game: the incident library. Each incident is a 112 card in a municipality and its right answer: the nearest
// units of each kind (automatic) or the units the tutor marks on the map.
import { carregaMunicipis, lloc } from './aula-editor.mjs';
import { LLETRA, nouMapa, pintaIncident, pintaUnitats, enquadra } from './mapa-chronos.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = $('form');
const CICLE = ['fora', 'lliure', 'correcta', 'acceptable', 'ocupada'];
const NOM_ESTAT = { fora: 'No surt', lliure: 'Lliure', correcta: '✓ Correcta', acceptable: '≈ Acceptable', ocupada: 'Ocupada' };
let incidents = [], actual = null, candidates = [], estat = new Map(), mapa = null, canvis = false;

async function carrega() {
  const r = await fetch('/api/uct/incidents', { cache: 'no-store' });
  if (r.status === 401) { location.href = '/'; return; }
  incidents = (await r.json()).incidents;
  llista();
}

function llista() {
  $('llista').innerHTML = incidents.map(i => `<li class="${i.id === actual?.id ? 'actiu' : ''}" data-id="${esc(i.id)}"><b>${esc(i.titol)}</b>
    <span class="suau">${esc(i.lloc?.municipi || '')} · ${i.mode === 'manual' ? 'unitats triades' : `${i.nombre.SVA} SVA + ${i.nombre.SVB} SVB`}${i.hems === 'si' ? ' + HEMS' : ''}</span></li>`).join('')
    || '<li class="suau">Encara no n\'hi ha cap.</li>';
  $('llista').querySelectorAll('[data-id]').forEach(li => li.onclick = () => {
    if (canvis && !confirm('Hi ha canvis sense desar. Voleu sortir igualment?')) return;
    obre(incidents.find(i => i.id === li.dataset.id));
  });
}

function obre(i) {
  actual = i;
  $('buit').hidden = true;
  f.hidden = false;
  $('titol-form').textContent = i.id ? i.titol : 'Incident nou';
  $('esborra').hidden = $('duplica').hidden = !i.id;
  f.titol.value = i.titol || '';
  f.municipi.value = i.lloc?.municipi || '';
  f.objectiu.value = String(i.objectiu || 20);
  if (!f.objectiu.value) f.objectiu.value = '20';
  f.hems.value = i.hems || 'no';
  f.carta.value = i.carta || '';
  f.querySelector(`[name=mode][value=${i.mode === 'manual' ? 'manual' : 'auto'}]`).checked = true;
  f.SVA.value = i.nombre?.SVA ?? 1;
  f.SVB.value = i.nombre?.SVB ?? 1;
  f.explicacio.value = i.explicacio || '';
  f.perfils.value = (i.perfils || []).join(', ');
  estat = new Map((i.unitats || []).map(u => [u.indicatiu, u.estat]));
  canvis = false;
  $('estat-desat').textContent = i.id ? '' : 'Sense desar';
  $('error').textContent = '';
  llista();
  carregaUnitats();
}

const mode = () => f.querySelector('[name=mode]:checked').value;

// Nearby units of the municipality, then the map and the list
async function carregaUnitats() {
  const l = lloc(f.municipi.value);
  if (!l) { candidates = []; pintaMapa(null); return; }
  const r = await fetch('/api/uct/unitats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lloc: l }) });
  candidates = (await r.json()).unitats;
  pintaMapa(l);
}

// State of each unit: chosen by the tutor (manual), or the nearest ones (automatic preview, without busy ones)
function estatDe(u) {
  if (mode() === 'manual') return estat.get(u.indicatiu) || 'fora';
  const n = Number(f[u.cat]?.value) || 0;
  return candidates.filter(x => x.cat === u.cat).indexOf(u) < n ? 'correcta' : 'lliure';
}

function pintaMapa(l) {
  document.querySelectorAll('.nomes-auto').forEach(el => { el.hidden = mode() !== 'auto'; });
  document.querySelectorAll('.nomes-manual').forEach(el => { el.hidden = mode() !== 'manual'; });
  if (mapa) { mapa.remove(); mapa = null; }
  if (!l) { $('mapa').innerHTML = '<p class="suau">Trieu el municipi per veure les unitats.</p>'; $('taula').innerHTML = ''; return; }
  $('mapa').innerHTML = '';
  mapa = nouMapa('mapa');
  pintaIncident(mapa, l);
  const manual = mode() === 'manual';
  const marques = pintaUnitats(mapa, candidates.map(u => ({ ...u, ocupada: estatDe(u) === 'ocupada' })), { onClick: manual ? id => {
    const ara = estat.get(id) || 'fora';
    canvia(id, CICLE[(CICLE.indexOf(ara) + 1) % CICLE.length]);
  } : null, totes: true });
  for (const u of candidates) {
    const e = estatDe(u);
    marques.get(u.indicatiu).posa(e === 'fora' ? 'fora' : e === 'lliure' || e === 'ocupada' ? '' : e, ['correcta', 'acceptable'].includes(e));
  }
  enquadra(mapa, l, candidates, 8);
  $('taula').innerHTML = `<table class="mini"><tr><th>Unitat</th><th>Tipus</th><th>Base</th><th>ETA</th><th>${manual ? 'Estat' : ''}</th></tr>
    ${candidates.map(u => { const e = estatDe(u); return `<tr class="ju-fila-${e}"><td><span class="chr-unitat petita">${LLETRA[u.tipus] || '?'}</span> <b>${esc(u.indicatiu)}</b></td><td>${esc(u.tipus)}</td><td>${esc(u.base)}</td><td>${u.eta}'</td>
      <td>${manual ? `<select data-u="${esc(u.indicatiu)}">${CICLE.map(x => `<option value="${x}" ${x === e ? 'selected' : ''}>${NOM_ESTAT[x]}</option>`).join('')}</select>` : e === 'correcta' ? '✓ correcta' : ''}</td></tr>`; }).join('')}</table>`;
  $('taula').querySelectorAll('select[data-u]').forEach(s => s.onchange = () => canvia(s.dataset.u, s.value));
}

function canvia(id, e) {
  if (e === 'fora') estat.delete(id); else estat.set(id, e);
  modificat();
  pintaMapa(lloc(f.municipi.value));
}

function modificat() { canvis = true; $('estat-desat').textContent = 'Canvis sense desar'; }

function incident() {
  return {
    id: actual.id, titol: f.titol.value, lloc: lloc(f.municipi.value), carta: f.carta.value, objectiu: Number(f.objectiu.value), hems: f.hems.value,
    mode: mode(), nombre: { SVA: Number(f.SVA.value) || 0, SVB: Number(f.SVB.value) || 0 },
    unitats: mode() === 'manual' ? [...estat].map(([indicatiu, e]) => ({ indicatiu, estat: e })) : [],
    explicacio: f.explicacio.value, perfils: f.perfils.value.split(',').map(x => x.trim()).filter(Boolean),
  };
}

f.addEventListener('input', e => { modificat(); if (['SVA', 'SVB'].includes(e.target.name)) pintaMapa(lloc(f.municipi.value)); });
f.addEventListener('change', e => {
  if (e.target.name === 'municipi') carregaUnitats();
  if (e.target.name === 'mode') {
    // Going to manual starts from the automatic answer, so there is little to mark
    if (mode() === 'manual' && !estat.size) for (const u of candidates.slice(0, 12)) estat.set(u.indicatiu, candidates.filter(x => x.cat === u.cat).indexOf(u) < (Number(f[u.cat]?.value) || 0) ? 'correcta' : 'lliure');
    pintaMapa(lloc(f.municipi.value));
  }
});

f.onsubmit = async e => {
  e.preventDefault();
  const inc = incident();
  if (!inc.lloc) { $('error').textContent = 'Trieu un municipi de la llista'; return; }
  if (inc.mode === 'manual' && !inc.unitats.length) { $('error').textContent = 'Trieu almenys una unitat que surti al mapa'; return; }
  const r = await fetch('/api/uct/incidents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ incident: inc }) });
  const d = await r.json();
  if (!r.ok) { $('error').textContent = d.error; return; }
  await carrega();
  obre(incidents.find(i => i.id === d.incident.id));
  $('estat-desat').textContent = 'Desat ✓';
};
$('nou').onclick = () => { if (!canvis || confirm('Hi ha canvis sense desar. Continuar?')) obre({ objectiu: 20, hems: 'no', mode: 'auto', nombre: { SVA: 1, SVB: 1 } }); };
$('duplica').onclick = () => { obre({ ...incident(), id: null, titol: `${f.titol.value} (còpia)` }); modificat(); };
$('esborra').onclick = async () => {
  if (!confirm(`Esborrar «${actual.titol}»?`)) return;
  await fetch('/api/uct/incidents/esborra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: actual.id }) });
  actual = null; canvis = false; f.hidden = true; $('buit').hidden = false;
  carrega();
};
window.addEventListener('beforeunload', e => { if (canvis) e.preventDefault(); });

Promise.all([carregaMunicipis('municipis'), carrega()]);
