// Consultor training, projector screen: what the class sees, made to look like the coordination centre software.
// Incident tray, incident record, 112 information, resources table, map and status bar; at the end, the results.
// Card-only cases can have a background of the coordination room (radios, phones, voices) from a button.
import { $, esc } from './client.mjs';
import { barres, panellsResultats, classificacio, panellsEscenari, estatEquips, diapositives } from './aula-resultats.mjs';
import { COLOR, nouMapa } from './territori.mjs';
import { engega, atura, sona } from './ambient.mjs';

const codi = (new URLSearchParams(location.search).get('codi') || '').toUpperCase();
const NOM_CAT = { SVA: 'SVA', SVB: 'SVB', HEMS: 'HELI' };
const ESTAT = { preparada: ['PENDENT', 'pendent'], oberta: ['EN VALORACIÓ', 'valoracio'], resultats: ['TANCAT', 'tancat'] };
let mapa, capa, clauFeedback = '', diapoActual = '', amagaFeedback = null, rondaMapa = null, clauMapa = '', qrFet = false, ronda = null, horaAlerta = '', vista = null, ambientVolgut = false;
const hora = (d = new Date()) => d.toLocaleTimeString('ca', { hour12: false });
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
// With a limit, the time left (in red at the end); without, the time running
const temps = v => (v.segons == null ? '—' : v.queden == null ? mmss(v.segons)
  : `<span class="${v.queden <= 20 ? 'cecos-poc' : ''}">${v.queden ? mmss(v.queden) : 'TEMPS!'}</span>`);

setInterval(() => { $('rellotge').textContent = hora(); }, 1000);

async function bucle() {
  try {
    const r = await fetch(`/api/aula/tutor?codi=${codi}`, { cache: 'no-store' });
    if (r.ok) render(await r.json());
    else if (r.status === 404) $('fitxa').innerHTML = '<p>No existeix cap sessió amb aquest codi.</p>';
  } catch { /* try again */ }
  setTimeout(bucle, 1000);
}

// Background of the room only in card-only cases, while the class is answering
function ambient() {
  const toca = ambientVolgut && vista?.config.tipus === 'carta' && vista.estat !== 'resultats';
  if (toca && !sona()) engega();
  if (!toca && sona()) atura();
  $('ambient').textContent = ambientVolgut ? '🔊 So de sala' : '🔇 So de sala';
  $('ambient').classList.toggle('actiu', ambientVolgut);
}
$('ambient').onclick = () => { ambientVolgut = !ambientVolgut; ambient(); };

