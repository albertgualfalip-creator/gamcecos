// Map of the UCT game, drawn like the coordination room's map: the ICGC topographic base, units as green circles
// with a letter, busy ones grey, the incident as a red burst, hospitals as green squares, and the units assigned
// labelled with a dark blue callout (e.g. "L300"). Shared by the players, the projector and the incident editor.
const L = window.L;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Letter on each unit (change it here to match the room's map)
export const LLETRA = { SVAm: 'M', SVAi: 'I', VIR: 'V', SVB: 'B', 'SVB-P': 'P', SLS: 'SL' };
export const NOM_TIPUS = { SVAm: 'SVA medicalitzada', SVAi: 'SVA infermeria', VIR: 'Vehicle d\'intervenció ràpida', SVB: 'Suport vital bàsic', 'SVB-P': 'SVB programada', SLS: 'Suport logístic' };

// Topographic base of the ICGC, as in the room; OpenStreetMap if it cannot be reached
function capaBase(mapa) {
  let errors = 0, carregades = 0;
  const topo = L.tileLayer('https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/topografic/MON3857NW/{z}/{x}/{y}.png',
    { maxZoom: 18, attribution: '© ICGC' });
  topo.on('tileload', () => { carregades++; });
  topo.on('tileerror', () => {
    if (++errors < 4 || carregades) return;
    mapa.removeLayer(topo);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  });
  topo.addTo(mapa);
}

export function nouMapa(contenidor) {
  const mapa = L.map(contenidor, { zoomControl: true, attributionControl: true });
  capaBase(mapa);
  setTimeout(() => mapa.invalidateSize(), 60);
  return mapa;
}

const RAFAGA = '<svg viewBox="0 0 40 40" width="30" height="30"><polygon fill="#e3261b" stroke="#fff" stroke-width="1.5" points="'
  + Array.from({ length: 24 }, (_, i) => { const r = i % 2 ? 11 : 19, a = (i * Math.PI) / 12; return `${(20 + r * Math.sin(a)).toFixed(1)},${(20 - r * Math.cos(a)).toFixed(1)}`; }).join(' ')
  + '"/></svg>';

// With "arrossega" (incident editor) the tutor can drag it to the exact place; it is called with the new point
export function pintaIncident(mapa, lloc, { arrossega } = {}) {
  const marca = L.marker([lloc.lat, lloc.lon], { zIndexOffset: 1000, interactive: !!arrossega, draggable: !!arrossega,
    icon: L.divIcon({ className: `chr-incident${arrossega ? ' mobil' : ''}`, iconSize: [30, 30], iconAnchor: [15, 15], html: RAFAGA }) }).addTo(mapa);
  if (arrossega) {
    marca.bindTooltip('Arrossegueu-me fins al lloc exacte de l\'incident', { direction: 'top', offset: [0, -14] });
    marca.on('dragend', () => { const p = marca.getLatLng(); arrossega({ lat: Number(p.lat.toFixed(6)), lon: Number(p.lng.toFixed(6)) }); });
  }
  return marca;
}

export function pintaHospitals(mapa, hospitals = []) {
  for (const h of hospitals) {
    L.marker([h.lat, h.lon], { icon: L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8], html: '<span class="chr-hospital">H</span>' }) })
      .bindTooltip(esc(h.nom), { direction: 'top', offset: [0, -8] }).addTo(mapa);
  }
}

// Mark of a unit; "estat" adds a class: triada (chosen), correcta, acceptable, error
const icona = (u, estat = '') => L.divIcon({ className: '', iconSize: [24, 24], iconAnchor: [12, 12],
  html: `<span class="chr-unitat ${u.ocupada ? 'ocupada' : ''} ${(LLETRA[u.tipus] || '').length > 1 ? 'dues' : ''} ${estat}">${LLETRA[u.tipus] || '?'}</span>` });
const resum = u => `<b>${esc(u.indicatiu)}</b> ${esc(u.tipus)} · ${u.ocupada ? 'ocupada' : `${u.eta} min`}<br>${esc(u.base)}`;

