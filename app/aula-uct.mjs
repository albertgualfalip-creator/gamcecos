// Consultor training, UCT activation: the 112 card of an incident and its place, and the units around it on a map
// like the coordination centre's one. The UCT decides in a few seconds whether to activate units and which ones,
// and whether to ask for the HEMS (the helicopter is requested, not activated). No consultoria: only the card.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = id => document.getElementById(id);

// Letter on each unit of the map, as on the room's map (V for the VIR...)
const LLETRA = { SVAm: 'M', SVAi: 'I', VIR: 'V', SVB: 'B', 'SVB-P': 'P' };
const NOM_TIPUS = { SVAm: 'SVA medicalitzada', SVAi: 'SVA infermeria', VIR: 'Vehicle d\'intervenció ràpida', SVB: 'Suport vital bàsic', 'SVB-P': 'SVB programada' };
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

let estat = null;   // console of the current round: map, selection, HEMS request and start time

// Topographic base map of the ICGC, like the room's; OpenStreetMap if it cannot be reached
function capaBase(mapa) {
  let errors = 0, carregades = 0;
  const topo = L.tileLayer('https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/topografic/MON3857NW/{z}/{x}/{y}.png',
    { maxZoom: 18, attribution: '© Institut Cartogràfic i Geològic de Catalunya' });
  topo.on('tileload', () => { carregades++; });
  topo.on('tileerror', () => {
    if (++errors < 4 || carregades) return;
    mapa.removeLayer(topo);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  });
  topo.addTo(mapa);
}

const iconaUnitat = (u, triada) => L.divIcon({
  className: '', iconSize: [26, 26], iconAnchor: [13, 13],
  html: `<span class="marca-u ${u.ocupada ? 'ocupada' : ''} ${triada ? 'triada' : ''}" title="${esc(u.indicatiu)}">${LLETRA[u.tipus] || '?'}</span>`,
});
const iconaIncident = () => L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span class="marca-incident"></span>' });