function render(v) {
  vista = v;
  feedback(v);
  const resultats = v.estat === 'resultats', { config: c } = v;
  if (v.ronda !== ronda) { ronda = v.ronda; horaAlerta = hora(); }
  $('codi').textContent = codi;
  if (!qrFet) {
    qrFet = true;
    $('url').textContent = `${location.host}/${codi}`;
    $('codi-gran').textContent = codi;
    if (window.QRCode) new QRCode($('qr'), { text: `${location.origin}/aula?codi=${codi}`, width: 160, height: 160 });
  }
  const [estat, classe] = ESTAT[v.estat];
  $('estat-incident').innerHTML = `<span class="cecos-estat-inc ${classe}">${estat}</span>`;
  if (c.tipus === 'escenari') return renderEscenari(v);
  // Tray: the current incident and the ones already played in the session
  $('safata').innerHTML = `<tr><th>Núm.</th><th>Hora</th><th>Municipi</th><th>Pr.</th></tr>
    <tr class="actual ${v.estat === 'oberta' ? 'parpelleig-suau' : ''}"><td>${v.numero}</td><td>${horaAlerta.slice(0, 5)}</td><td>${esc(c.lloc.municipi)}</td>
      <td>${resultats && c.nivell ? `<span class="nivell n${c.nivell}">N${c.nivell}</span>` : '—'}</td></tr>
    ${v.historia.map(h => `<tr class="passat"><td>${h.numero}</td><td></td><td>${esc(h.municipi)}</td><td>${h.nivell ? `<span class="nivell n${h.nivell}">N${h.nivell}</span>` : ''}</td></tr>`).join('')}`;
  const camp = (etiqueta, valor, ample = '') => `<div class="cecos-camp ${ample}"><label>${etiqueta}</label><div>${valor}</div></div>`;
  $('fitxa').innerHTML = [
    camp('Núm. incident', `<b class="cecos-num">${v.numero}</b>`), camp('Hora alerta', horaAlerta),
    camp('Entrada', c.tipus === 'uct' ? 'Alerta UCT · activació' : c.tipus === 'carta' ? 'Dades 112 (sense veu)' : 'Trucada sanitària (VPS)'),
    camp(v.queden != null ? 'Queden' : 'Temps', temps(v)),
    camp('Municipi', esc(c.lloc.municipi)), camp('Zona', esc(c.lloc.zona || '')), camp('Entorn', esc({ urba: 'Urbà', suburba: 'Suburbà', rural: 'Rural' }[c.lloc.entorn] || '')),
    camp('Prioritat', resultats && c.nivell && c.fases.nivell ? (c.nivells?.length ? c.nivells : [c.nivell]).map(n => `<span class="nivell n${n}">N${n}</span>`).join(' ') : '—'),
    camp('Tipus', esc(c.titol), 'ample'),
  ].join('');
  // 112 information as the card arrives, and the call while it is on
  // UCT activation: the card appears only when the decision opens, as on the phones
  const ocultaCarta = c.tipus === 'uct' && v.estat === 'preparada';
  $('titol-112').innerHTML = ['carta', 'uct'].includes(c.tipus) ? 'Informació 112 · SITREM' : `Informació 112 · <span class="en-linia">${resultats ? 'FINALITZADA' : 'TRUCADA EN CURS'}</span>`;
  $('info112').innerHTML = `${ocultaCarta ? '<p class="suau">🚑 L\'alerta entrarà quan el tutor obri la decisió.</p>' : c.carta ? `<div class="cecos-linia"><span class="suau">${horaAlerta} · T · SITREM</span><br>${esc(c.carta)}</div>` : '<p class="suau">Sense carta.</p>'}
    ${!['carta', 'uct'].includes(c.tipus) && !resultats ? '<div class="ona">' + Array.from({ length: 32 }, (_, i) => `<span style="animation-delay:${(i % 8) * 0.1}s"></span>`).join('') + '</div>' : ''}
    ${resultats ? `<div class="cecos-linia proposta"><span class="suau">PROPOSTA</span><br>${c.nivell && c.fases.nivell ? `Nivell ${(c.nivells?.length ? c.nivells : [c.nivell]).map(n => `N${n}`).join(' o ')} · ` : ''}${esc(v.correcte.text)}</div>` : ''}`;
  // Resources table: kind, base, state and arrival time; the right ones stand out on the results.
  // Assigning by kind (as the consultor), the class decides from the patient: no units in sight until the results
  const ambUnitats = c.assignacio !== 'opcions' || resultats;
  if (!ambUnitats) $('recursos').innerHTML = `<tr><td class="sense-unitats">Decisió de recursos com el consultor:<br>segons l'estat del pacient.<br><span class="suau">Les unitats les assigna la UCT.</span></td></tr>`;
  else $('recursos').innerHTML = `<tr><th>Indicatiu</th><th>Tipus</th><th>Base</th><th>Estat</th><th>ETA</th></tr>
    ${v.unitats.map(u => {
      const bona = resultats && c.assignacio !== 'opcions' && v.correctes.includes(u.indicatiu);
      return `<tr class="${u.ocupada ? 'ocupada' : ''} ${bona ? 'bona' : ''}"><td><span class="punt" style="background:${COLOR[u.tipus] || '#888'}"></span><b>${esc(u.indicatiu)}</b></td>
        <td><span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> ${esc(u.tipus)}</td><td>${esc(u.base)}</td>
        <td>${bona ? '<span class="cecos-estat-u proposta">PROPOSTA ✓</span>' : u.ocupada ? '<span class="cecos-estat-u ocupat">OCUPAT</span>' : '<span class="cecos-estat-u lliure">DISPONIBLE</span>'}</td>
        <td>${u.ocupada ? '—' : `${u.eta}'`}</td></tr>`;
    }).join('')}`;
  const p = v.progres, base = Math.max(1, p.connectats), f = c.fases;
  const etapes = [f.activacio && ['🚑 Recurs activat', p.activats], ['escolta', 'preguntes', 'instruccio'].some(x => f[x]) && ['Valoració', p.xabcde],
    f.nivell && ['Nivell de triatge', p.nivell], ['Han acabat', p.acabats]].filter(Boolean);
  $('lateral').innerHTML = resultats ? classificacio(v, false)
    : `<div class="cecos-titol">Participació · ${p.connectats} connectats</div>${barres(etapes.map(([text, n]) => ({ text: `${text} · ${Math.round((100 * n) / base)} %`, n })))}`;
  $('peu').innerHTML = `<span>● CONNECTAT</span><span>Sessió ${codi}</span><span>Incident ${v.numero}</span><span>${p.connectats} operadors connectats</span>
    <span>${p.acabats} respostes</span><span>${v.segons != null ? `Temps ${mmss(v.segons)}` : 'Esperant'}</span>`;
  // On the results the map gives way to the class answers
  $('panell-mapa').hidden = resultats;
  $('resultats').hidden = !resultats;
  $('resultats').innerHTML = resultats ? panellsResultats(v, true) : '';
  if (!resultats) pintaMapa(v);
  ambient();
}