// All the units at their bases (units sharing a base side by side); returns id -> { marca, u, posa(estat, etiqueta) }
export function pintaUnitats(mapa, unitats, { onClick, totes = false } = {}) {
  const perBase = {}, marques = new Map();
  for (const u of unitats) {
    const clau = `${u.lat},${u.lon}`, n = (perBase[clau] = (perBase[clau] ?? -1) + 1);
    const marca = L.marker([u.lat, u.lon], { icon: icona(u), riseOnHover: true }).addTo(mapa);
    marca._desplaca = n;   // side by side at the same base, as on the room's map
    marca.bindTooltip(resum(u), { direction: 'right', offset: [12, 0] });
    if (onClick && (totes || !u.ocupada)) marca.on('click', () => onClick(u.indicatiu));
    const entrada = {
      marca, u,
      // estat: '' | triada | correcta | acceptable | error; etiqueta: permanent dark blue callout with the call sign
      posa(estat = '', etiqueta = false) {
        marca.setIcon(icona(u, estat));
        marca.unbindTooltip();
        // Units side by side at a base alternate their labels above and below, so they do not overlap
        const avall = marca._desplaca % 2 === 1;
        if (etiqueta) marca.bindTooltip(esc(u.indicatiu), { permanent: true, direction: avall ? 'bottom' : 'top', offset: [0, avall ? 12 : -12], className: `chr-etiqueta ${estat}` });
        else marca.bindTooltip(resum(u), { direction: 'right', offset: [12, 0] });
      },
    };
    marques.set(u.indicatiu, entrada);
  }
  // Units at the same base: spread them a few pixels apart, at every zoom
  const separa = () => {
    for (const { marca, u } of marques.values()) {
      if (!marca._desplaca) continue;
      const p = mapa.latLngToLayerPoint([u.lat, u.lon]).add([marca._desplaca * 22, 0]);
      marca.setLatLng(mapa.layerPointToLatLng(p));
    }
  };
  mapa.on('zoomend viewreset', separa);
  mapa.whenReady(separa);
  return marques;
}

// The incident and the nearest free units in view
export function enquadra(mapa, lloc, unitats, quantes = 6) {
  const punts = [[lloc.lat, lloc.lon], ...unitats.filter(u => !u.ocupada).slice(0, quantes).map(u => [u.lat, u.lon])];
  mapa.fitBounds(punts, { padding: [50, 50], maxZoom: 13 });
}

// Alarm when an incident comes in (like the room's console). Browsers only allow sound after a click or a key on
// the page, so the sound is unlocked with the first one (entering the name, a button...)
let audio = null;
const desbloqueja = () => { try { audio ??= new AudioContext(); if (audio.state === 'suspended') audio.resume(); } catch { /* without sound */ } };
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, desbloqueja);
export function alarma() {
  if (!audio) return;
  const t = audio.currentTime;
  // Three two-tone beeps
  for (let i = 0; i < 3; i++) for (const [f, d] of [[988, 0], [740, 0.16]]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'square';
    o.frequency.value = f;
    const ini = t + i * 0.5 + d;
    g.gain.setValueAtTime(0.0001, ini);
    g.gain.exponentialRampToValueAtTime(0.18, ini + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + 0.15);
    o.connect(g).connect(audio.destination);
    o.start(ini);
    o.stop(ini + 0.16);
  }
}

// Card of the incident: hour, municipality and place, and the dropdown fields the tutor set (type of demand...)
export function fitxaIncident(inc) {
  const camp = (etiqueta, valor, classe = '') => (valor ? `<div class="${classe}"><label>${esc(etiqueta)}</label>${valor}</div>` : '');
  return `<div class="ju-camps">
    ${camp('Hora', inc.hora ? `<b>${esc(inc.hora)}</b>` : '')}
    ${camp('Municipi', `<b>${esc(inc.lloc.municipi)}</b>`)}
    ${camp('Zona', esc(inc.lloc.zona || ''))}
    ${camp('Adreça / lloc', inc.adreca ? `<b>${esc(inc.adreca)}</b>` : '', 'ample')}
    ${(inc.camps || []).map(c => camp(c.nom, `<b>${esc(c.valor)}</b>`)).join('')}</div>`;
}