// The console stays built for the whole round: only the selection changes, so the map does not jump
export function consolaUct(contenidor, v, envia) {
  if (estat?.ronda === v.ronda && $('uct-mapa')) return;
  estat?.rellotge && clearInterval(estat.rellotge);
  estat = { ronda: v.ronda, sel: new Set(), hems: false, inici: Date.now() - (v.segons || 0) * 1000, marques: new Map() };
  const unitats = [...v.unitats].sort((a, b) => a.ocupada - b.ocupada || a.eta - b.eta);
  contenidor.innerHTML = `<div class="uct">
    <section class="uct-esquerra">
      <div class="uct-alerta"><span class="uct-num">INCIDENT · ${esc(v.lloc.municipi.toUpperCase())}</span>
        <span class="uct-temps" id="uct-temps" title="Temps des de l'alerta">00:00</span></div>
      <div class="uct-camps"><div><label>Municipi</label><b>${esc(v.lloc.municipi)}</b></div><div><label>Zona</label>${esc(v.lloc.zona || '')}</div>
        <div><label>Objectiu</label>decidir en ${v.objectiu} s</div></div>
      <div class="uct-carta"><label>Informació 112</label>${esc(v.carta || 'Sense carta.')}</div>
      <div class="uct-triades"><label>Unitats a activar</label><div id="uct-triades"></div></div>
      <button type="button" class="uct-hems" id="uct-hems">🚁 Sol·licitar HEMS</button>
      <div class="uct-accions">
        <button type="button" class="boto gran-boto uct-activa" id="uct-activa" disabled>Toca unitats al mapa o a la llista</button>
        <button type="button" class="boto secundari" id="uct-cap">📞 No activar cap recurs</button>
      </div>
      <p class="suau uct-tecles">Drecera: <b>Enter</b> activa · <b>H</b> petició HEMS</p>
    </section>
    <section class="uct-mapa"><div id="uct-mapa"></div>
      <div class="uct-llegenda">${Object.entries(LLETRA).map(([t, l]) => `<span><span class="marca-u petita">${l}</span>${t}</span>`).join('')}
        <span><span class="marca-u petita ocupada">B</span>ocupada</span></div></section>
    <section class="uct-llista"><label>Unitats per temps d'arribada</label>
      <div id="uct-unitats">${unitats.map(u => `<button type="button" class="uct-unitat ${u.ocupada ? 'ocupada' : ''}" data-u="${esc(u.indicatiu)}" ${u.ocupada ? 'disabled' : ''}>
        <span class="marca-u petita ${u.ocupada ? 'ocupada' : ''}">${LLETRA[u.tipus] || '?'}</span><b>${esc(u.indicatiu)}</b>
        <span class="uct-tipus" title="${esc(NOM_TIPUS[u.tipus] || u.tipus)}">${esc(u.tipus)}</span><span class="uct-base">${esc(u.base)}</span>
        <span class="uct-eta">${u.ocupada ? 'OCUPADA' : `${u.eta}'`}</span></button>`).join('')}</div></section>
  </div>`;
  // Map: the incident and every unit at its base
  const mapa = L.map('uct-mapa', { zoomControl: true });
  capaBase(mapa);
  L.marker([v.lloc.lat, v.lloc.lon], { icon: iconaIncident(), zIndexOffset: 1000 }).addTo(mapa)
    .bindTooltip(esc(v.lloc.municipi), { permanent: true, direction: 'top', offset: [0, -14], className: 'etiqueta-incident' });
  const perBase = {};
  for (const u of unitats) {
    const clau = `${u.lat},${u.lon}`, n = (perBase[clau] = (perBase[clau] ?? -1) + 1);
    const lloc = [u.lat + 0.004 * n * Math.sin(n * 2.4), u.lon + 0.006 * n * Math.cos(n * 2.4)];
    const m = L.marker(lloc, { icon: iconaUnitat(u, false) }).addTo(mapa)
      .bindTooltip(`<b>${esc(u.indicatiu)}</b> ${esc(u.tipus)} · ${u.ocupada ? 'ocupada' : `${u.eta} min`}<br>${esc(u.base)}`, { direction: 'right', offset: [12, 0] });
    if (!u.ocupada) m.on('click', () => commuta(u.indicatiu));
    estat.marques.set(u.indicatiu, { m, u });
  }
  mapa.fitBounds([[v.lloc.lat, v.lloc.lon], ...unitats.filter(u => !u.ocupada).slice(0, 6).map(u => [u.lat, u.lon])], { padding: [40, 40], maxZoom: 13 });
  setTimeout(() => mapa.invalidateSize(), 60);

  contenidor.querySelectorAll('[data-u]').forEach(b => b.onclick = () => commuta(b.dataset.u));
  $('uct-hems').onclick = () => { estat.hems = !estat.hems; resum(); };
  const decideix = recursos => { document.onkeydown = null; envia({ recursos, hems: estat.hems }); };
  $('uct-activa').onclick = () => estat.sel.size && decideix([...estat.sel]);
  $('uct-cap').onclick = () => decideix([]);
  document.onkeydown = e => {
    if (!$('uct-mapa') || e.target.closest?.('input, textarea')) return;
    if (e.key === 'Enter' && estat.sel.size) { e.preventDefault(); $('uct-activa').click(); }
    if (e.key.toLowerCase() === 'h') $('uct-hems').click();
  };
  const pinta = () => { const el = $('uct-temps'); if (!el) return; const s = Math.round((Date.now() - estat.inici) / 1000); el.textContent = mmss(s); el.classList.toggle('tard', s > v.objectiu); };
  estat.rellotge = setInterval(pinta, 250);
  pinta();
  resum();

  function commuta(id) {
    estat.sel.has(id) ? estat.sel.delete(id) : estat.sel.add(id);
    const { m, u } = estat.marques.get(id);
    const triada = estat.sel.has(id);
    m.setIcon(iconaUnitat(u, triada));
    m.unbindTooltip().bindTooltip(triada ? esc(u.indicatiu) : `<b>${esc(u.indicatiu)}</b> ${esc(u.tipus)} · ${u.eta} min<br>${esc(u.base)}`,
      triada ? { permanent: true, direction: 'top', offset: [0, -14], className: 'etiqueta-unitat' } : { direction: 'right', offset: [12, 0] });
    contenidor.querySelector(`[data-u="${id}"]`)?.classList.toggle('triada', triada);
    resum();
  }
}

// What is going to be activated, on the left and on the buttons
function resum() {
  const ids = [...estat.sel];
  $('uct-triades').innerHTML = ids.map(id => { const { u } = estat.marques.get(id); return `<span class="uct-xip"><span class="marca-u petita triada">${LLETRA[u.tipus] || '?'}</span>${esc(id)} · ${u.eta}'</span>`; }).join('')
    + (estat.hems ? '<span class="uct-xip hems">🚁 HEMS</span>' : '') || '<span class="suau">Cap</span>';
  $('uct-hems').classList.toggle('actiu', estat.hems);
  $('uct-hems').textContent = estat.hems ? '🚁 HEMS sol·licitat ✓ (toca per anul·lar)' : '🚁 Sol·licitar HEMS';
  $('uct-activa').disabled = !ids.length;
  $('uct-activa').textContent = ids.length ? `🚑 Activar ${ids.join(' · ')}${estat.hems ? ' + HEMS' : ''}` : 'Toca unitats al mapa o a la llista';
  $('uct-cap').textContent = estat.hems ? '🚁 Només el HEMS, sense unitats' : '📞 No activar cap recurs';
}

// Leaves the console (answer sent, results...): the shortcuts stop working
export function surtUct() {
  if (!estat) return;
  clearInterval(estat.rellotge);
  document.onkeydown = null;
  estat = null;
}