// Team scenario: all the incidents at once, the shared units and how the teams are doing
function renderEscenari(v) {
  const resultats = v.estat === 'resultats', { config: c } = v;
  const sol = id => v.solucio.find(s => s.id === id);
  $('safata').innerHTML = `<tr><th>Núm.</th><th>Hora</th><th>Municipi</th><th>Pr.</th></tr>
    ${v.incidents.map(x => `<tr class="actual ${v.estat === 'oberta' ? 'parpelleig-suau' : ''}"><td>${x.numero}</td><td>${horaAlerta.slice(0, 5)}</td><td>${esc(x.municipi)}</td>
      <td>${resultats ? (sol(x.id).duplicatDe ? 'DUP' : sol(x.id).ordre) : '—'}</td></tr>`).join('')}`;
  const camp = (etiqueta, valor, ample = '') => `<div class="cecos-camp ${ample}"><label>${etiqueta}</label><div>${valor}</div></div>`;
  $('fitxa').innerHTML = [camp('Escenari', esc(c.titol), 'ample'), camp('Incidents', v.incidents.length), camp('Unitats', v.unitats.filter(u => !u.ocupada).length + ' lliures'),
    camp('Equips', c.equips.length), camp(v.queden != null ? 'Queden' : 'Temps', temps(v))].join('');
  $('titol-112').innerHTML = `Informació 112 · ${v.incidents.length} alertes`;
  $('info112').innerHTML = v.incidents.map(x => `<div class="cecos-linia"><span class="suau">${horaAlerta} · ${x.numero} · ${esc(x.municipi)}</span><br>${esc(x.carta)}</div>`).join('');
  $('recursos').innerHTML = `<tr><th>Indicatiu</th><th>Tipus</th><th>Base</th><th>Estat</th><th>ETA</th></tr>
    ${v.unitats.map(u => {
      const on = resultats && v.solucio.find(s => s.correctes.includes(u.indicatiu));
      const etes = Object.values(u.etes);
      return `<tr class="${u.ocupada ? 'ocupada' : ''} ${on ? 'bona' : ''}"><td><span class="punt" style="background:${COLOR[u.tipus] || '#888'}"></span><b>${esc(u.indicatiu)}</b></td>
        <td><span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> ${esc(u.tipus)}</td><td>${esc(u.base)}</td>
        <td>${on ? `<span class="cecos-estat-u proposta">→ ${on.numero}</span>` : u.ocupada ? '<span class="cecos-estat-u ocupat">OCUPAT</span>' : '<span class="cecos-estat-u lliure">DISPONIBLE</span>'}</td>
        <td>${u.ocupada ? '—' : Math.min(...etes) === Math.max(...etes) ? `${etes[0]}'` : `${Math.min(...etes)}–${Math.max(...etes)}'`}</td></tr>`;
    }).join('')}`;
  $('lateral').innerHTML = `<div class="cecos-titol">Equips · ${v.progres.connectats} alumnes</div>${estatEquips(v)}`;
  $('peu').innerHTML = `<span>● CONNECTAT</span><span>Sessió ${codi}</span><span>${v.incidents.length} incidents</span><span>${v.progres.connectats} operadors</span>
    <span>${v.progres.acabats}/${v.equips.filter(e => e.membres.length).length} equips amb acord</span><span>${v.segons != null ? `Temps ${mmss(v.segons)}` : 'Esperant'}</span>`;
  $('panell-mapa').hidden = resultats;
  $('resultats').hidden = !resultats;
  $('resultats').innerHTML = resultats ? panellsEscenari(v) : '';
  if (!resultats) pintaMapaEscenari(v);
  ambient();
}

