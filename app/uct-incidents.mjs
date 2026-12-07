// UCT game: the incident library. Each incident is a 112 card in a municipality and its right answer: the nearest
// units of each kind (automatic) or the units the tutor marks on the map.
import { carregaMunicipis, lloc } from './aula-editor.mjs';
import { LLETRA, nouMapa, pintaIncident, pintaUnitats, enquadra } from './mapa-chronos.mjs';
import { GRUPS, MAX_ALTERNATIVES, netejaRespostes, textRespostes, resol } from './respostes-uct.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = $('form');
const CICLE = ['fora', 'lliure', 'correcta', 'acceptable', 'ocupada'];
const NOM_ESTAT = { fora: 'No surt', lliure: 'Lliure', correcta: '✓ Correcta', acceptable: '≈ Acceptable', ocupada: 'Ocupada' };
let respostes = [{ SVA: 1, SVB: 1 }], solucions = [];
let camps = [], peticions = [], incidents = [], actual = null, candidates = [], estat = new Map(), estatsAuto = new Map(), mapa = null, canvis = false;

// ---------- dropdown fields of the card ----------

async function carregaCamps() {
  ({ camps, peticions } = await fetch('/api/uct/camps', { cache: 'no-store' }).then(r => r.json()));
}

// One select per field in the incident form; a value no longer in the list is kept as an extra option
function pintaCampsIncident(valors = {}) {
  $('camps-incident').innerHTML = camps.map(c => {
    const opcions = valors[c.id] && !c.opcions.includes(valors[c.id]) ? [...c.opcions, valors[c.id]] : c.opcions;
    return `<label>${esc(c.nom)} <select data-camp="${esc(c.id)}"><option value="">—</option>${opcions.map(o => `<option ${o === valors[c.id] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  }).join('');
}
// One select per request button: not needed, needed or optional
const ESTAT_PETICIO = { no: 'No cal', si: 'Cal', opcional: 'Opcional (no puntua)' };
function pintaPeticionsIncident(valors = {}) {
  const nom = id => peticions.find(x => x.id === id)?.nom || id;
  $('peticions-incident').innerHTML = peticions.map(p => `<label title="${p.depen ? `Només es pot prémer si s'ha marcat ${esc(nom(p.depen))}` : ''}">${esc(p.icona || '')} ${esc(p.nom)}${p.depen ? ` <span class="suau">(amb ${esc(nom(p.depen))})</span>` : ''} <select data-peticio="${esc(p.id)}">${Object.entries(ESTAT_PETICIO)
    .map(([k, t]) => `<option value="${k}" ${k === (valors[p.id] || 'no') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('');
}
const valorsPeticions = () => Object.fromEntries([...document.querySelectorAll('#peticions-incident [data-peticio]')].map(s => [s.dataset.peticio, s.value]));
const valorsCamps = () => Object.fromEntries([...document.querySelectorAll('#camps-incident [data-camp]')].filter(s => s.value).map(s => [s.dataset.camp, s.value]));

const editor = $('editor-camps');
function pintaEditorCamps() {
  $('llista-camps').innerHTML = camps.map((c, i) => `<div class="camp-editor" data-i="${i}">
    <label>Nom del camp <input data-nom value="${esc(c.nom)}" maxlength="40"></label>
    <label>Opcions <span class="suau">(una per línia)</span><textarea data-opcions rows="${Math.min(10, Math.max(3, c.opcions.length + 1))}">${esc(c.opcions.join('\n'))}</textarea></label>
    <div class="camp-editor-accions"><button type="button" class="boto-petit" data-mou="-1" ${i ? '' : 'disabled'}>↑</button><button type="button" class="boto-petit" data-mou="1" ${i < camps.length - 1 ? '' : 'disabled'}>↓</button>
      <button type="button" class="boto-petit perill" data-treu>✕ Treure</button></div></div>`).join('') || '<p class="suau">Cap camp.</p>';
  $('llista-camps').querySelectorAll('.camp-editor').forEach(div => {
    const i = Number(div.dataset.i);
    div.querySelector('[data-treu]').onclick = () => { llegeixEditor(); camps.splice(i, 1); pintaEditorCamps(); };
    div.querySelectorAll('[data-mou]').forEach(b => b.onclick = () => { llegeixEditor(); const j = i + Number(b.dataset.mou); [camps[i], camps[j]] = [camps[j], camps[i]]; pintaEditorCamps(); });
  });
}
function pintaEditorPeticions() {
  $('llista-peticions').innerHTML = peticions.map((p, i) => `<div class="peticio-editor" data-i="${i}">
    <label>Icona <input data-icona value="${esc(p.icona)}" maxlength="4" class="petit"></label>
    <label>Nom del botó <input data-nom value="${esc(p.nom)}" maxlength="30"></label>
    <label>Tecla <input data-tecla value="${esc(p.tecla)}" maxlength="1" class="petit"></label>
    <label>Només si s'ha premut <select data-depen><option value="">— (sempre)</option>${peticions.filter((x, j) => j !== i && x.id && !x.depen).map(x => `<option value="${esc(x.id)}" ${x.id === p.depen ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></label>
    <button type="button" class="boto-petit perill" data-treu>✕</button></div>`).join('') || '<p class="suau">Cap botó.</p>';
  $('llista-peticions').querySelectorAll('[data-treu]').forEach(b => b.onclick = () => { llegeixEditor(); peticions.splice(Number(b.closest('[data-i]').dataset.i), 1); pintaEditorPeticions(); });
}
function llegeixEditor() {
  peticions = [...$('llista-peticions').querySelectorAll('.peticio-editor')].map((div, i) => ({ id: peticions[i].id, icona: div.querySelector('[data-icona]').value,
    nom: div.querySelector('[data-nom]').value, tecla: div.querySelector('[data-tecla]').value, depen: div.querySelector('[data-depen]').value }));
  camps = [...$('llista-camps').querySelectorAll('.camp-editor')].map((div, i) => ({ id: camps[i].id, nom: div.querySelector('[data-nom]').value,
    opcions: div.querySelector('[data-opcions]').value.split('\n').map(x => x.trim()).filter(Boolean) }));
}
$('obre-camps').onclick = () => { editor.hidden = false; f.hidden = true; $('buit').hidden = true; $('estat-camps').textContent = ''; pintaEditorCamps(); pintaEditorPeticions(); };
$('afegeix-peticio').onclick = () => { llegeixEditor(); peticions.push({ id: '', nom: 'Petició nova', icona: '', tecla: '' }); pintaEditorPeticions(); };
$('afegeix-camp').onclick = () => { llegeixEditor(); camps.push({ id: '', nom: 'Camp nou', opcions: [] }); pintaEditorCamps(); };
$('tanca-camps').onclick = async () => { await carregaCamps(); editor.hidden = true; if (actual) obre(actual); else $('buit').hidden = false; };
editor.onsubmit = async e => {
  e.preventDefault();
  llegeixEditor();
  const r = await fetch('/api/uct/camps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ camps }) });
  camps = (await r.json()).camps;
  const r2 = await fetch('/api/uct/peticions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ peticions }) });
  peticions = (await r2.json()).peticions;
  pintaEditorCamps();
  pintaEditorPeticions();
  $('estat-camps').textContent = 'Desat ✓ (ja surten a tots els incidents)';
};

async function carrega() {
  const r = await fetch('/api/uct/incidents', { cache: 'no-store' });
  if (r.status === 401) { location.href = '/'; return; }
  incidents = (await r.json()).incidents;
  llista();
}

function llista() {
  $('llista').innerHTML = incidents.map(i => `<li class="${i.id === actual?.id ? 'actiu' : ''}" data-id="${esc(i.id)}"><b>${esc(i.titol)}</b>
    <span class="suau">${i.hora ? `${esc(i.hora)} · ` : ''}${esc(i.lloc?.municipi || '')} · ${i.mode === 'manual' ? 'unitats triades' : esc(textRespostes(netejaRespostes(i.respostes, i.nombre)))}${peticions.filter(p => (i.peticions?.[p.id] || (p.id === 'hems' && i.hems)) === 'si').map(p => ` + ${esc(p.nom)}`).join('')}</span></li>`).join('')
    || '<li class="suau">Encara no n\'hi ha cap.</li>';
  $('llista').querySelectorAll('[data-id]').forEach(li => li.onclick = () => {
    if (canvis && !confirm('Hi ha canvis sense desar. Voleu sortir igualment?')) return;
    obre(incidents.find(i => i.id === li.dataset.id));
  });
}

function obre(i) {
  actual = i;
  $('buit').hidden = true;
  editor.hidden = true;
  f.hidden = false;
  $('titol-form').textContent = i.id ? i.titol : 'Incident nou';
  $('esborra').hidden = $('duplica').hidden = !i.id;
  f.titol.value = i.titol || '';
  f.municipi.value = i.lloc?.municipi || '';
  f.objectiu.value = String(i.objectiu || 20);
  if (!f.objectiu.value) f.objectiu.value = '20';
  pintaPeticionsIncident({ ...(i.hems ? { hems: i.hems } : {}), ...(i.peticions || {}) });
  f.carta.value = i.carta || '';
  f.hora.value = i.hora || '';
  f.adreca.value = i.adreca || '';
  pintaCampsIncident(i.camps || {});
  f.querySelector(`[name=mode][value=${i.mode === 'manual' ? 'manual' : 'auto'}]`).checked = true;
  respostes = netejaRespostes(i.respostes, i.nombre).map(r => ({ ...r }));
  if (!respostes.length) respostes = [{}];
  pintaRespostes();
  f.explicacio.value = i.explicacio || '';
  f.perfils.value = (i.perfils || []).join(', ');
  estat = new Map((i.unitats || []).map(u => [u.indicatiu, u.estat]));
  estatsAuto = new Map(Object.entries(i.estats || {}));
  f.atzar.checked = i.atzar !== false;
  canvis = false;
  $('estat-desat').textContent = i.id ? '' : 'Sense desar';
  $('error').textContent = '';
  llista();
  // A saved point away from the municipality's centre: the tutor had dragged the star there
  const centre = lloc(i.lloc?.municipi);
  punt = i.lloc && centre && (Math.abs(centre.lat - i.lloc.lat) > 1e-5 || Math.abs(centre.lon - i.lloc.lon) > 1e-5) ? { lat: i.lloc.lat, lon: i.lloc.lon } : null;
  $('centra-incident').hidden = !punt;
  reenquadra = true;
  carregaUnitats();
}

const mode = () => f.querySelector('[name=mode]:checked').value;

// ---------- right answers (automatic): one or more alternatives ----------
function pintaRespostes() {
  $('respostes').innerHTML = respostes.map((r, i) => `<div class="ju-resposta-alt" data-r="${i}">
    <b>${i ? 'o bé' : 'Resposta'}</b>
    ${Object.entries(GRUPS).map(([g, d]) => `<label title="${esc(d.nom)}">${esc(g)} <input type="number" min="0" max="${d.max}" value="${r[g] || 0}" data-g="${g}" class="petit"></label>`).join('')}
    ${respostes.length > 1 ? '<button type="button" class="boto-petit perill" data-treu-r title="Treure aquesta alternativa">✕</button>' : ''}</div>`).join('');
  $('respostes').querySelectorAll('[data-treu-r]').forEach(b => b.onclick = () => {
    respostes.splice(Number(b.closest('[data-r]').dataset.r), 1); modificat(); pintaRespostes(); pintaMapa(llocActual());
  });
  $('afegeix-resposta').hidden = respostes.length >= MAX_ALTERNATIVES;
}
$('respostes').addEventListener('input', e => {
  const g = e.target.dataset.g;
  if (!g) return;
  respostes[Number(e.target.closest('[data-r]').dataset.r)][g] = Number(e.target.value) || 0;
  pintaMapa(llocActual());
});
$('afegeix-resposta').onclick = () => { respostes.push({ SVB: 1 }); modificat(); pintaRespostes(); pintaMapa(llocActual()); };
// Preview: the right units of each alternative, with the units the tutor set busy
const calculaSolucions = () => {
  const lliures = candidates.map(u => ({ ...u, ocupada: estatsAuto.get(u.indicatiu) === 'ocupada' }));
  solucions = respostes.map(r => resol(r, lliures));
};
const alternativesDe = id => solucions.map((s, i) => (s.correctes.includes(id) ? i + 1 : 0)).filter(Boolean);

// Place of the incident: the municipality, at the point where the tutor dragged the star (if they did)
let punt = null, vista = null, reenquadra = true;
function llocActual() {
  const l = lloc(f.municipi.value);
  return l && punt ? { ...l, ...punt } : l;
}
function mouIncident(p) {
  punt = p;
  modificat();
  $('centra-incident').hidden = false;
  carregaUnitats();
}

// Nearby units of the municipality, then the map and the list
async function carregaUnitats() {
  const l = llocActual();
  if (!l) { candidates = []; pintaMapa(null); return; }
  const r = await fetch('/api/uct/unitats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lloc: l, hora: f.hora.value }) });
  const d = await r.json();
  candidates = d.unitats;
  $('origen-temps').textContent = d.perCarretera ? '🛣 Temps per carretera (OSRM).' : 'Temps estimats en línia recta (el servidor no té el motor de rutes).';
  pintaMapa(l);
}

// State of each unit: chosen by the tutor (manual), or the nearest ones (automatic preview, without busy ones)
function estatDe(u) {
  if (mode() === 'manual') return estat.get(u.indicatiu) || 'fora';
  // Automatic: those the tutor set busy, then the nearest free ones of each kind are right
  if (estatsAuto.get(u.indicatiu) === 'ocupada') return 'ocupada';
  return alternativesDe(u.indicatiu).length ? 'correcta' : 'lliure';
}
// In automatic mode: random (not set), free or busy; a tap on the map switches busy / not set
const AUTO = { '': 'Atzar', lliure: 'Sempre lliure', ocupada: 'Ocupada' };
function canviaAuto(id, e) {
  if (e) estatsAuto.set(id, e); else estatsAuto.delete(id);
  modificat();
  pintaMapa(llocActual());
}

function pintaMapa(l) {
  document.querySelectorAll('.nomes-auto').forEach(el => { el.hidden = mode() !== 'auto'; });
  document.querySelectorAll('.nomes-manual').forEach(el => { el.hidden = mode() !== 'manual'; });
  calculaSolucions();
  // Redrawing the same incident keeps the view (zoom and position) the tutor had
  if (mapa) { vista = { centre: mapa.getCenter(), zoom: mapa.getZoom() }; mapa.remove(); mapa = null; }
  if (!l) { $('mapa').innerHTML = '<p class="suau">Trieu el municipi per veure les unitats.</p>'; $('taula').innerHTML = ''; return; }
  $('mapa').innerHTML = '';
  mapa = nouMapa('mapa');
  pintaIncident(mapa, l, { arrossega: mouIncident });
  const manual = mode() === 'manual';
  const marques = pintaUnitats(mapa, candidates.map(u => ({ ...u, ocupada: estatDe(u) === 'ocupada' })), { onClick: manual ? id => {
    const ara = estat.get(id) || 'fora';
    canvia(id, CICLE[(CICLE.indexOf(ara) + 1) % CICLE.length]);
  } : id => canviaAuto(id, estatsAuto.get(id) === 'ocupada' ? '' : 'ocupada'), totes: true });
  for (const u of candidates) {
    const e = estatDe(u);
    marques.get(u.indicatiu).posa(e === 'fora' ? 'fora' : e === 'lliure' || e === 'ocupada' ? '' : e, ['correcta', 'acceptable'].includes(e));
  }
  if (reenquadra || !vista) enquadra(mapa, l, candidates, 8); else mapa.setView(vista.centre, vista.zoom, { animate: false });
  reenquadra = false;
  $('taula').innerHTML = `<table class="mini"><tr><th>Unitat</th><th>Tipus</th><th>Base</th><th>ETA</th><th>Estat</th></tr>
    ${candidates.map(u => { const e = estatDe(u); return `<tr class="ju-fila-${e}"><td><span class="chr-unitat petita">${LLETRA[u.tipus] || '?'}</span> <b>${esc(u.indicatiu)}</b></td><td>${esc(u.tipus)}</td><td>${esc(u.base)}</td><td>${u.eta}'</td>
      <td>${manual ? `<select data-u="${esc(u.indicatiu)}">${CICLE.map(x => `<option value="${x}" ${x === e ? 'selected' : ''}>${NOM_ESTAT[x]}</option>`).join('')}</select>`
        : `<select data-auto="${esc(u.indicatiu)}">${Object.entries(AUTO).filter(([k]) => k || f.atzar.checked).map(([k, t]) => `<option value="${k}" ${k === (estatsAuto.get(u.indicatiu) || '') ? 'selected' : ''}>${t}</option>`).join('')}</select>${e === 'correcta' ? ` ✓${solucions.length > 1 ? ` <span class="suau">resp. ${alternativesDe(u.indicatiu).join(', ')}</span>` : ''}` : ''}`}</td></tr>`; }).join('')}</table>`;
  $('taula').querySelectorAll('select[data-u]').forEach(s => s.onchange = () => canvia(s.dataset.u, s.value));
  $('taula').querySelectorAll('select[data-auto]').forEach(s => s.onchange = () => canviaAuto(s.dataset.auto, s.value));
}

function canvia(id, e) {
  if (e === 'fora') estat.delete(id); else estat.set(id, e);
  modificat();
  pintaMapa(llocActual());
}

function modificat() { canvis = true; $('estat-desat').textContent = 'Canvis sense desar'; }

function incident() {
  return {
    id: actual.id, titol: f.titol.value, lloc: llocActual(), carta: f.carta.value, hora: f.hora.value, adreca: f.adreca.value, camps: valorsCamps(), objectiu: Number(f.objectiu.value), peticions: valorsPeticions(),
    mode: mode(), respostes: respostes.map(r => ({ ...r })),
    unitats: mode() === 'manual' ? [...estat].map(([indicatiu, e]) => ({ indicatiu, estat: e })) : [],
    estats: mode() === 'auto' ? Object.fromEntries(estatsAuto) : {}, atzar: f.atzar.checked,
    explicacio: f.explicacio.value, perfils: f.perfils.value.split(',').map(x => x.trim()).filter(Boolean),
  };
}

f.addEventListener('input', () => modificat());
f.addEventListener('change', e => {
  if (e.target.name === 'municipi') { punt = null; reenquadra = true; $('centra-incident').hidden = true; }
  if (['municipi', 'hora'].includes(e.target.name)) carregaUnitats();
  if (e.target.name === 'atzar') pintaMapa(llocActual());
  if (e.target.name === 'mode') {
    // Going to manual starts from the automatic answer, so there is little to mark
    if (mode() === 'manual' && !estat.size) for (const u of candidates.slice(0, 12)) estat.set(u.indicatiu, solucions[0]?.correctes.includes(u.indicatiu) ? 'correcta' : 'lliure');
    pintaMapa(llocActual());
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
$('centra-incident').onclick = () => { punt = null; modificat(); $('centra-incident').hidden = true; carregaUnitats(); };
$('nou').onclick = () => { if (!canvis || confirm('Hi ha canvis sense desar. Continuar?')) obre({ objectiu: 20, mode: 'auto', respostes: [{ SVA: 1, SVB: 1 }] }); };
$('duplica').onclick = () => { obre({ ...incident(), id: null, titol: `${f.titol.value} (còpia)` }); modificat(); };
$('esborra').onclick = async () => {
  if (!confirm(`Esborrar «${actual.titol}»?`)) return;
  await fetch('/api/uct/incidents/esborra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: actual.id }) });
  actual = null; canvis = false; f.hidden = true; $('buit').hidden = false;
  carrega();
};
window.addEventListener('beforeunload', e => { if (canvis) e.preventDefault(); });

Promise.all([carregaMunicipis('municipis'), carregaCamps().then(carrega)]);
