// Consultor training: pieces of the case form. The XABCDE answers are chips to tap (green = right for this case);
// the texts of each letter can be edited when needed.
import { $, esc } from './client.mjs';
import { XABCDE, SECCIONS } from './motor.mjs';

let municipis = new Map();
let base = XABCDE;              // base questioning: the tutor's own (server) or the default one
let model = [];                 // [{lletra, nom, ocult, items: [{seccio, text, valor}]}]; valor: indicada (right), acceptable, perillosa or null
// Instructions are graded with successive taps; the other items are just right or not
const CICLE = { maniobres: [null, 'indicada', 'acceptable', 'perillosa'], altres: [null, 'indicada'] };
const MARCA = { indicada: '✓ ', acceptable: '≈ ', perillosa: '⚠ ' };
let editant = new Set();        // letters whose texts are being edited
let visibles = SECCIONS.map(s => s.id);
let contenidorActual = null, enCanvi = () => {};

// Every municipality of Catalonia (data/municipis.json, Generalitat open data), for the incident place and its real
// nearby units. Those with a primary care centre take its SEM zone; the others, the zone of the nearest one.
const normal = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");
const normals = new Map();
export async function carregaMunicipis(llista) {
  const [centres, tots] = await Promise.all([
    fetch('/data/centres.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))),
    fetch('/data/municipis.json').then(r => (r.ok ? r.json() : [])).catch(() => []),
  ]);
  for (const c of centres.filter(x => x.tipus === 'CAP' && x.municipi)) {
    if (!municipis.has(c.municipi)) municipis.set(c.municipi, { municipi: c.municipi, zona: c.subzona || c.regio, lat: c.lat, lon: c.lon });
  }
  const ambCap = [...municipis.values()];
  for (const m of municipis.values()) normals.set(normal(m.municipi), m);
  const km2 = (a, b) => ((a.lat - b.lat) * 111) ** 2 + ((a.lon - b.lon) * 83) ** 2;
  for (const m of tots) {
    if (normals.has(normal(m.municipi))) { normals.get(normal(m.municipi)).comarca = m.comarca; continue; }
    const proper = ambCap.reduce((a, b) => (km2(b, m) < km2(a, m) ? b : a), ambCap[0]);
    const nou = { municipi: m.municipi, zona: proper?.zona || m.comarca, comarca: m.comarca, lat: m.lat, lon: m.lon };
    municipis.set(m.municipi, nou);
    normals.set(normal(m.municipi), nou);
  }
  $(llista).innerHTML = [...municipis.values()].sort((a, b) => a.municipi.localeCompare(b.municipi, 'ca'))
    .map(m => `<option value="${esc(m.municipi)}">${esc(m.comarca || '')}</option>`).join('');
}

// Exact name, or the same one with other capitals or accents ("tarres" → Tarrés)
export const lloc = nom => municipis.get(String(nom || '').trim()) || normals.get(normal(nom)) || null;

// The tutor's base questioning, if there is one saved on the server
export async function carregaInterrogatori() {
  const r = await fetch('/api/aula/interrogatori', { cache: 'no-store' }).then(x => x.json()).catch(() => ({}));
  base = r.blocs?.length ? r.blocs : XABCDE;
  return base;
}

// Optional blocks of the base (e.g. the paediatric triangle) start left out of the case
const deBase = () => base.map(l => ({ lletra: l.lletra, nom: l.nom, ocult: !!l.opcional,
  items: SECCIONS.flatMap(s => (l[s.id] || []).map(text => ({ seccio: s.id, text, valor: null }))) }));

// Loads the lists of a case (or the base questioning for a new one) into the editor, in their order
export function pintaXabcde(contenidor, xabcde, canvi = () => {}) {
  contenidorActual = contenidor;
  enCanvi = canvi;
  editant = new Set();
  model = xabcde?.length
    ? xabcde.map(l => ({ lletra: l.lletra, nom: l.nom, ocult: !!l.ocult, items: l.items.map(it => ({ seccio: it.seccio, text: it.text, valor: it.valor || (it.correcte ? 'indicada' : null) })) }))
    : deBase();
  dibuixa();
}

// Replaces the lists of the case with the base questioning, keeping as right the items with the same text
export function aplicaInterrogatori() {
  const valors = new Map(model.flatMap(l => l.items.filter(it => it.valor).map(it => [`${it.seccio}|${it.text}`, it.valor])));
  model = deBase().map(l => ({ ...l, items: l.items.map(it => ({ ...it, valor: valors.get(`${it.seccio}|${it.text}`) || null })) }));
  editant = new Set();
  enCanvi();
  dibuixa();
}

// Only the sections of the screens the case has are shown (the others are kept as they are)
export function seccionsVisibles(ids) {
  visibles = ids;
  if (contenidorActual) dibuixa();
}

function dibuixa() {
  const seccions = SECCIONS.filter(s => visibles.includes(s.id));
  $(contenidorActual).innerHTML = model.map((l, i) => {
    if (editant.has(i)) {
      return `<div class="lletra-editor editant" data-l="${i}"><div class="lletra-cap"><span class="lletra-gran">${esc(l.lletra)}</span>
        <input class="nom-lletra" value="${esc(l.nom)}"><button type="button" class="boto-petit" data-fet="${i}">✓ Fet</button></div>
        ${SECCIONS.map(s => `<label class="seccio-editor seccio-${s.id}">${esc(s.nom)} <span class="suau">(una per línia)</span>
          <textarea data-seccio="${s.id}" rows="${Math.max(2, l.items.filter(it => it.seccio === s.id).length + 1)}">${esc(l.items.filter(it => it.seccio === s.id).map(it => it.text).join('\n'))}</textarea></label>`).join('')}</div>`;
    }
    const n = l.items.filter(it => it.valor && visibles.includes(it.seccio)).length;
    const inclou = `<button type="button" class="boto-petit inclou ${l.ocult ? '' : 'actiu'}" data-inclou="${i}" title="Si el traieu, els alumnes no el veuen en aquest cas">${l.ocult ? '○ No inclòs' : '● Inclòs'}</button>`;
    if (l.ocult) return `<div class="lletra-editor ocult" data-l="${i}"><div class="lletra-cap"><span class="lletra-gran">${esc(l.lletra)}</span> <b>${esc(l.nom)}</b>${inclou}</div></div>`;
    return `<div class="lletra-editor" data-l="${i}"><div class="lletra-cap"><span class="lletra-gran">${esc(l.lletra)}</span> <b>${esc(l.nom)}</b>
        <span class="suau">${n ? `${n} correct${n === 1 ? 'e' : 'es'}` : ''}</span>${inclou}<button type="button" class="boto-petit" data-edita="${i}">✎ Textos</button></div>
      ${seccions.map(s => {
        const items = l.items.map((it, j) => ({ ...it, j })).filter(it => it.seccio === s.id);
        return items.length ? `<div class="seccio-aula seccio-${s.id}"><span class="suau">${esc(s.nom)}</span><div class="xips-fila">${items.map(it =>
          `<button type="button" class="xip-boto ${it.valor === 'indicada' ? 'correcte' : it.valor || ''}" data-xip="${i}.${it.j}">${MARCA[it.valor] || ''}${esc(it.seccio === 'noavaluable' ? 'No avaluable' : it.text)}</button>`).join('')}</div></div>` : '';
      }).join('')}</div>`;
  }).join('');
  const arrel = $(contenidorActual);
  arrel.querySelectorAll('[data-xip]').forEach(b => b.onclick = () => {
    const [i, j] = b.dataset.xip.split('.').map(Number);
    const it = model[i].items[j], cicle = CICLE[it.seccio === 'maniobres' ? 'maniobres' : 'altres'];
    it.valor = cicle[(cicle.indexOf(it.valor) + 1) % cicle.length];
    enCanvi();
    dibuixa();
  });
  arrel.querySelectorAll('[data-inclou]').forEach(b => b.onclick = () => { const l = model[Number(b.dataset.inclou)]; l.ocult = !l.ocult; enCanvi(); dibuixa(); });
  arrel.querySelectorAll('[data-edita]').forEach(b => b.onclick = () => { editant.add(Number(b.dataset.edita)); dibuixa(); });
  arrel.querySelectorAll('[data-fet]').forEach(b => b.onclick = () => { desaTextos(Number(b.dataset.fet)); editant.delete(Number(b.dataset.fet)); dibuixa(); });
  arrel.querySelectorAll('.editant textarea, .editant .nom-lletra').forEach(el => { el.oninput = enCanvi; });
}

// Texts edited by hand: new lines become items; the right ones are kept by their text
function desaTextos(i) {
  const bloc = $(contenidorActual).querySelector(`.lletra-editor[data-l="${i}"]`);
  if (!bloc) return;
  const valors = new Map(model[i].items.filter(it => it.valor).map(it => [`${it.seccio}|${it.text}`, it.valor]));
  model[i].nom = bloc.querySelector('.nom-lletra').value.trim() || model[i].nom;
  model[i].items = [...bloc.querySelectorAll('textarea')].flatMap(t => t.value.split('\n').map(x => x.trim()).filter(Boolean)
    .map(text => ({ seccio: t.dataset.seccio, text, valor: valors.get(`${t.dataset.seccio}|${text}`) || null })));
}

export function llegeixXabcde() {
  for (const i of editant) desaTextos(i);
  return model.map(l => ({ lletra: l.lletra, nom: l.nom, ...(l.ocult ? { ocult: true } : {}),
    items: l.items.map(it => ({ seccio: it.seccio, text: it.text, correcte: it.valor === 'indicada', ...(it.valor && it.valor !== 'indicada' ? { valor: it.valor } : {}) })) }));
}