function pintaMapaEscenari(v) {
  const clau = JSON.stringify(['esc', v.ronda]);
  if (clau === clauMapa) return;
  clauMapa = clau;
  if (!mapa) { mapa = nouMapa('mapa'); capa = L.layerGroup().addTo(mapa); }
  setTimeout(() => mapa.invalidateSize(), 50);
  capa.clearLayers();
  // Incidents of the scenario (spread a little when they share a place) and the shared units
  const vistos = {};
  for (const x of v.incidents) {
    const n = (vistos[`${x.lat},${x.lon}`] = (vistos[`${x.lat},${x.lon}`] ?? -1) + 1);
    L.circleMarker([x.lat + 0.006 * n * Math.sin(n * 2.1), x.lon + 0.008 * n * Math.cos(n * 2.1)], { radius: 12, color: '#ff5252', weight: 3, fillOpacity: 0.45 })
      .addTo(capa).bindTooltip(`${x.numero} · ${esc(x.municipi)}`, { permanent: true, direction: 'top' });
  }
  for (const u of v.unitats) {
    L.circleMarker([u.lat, u.lon], { radius: 7, color: u.ocupada ? '#555' : '#fff', weight: 2, fillColor: u.ocupada ? '#777' : COLOR[u.tipus] || '#888', fillOpacity: 0.95 })
      .addTo(capa).bindTooltip(`${esc(u.indicatiu)} ${esc(u.tipus)}`, { direction: 'right' });
  }
  if (rondaMapa !== v.ronda) {
    rondaMapa = v.ronda;
    mapa.fitBounds([...v.incidents.map(x => [x.lat, x.lon]), ...v.unitats.filter(u => u.tipus !== 'HELI').map(u => [u.lat, u.lon])], { padding: [30, 30], maxZoom: 12 });
  }
}

// Incident and the units the students can choose
function pintaMapa(v) {
  const clau = JSON.stringify([v.ronda, v.unitats.length, v.config.assignacio === 'opcions' && v.estat !== 'resultats']);
  if (clau === clauMapa) return;
  clauMapa = clau;
  if (!mapa) { mapa = nouMapa('mapa'); capa = L.layerGroup().addTo(mapa); }
  setTimeout(() => mapa.invalidateSize(), 50);
  capa.clearLayers();
  const { lloc } = v.config;
  L.circleMarker([lloc.lat, lloc.lon], { radius: 14, color: '#ff5252', weight: 4, fillOpacity: 0.5 }).addTo(capa)
    .bindTooltip(`${v.numero} · ${esc(lloc.municipi)}`, { permanent: true, direction: 'top' });
  // Units sharing a base are spread around it so that every one can be seen (none when assigning by kind)
  const perBase = {};
  for (const u of v.config.assignacio === 'opcions' && v.estat !== 'resultats' ? [] : v.unitats) {
    const clauBase = `${u.lat},${u.lon}`, n = (perBase[clauBase] = (perBase[clauBase] ?? -1) + 1);
    const angle = n * 2.4, r = n ? 0.012 : 0;
    L.circleMarker([u.lat + r * Math.sin(angle), u.lon + r * 1.3 * Math.cos(angle)], { radius: 7, color: u.ocupada ? '#555' : '#fff', weight: 2,
      fillColor: u.ocupada ? '#777' : COLOR[u.tipus] || '#888', fillOpacity: 0.95 })
      .addTo(capa).bindTooltip(`${esc(u.indicatiu)} ${esc(u.tipus)} · ${u.ocupada ? 'ocupada' : `${u.eta} min`}`, { direction: 'right' });
  }
  if (rondaMapa !== v.ronda) {
    rondaMapa = v.ronda;
    mapa.fitBounds([[lloc.lat, lloc.lon], ...v.unitats.filter(u => u.tipus !== 'HELI').map(u => [u.lat, u.lon])], { padding: [30, 30], maxZoom: 13 });
  }
}

// Results for the class: full screen, one slide at a time. The tutor moves them from the class page;
// here the arrows (or the buttons) do the same, and Esc goes back to the coordination centre screen.
function feedback(v) {
  const resultats = v.estat === 'resultats';
  if (amagaFeedback !== null && amagaFeedback !== v.ronda) amagaFeedback = null;
  const mostra = resultats && amagaFeedback === null;
  $('feedback').hidden = !mostra;
  document.body.classList.toggle('amb-feedback', mostra);
  if (!mostra) { clauFeedback = ''; diapoActual = ''; return; }
  const llista = diapositives(v), pagina = Math.min(v.pagina ?? 0, llista.length - 1), tot = pagina < 0;
  const clau = JSON.stringify([v.ronda, pagina, v.distribucio, v.classificacio, v.correctes, v.solucio]);
  if (clau === clauFeedback) return;
  const canvi = diapoActual !== `${v.ronda}|${pagina}`;
  clauFeedback = clau;
  diapoActual = `${v.ronda}|${pagina}`;
  $('feedback-num').textContent = v.numero;
  $('feedback-cas').textContent = v.config.titol;
  $('feedback-alumnes').textContent = v.config.tipus === 'escenari' ? `${v.classificacio.length} equips` : `${v.progres.connectats} alumnes`;
  $('feedback-titol').innerHTML = tot ? 'Tots els resultats' : llista[pagina].titol;
  $('feedback-punts').innerHTML = llista.map((d, i) => `<span class="${i === pagina ? 'actiu' : ''}" title="${esc(d.titol.replace(/<[^>]+>/g, ''))}"></span>`).join('');
  const cos = $('feedback-cos');
  cos.className = `feedback-cos ${tot ? 'tot' : ''}`;
  cos.innerHTML = tot ? llista.map(d => `<div class="panell"><h3>${d.titol}</h3>${d.html}</div>`).join('') : `<div class="feedback-diapo">${llista[pagina].html}</div>`;
  if (canvi) { cos.scrollTop = 0; cos.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'ease-out' }); }
  $('fb-enrere').disabled = !tot && pagina === 0;
  $('fb-endavant').disabled = !tot && pagina === llista.length - 1;
}

async function pagina(n) {
  if (!vista || vista.estat !== 'resultats') return;
  const total = diapositives(vista).length;
  const p = Math.max(-1, Math.min(total - 1, n));
  vista.pagina = p;
  feedback(vista);
  fetch(`/api/aula/ordre?codi=${codi}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipus: 'pagina', pagina: p }) }).catch(() => {});
}
const actual = () => vista?.pagina ?? 0;
$('fb-endavant').onclick = () => pagina(actual() < 0 ? 0 : actual() + 1);
$('fb-enrere').onclick = () => pagina(actual() < 0 ? 0 : actual() - 1);
$('fb-tot').onclick = () => pagina(actual() < 0 ? 0 : -1);
$('fb-tanca').onclick = () => { amagaFeedback = vista?.ronda ?? null; feedback(vista); };
document.addEventListener('keydown', e => {
  if (!vista || vista.estat !== 'resultats') return;
  if (e.key === 'Escape') { amagaFeedback = amagaFeedback === null ? vista.ronda : null; feedback(vista); return; }
  if (amagaFeedback !== null) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); $('fb-endavant').click(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); $('fb-enrere').click(); }
  else if (e.key.toLowerCase() === 't') $('fb-tot').click();
});

if (codi) bucle(); else $('fitxa').innerHTML = '<p>Obriu aquesta pantalla des de la pàgina del tutor.</p>';
