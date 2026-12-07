// Student phone in the consultor training: join with the session code and a nickname. Recording cases: what was
// heard, a few key questions, the first instruction, the triage level and the units (which can be activated at any
// moment). Card-only cases: send units or not, and which and how many of each kind.
import { vistaDemo, respostaDemo } from './aula-demo.mjs';
import { consolaUct, surtUct } from './aula-uct.mjs';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const contingut = $('contingut');

function guardat(clau, valor) {
  try { if (valor !== undefined) localStorage.setItem(clau, valor); return localStorage.getItem(clau) ?? valor; } catch { return valor; }
}
const client = guardat('gamcecos-client') || guardat('gamcecos-client', crypto.randomUUID());
let codi = (new URLSearchParams(location.search).get('codi') || '').toUpperCase();
// Preview from the case form (?prova=1): the tutor sees the case as a student, without giving a name
const prova = new URLSearchParams(location.search).has('prova');
// Example for explaining the game (?demo=<screen>): made-up case, answers handled here, no server
const demo = new URLSearchParams(location.search).get('demo');
let nom = demo ? 'Anna' : prova ? 'Tutor (prova)' : guardat('gamcecos-nom') || '';
let vista = null, clauVista = '', ronda = null;
const CAP_MANIOBRA = 'cap';   // as in aula.mjs on the server
const NOM_CAT = { SVA: 'SVA', SVB: 'SVB', HEMS: 'Helicòpter' };
// The screens of a case, in order; each case only has the ones the tutor chose
const PANTALLES = [['escolta', 'Escolta'], ['preguntes', 'Preguntes'], ['instruccio', 'Instrucció'], ['nivell', 'Nivell'], ['recursos', 'Recursos']];
const LOCALS = ['escolta', 'preguntes', 'instruccio'];   // answered on the phone and sent together
const locals = () => LOCALS.filter(f => vista.fases[f]);
const nouEsborrany = () => ({ pas: 'escolta', escolta: new Set(), preguntes: new Set(), instruccions: new Set(), nivell: null, recursos: null, activa: new Set(), enviant: false });
let esborrany = nouEsborrany();

async function envia(dades) {
  if (demo) { if (!dades.accio && !dades.equip) rep(respostaDemo(vista, dades), true); return; }
  const r = await fetch(`/api/aula/resposta?codi=${codi}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client, nom, ...dades }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { alert(d.error || 'No s\'ha pogut enviar'); return; }
  rep(d, true);
}

async function pregunta() {
  try {
    const r = await fetch(`/api/aula/estat?codi=${codi}&client=${client}`, { cache: 'no-store' });
    if (r.status === 404) { contingut.innerHTML = '<p>No existeix cap sessió amb aquest codi.</p><p><a href="/aula">Torna-ho a provar</a></p>'; return; }
    rep(await r.json());
  } catch { /* network glitch: try again */ }
  setTimeout(pregunta, 1500);
}

// Countdown: only the clock changes every second, so it does not redraw the screen
let fiTemps = null, pasInformat = null;
setInterval(() => {
  const el = $('compte');
  if (fiTemps == null || vista?.estat !== 'oberta') { el.hidden = true; return; }
  const queden = Math.max(0, Math.round((fiTemps - Date.now()) / 1000));
  el.hidden = false;
  el.textContent = queden ? `⏱ ${Math.floor(queden / 60)}:${String(queden % 60).padStart(2, '0')}` : '⏱ Temps!';
  el.classList.toggle('poc', queden <= 20);
}, 500);

// Tells the tutor which screen this student is on
function informaPas(pas) {
  if (demo) return;
  if (vista?.estat !== 'oberta' || pas === pasInformat) return;
  pasInformat = pas;
  fetch(`/api/aula/resposta?codi=${codi}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client, nom, pas }) }).catch(() => {});
}

function rep(v, força = false) {
  if (v.ronda !== ronda) { ronda = v.ronda; esborrany = nouEsborrany(); pasInformat = null; }
  fiTemps = v.queden != null ? Date.now() + v.queden * 1000 : null;
  const { segons, queden, ...resta } = v;
  const clau = JSON.stringify(resta);
  if (clau === clauVista && !força) return;
  clauVista = clau;
  vista = v;
  render();
}

function render() {
  barraRecurs();
  if (vista.tipus === 'escenari') return renderEscenari();
  const v = vista, r = v.resposta;
  // UCT activation: a computer console (card, map and units) while the decision is open
  const consola = v.tipus === 'uct' && v.estat === 'oberta' && !r?.fet;
  document.body.classList.toggle('mode-uct', consola);
  document.querySelector('.aula-mobil h1').firstChild.textContent = v.tipus === 'uct' ? 'GamCECOS · Activació UCT ' : 'GamCECOS · Aprenentatge consultors ';
  if (consola) { informaPas('recursos'); return consolaUct(contingut, v, envia); }
  surtUct();
  const capçal = `<p class="marcador">${esc(nom)} · <b>${esc(v.titol)}</b></p>${v.carta ? `<p class="carta-text carta-mobil">${esc(v.carta)}</p>` : ''}`;
  if (v.estat === 'preparada') {
    contingut.innerHTML = v.tipus === 'uct'
      ? `<p class="marcador">${esc(nom)} · <b>${esc(v.titol)}</b></p><p class="xifra">🚑 Prepara't: l'alerta entrarà d'aquí a un moment.</p><p class="suau">Sortirà la carta del 112 i el mapa amb les unitats. Decideix tan ràpid com puguis si actives unitats, quines, i si demanes el HEMS.</p>`
      : `${capçal}<p class="xifra">${v.tipus === 'carta' ? 'Llegeix la carta del 112.' : 'Escolta la gravació.'}</p><p class="suau">Les respostes s'obriran d'aquí a un moment.</p>`;
    return;
  }
  if (v.estat === 'resultats') { contingut.innerHTML = capçal + resultats(v); return; }
  if (r?.fet) { informaPas('fet'); contingut.innerHTML = `${capçal}<p class="xifra">Resposta enviada ✓</p><p class="suau">Espera que el tutor mostri els resultats.</p>`; return; }
  if (locals().length && !r?.xabcde) {
    if (!locals().includes(esborrany.pas)) esborrany.pas = locals()[0];
    informaPas(esborrany.pas);
    return { escolta: pasEscolta, preguntes: pasPreguntes, instruccio: pasInstruccio }[esborrany.pas](capçal);
  }
  if (v.fases.nivell && !r?.nivell) { informaPas('nivell'); return pasNivell(capçal); }
  informaPas('recursos');
  return v.tipus === 'carta' ? pasCarta(capçal) : pasRecursos(capçal);
}

// Moves between the assessment screens; after the last one the assessment is sent
function seguent() {
  const ls = locals(), i = ls.indexOf(esborrany.pas);
  if (i < ls.length - 1) { esborrany.pas = ls[i + 1]; informaPas(esborrany.pas); render(); scrollTo(0, 0); return; }
  envia({ xabcde: [...esborrany.escolta, ...esborrany.preguntes, ...esborrany.instruccions] });
}
function enrere() {
  const ls = locals(), i = ls.indexOf(esborrany.pas);
  if (i > 0) { esborrany.pas = ls[i - 1]; render(); scrollTo(0, 0); }
}
// Label of the "next" button: the name of the next screen, or sending the assessment
function etiquetaSeguent() {
  const ls = locals(), i = ls.indexOf(esborrany.pas);
  if (i < ls.length - 1) return `Següent: ${PANTALLES.find(([f]) => f === ls[i + 1])[1].toLowerCase()} →`;
  return 'Enviar la valoració';
}
const botoEnrere = () => (locals().indexOf(esborrany.pas) > 0 ? '<button class="boto secundari" id="enrere">← Enrere</button>' : '');

const passos = actual => `<div class="passos">${PANTALLES.filter(([f]) => vista.fases[f]).map(([, p], i) => (p === actual ? `<b>${i + 1} ${p}</b>` : `${i + 1} ${p}`)).join(' · ')}</div>`;
const items = seccions => vista.xabcde.map(l => ({ ...l, items: l.items.filter(it => seccions.includes(it.seccio)) })).filter(l => l.items.length);
// Redraws a step keeping the scroll, so ticking does not jump the page
const redibuixa = pas => { const y = scrollY; pas(); scrollTo(0, y); };

// Step 1: what was heard, letter by letter on one screen; "No avaluable" when the recording gives no information
function pasEscolta(capçal) {
  const sel = esborrany.escolta;
  contingut.innerHTML = `${capçal}${passos('Escolta')}<h2>Què has escoltat?</h2>
    <p class="suau">Marca el que hagis sentit a cada lletra, o «No avaluable». Marcar coses que no hi són resta punts.</p>
    ${items(['signes', 'noavaluable']).map(l => `<div class="lletra-escolta"><h3><span class="lletra-gran">${esc(l.lletra)}</span> ${esc(l.nom)}</h3>
      <div class="xips-fila">${l.items.map(it => `<button class="xip-boto ${it.seccio === 'noavaluable' ? 'xip-noaval' : ''} ${sel.has(it.id) ? 'actiu' : ''}" data-item="${esc(it.id)}">${esc(it.seccio === 'noavaluable' ? 'No avaluable' : it.text)}</button>`).join('')}</div></div>`).join('')}
    <div class="navega">${botoEnrere()}<button class="boto gran-boto" id="seguent">${etiquetaSeguent()}</button></div>`;
  contingut.querySelectorAll('[data-item]').forEach(b => b.onclick = () => { sel.has(b.dataset.item) ? sel.delete(b.dataset.item) : sel.add(b.dataset.item); redibuixa(() => pasEscolta(capçal)); });
  $('enrere')?.addEventListener('click', enrere);
  $('seguent').onclick = seguent;
}

// Step 2: only a few questions fit in the call: choose the key ones
function pasPreguntes(capçal) {
  const sel = esborrany.preguntes, max = vista.preguntes, queden = max - sel.size;
  contingut.innerHTML = `${capçal}${passos('Preguntes')}<h2>Quines preguntes faries?</h2>
    <p class="pressupost ${queden ? '' : 'esgotat'}">Pots fer <b>${max}</b> preguntes · ${queden ? `et ${queden === 1 ? 'queda' : 'queden'} <b>${queden}</b>` : 'no te\'n queden'}</p>
    ${items(['anamnesi']).map(l => `<div class="lletra-escolta"><h3><span class="lletra-gran">${esc(l.lletra)}</span> ${esc(l.nom)}</h3>
      <div class="xips">${l.items.map(it => `<button class="xip-boto ${sel.has(it.id) ? 'actiu' : ''}" data-item="${esc(it.id)}" ${!sel.has(it.id) && !queden ? 'disabled' : ''}>${esc(it.text)}</button>`).join('')}</div></div>`).join('')}
    <div class="navega">${botoEnrere()}<button class="boto gran-boto" id="seguent">${etiquetaSeguent()}</button></div>`;
  contingut.querySelectorAll('[data-item]').forEach(b => b.onclick = () => { sel.has(b.dataset.item) ? sel.delete(b.dataset.item) : sel.add(b.dataset.item); redibuixa(() => pasPreguntes(capçal)); });
  $('enrere')?.addEventListener('click', enrere);
  $('seguent').onclick = seguent;
}

// Step 3: the first instruction to the caller (one only), or none needed
function pasInstruccio(capçal) {
  // One instruction (the most urgent) or, with several victims, up to the number the case allows; "none" goes alone
  const sel = esborrany.instruccions, max = vista.instruccions || 1;
  contingut.innerHTML = `${capçal}${passos('Instrucció')}<h2>${max === 1 ? 'Quina és la primera instrucció que dones?' : `Quines instruccions dones? (fins a ${max})`}</h2>
    <p class="suau">${max === 1 ? 'Només una: la més urgent.' : `Si hi ha diverses víctimes, en pots donar fins a ${max}. Les que no toquen poden restar.`}</p>
    <div class="xips"><button class="xip-boto ${sel.has(CAP_MANIOBRA) ? 'actiu' : ''}" data-item="${CAP_MANIOBRA}">Cap: només vigilar i esperar l'ambulància</button></div>
    ${items(['maniobres']).map(l => `<div class="lletra-escolta"><h3><span class="lletra-gran">${esc(l.lletra)}</span> ${esc(l.nom)}</h3>
      <div class="xips">${l.items.map(it => `<button class="xip-boto ${sel.has(it.id) ? 'actiu' : ''}" data-item="${esc(it.id)}" ${!sel.has(it.id) && max > 1 && sel.size >= max && !sel.has(CAP_MANIOBRA) ? 'disabled' : ''}>${esc(it.text)}</button>`).join('')}</div></div>`).join('')}
    <div class="navega">${botoEnrere()}<button class="boto gran-boto" id="seguent" ${sel.size ? '' : 'disabled'}>${etiquetaSeguent()}</button></div>`;
  contingut.querySelectorAll('[data-item]').forEach(b => b.onclick = () => {
    const id = b.dataset.item;
    if (sel.has(id)) sel.delete(id);
    else if (id === CAP_MANIOBRA || max === 1 || sel.has(CAP_MANIOBRA)) { sel.clear(); sel.add(id); }
    else if (sel.size < max) sel.add(id);
    redibuixa(() => pasInstruccio(capçal));
  });
  $('enrere')?.addEventListener('click', enrere);
  $('seguent').onclick = seguent;
}

// Step 4: triage level
function pasNivell(capçal) {
  contingut.innerHTML = `${capçal}${passos('Nivell')}
    <h2>Quin nivell de triatge hi poses?</h2>
    <div class="nivells nivells-mobil">${[1, 2, 3, 4, 5].map(n => `<button class="opcio n${n} ${esborrany.nivell === n ? 'triada' : ''}" data-n="${n}">N${n}</button>`).join('')}</div>
    <button class="boto gran-boto" id="seguent" ${esborrany.nivell ? '' : 'disabled'}>Confirmar N${esborrany.nivell || ''}</button>`;
  contingut.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { esborrany.nivell = Number(b.dataset.n); pasNivell(capçal); });
  $('seguent').onclick = () => envia({ nivell: esborrany.nivell });
}

// Fixed bar while assessing a recording: activate units as soon as the severity is clear
function barraRecurs() {
  const v = vista, r = v?.resposta;
  // Until the units screen (or the end): from then on the units are chosen there
  const aRecursos = v?.fases?.recursos && (!LOCALS.some(f => v.fases[f]) || r?.xabcde) && (!v.fases.nivell || r?.nivell);
  const visible = v?.estat === 'oberta' && v.fases?.activacio && !r?.fet && !aRecursos;
  $('barra-recurs').hidden = !visible;
  if (!visible) { $('capa-recurs').hidden = true; return; }
  const a = r?.activacio;
  $('barra-recurs').innerHTML = a
    ? `<button class="activat">🚑 Recurs activat al segon ${a.t} · ${esc(ambOpcions() ? textOpcio(a.opcio) : a.recursos.join(', '))} <span>Modificar</span></button>`
    : '<button>🚑 Activar recurs ara</button>';
  $('barra-recurs').querySelector('button').onclick = () => { esborrany.activa = new Set(a?.recursos || []); esborrany.activaOpcio = a?.opcio || null; capaRecurs(); };
}

function capaRecurs() {
  if (ambOpcions()) return capaOpcio();
  const sel = esborrany.activa;
  $('capa-recurs').hidden = false;
  $('capa-recurs').innerHTML = `<div class="capa-contingut"><h2>Quines unitats actives ara?</h2>
    <p class="suau">Incident a ${esc(vista.municipi)}. Toca les unitats i prem «Activar» a baix: queda fet i es registra el moment.</p>
    ${llistaUnitats(sel)}</div>
    <div class="barra-accio"><button class="boto secundari" id="tanca-capa">Tancar</button>
      <button class="boto gran-boto" id="activa" ${sel.size ? '' : 'disabled'}>${sel.size ? `🚑 Activar: ${resum(sel)}` : 'Toca les unitats'}</button></div>`;
  $('capa-recurs').querySelectorAll('[data-u]').forEach(b => b.onclick = () => {
    sel.has(b.dataset.u) ? sel.delete(b.dataset.u) : sel.add(b.dataset.u);
    const y = $('capa-recurs').scrollTop;
    capaRecurs();
    $('capa-recurs').scrollTop = y;
  });
  $('tanca-capa').onclick = () => { $('capa-recurs').hidden = true; };
  $('activa').onclick = async () => { $('capa-recurs').hidden = true; await envia({ activa: [...sel] }); };
}

function capaOpcio() {
  $('capa-recurs').hidden = false;
  $('capa-recurs').innerHTML = `<div class="capa-contingut"><h2>Què actives ara?</h2>
    <p class="suau">Segons l'estat del pacient. Tria una opció i prem «Activar» a baix: queda fet i es registra el moment.</p>
    ${llistaOpcions(esborrany.activaOpcio)}</div>
    <div class="barra-accio"><button class="boto secundari" id="tanca-capa">Tancar</button>
      <button class="boto gran-boto" id="activa" ${esborrany.activaOpcio ? '' : 'disabled'}>${esborrany.activaOpcio ? '🚑 Activar' : 'Tria una opció'}</button></div>`;
  $('capa-recurs').querySelectorAll('[data-opcio]').forEach(b => b.onclick = () => { esborrany.activaOpcio = b.dataset.opcio; const y = $('capa-recurs').scrollTop; capaOpcio(); $('capa-recurs').scrollTop = y; });
  $('tanca-capa').onclick = () => { $('capa-recurs').hidden = true; };
  $('activa').onclick = async () => { $('capa-recurs').hidden = true; await envia({ activa: esborrany.activaOpcio }); };
}

// "2 SVA · 3 SVB" for the units selected
function resum(sel) {
  const n = {};
  for (const id of sel) { const u = vista.unitats.find(x => x.indicatiu === id); if (u) n[u.cat] = (n[u.cat] || 0) + 1; }
  return Object.keys(NOM_CAT).filter(c => n[c]).map(c => `${n[c]} ${NOM_CAT[c]}`).join(' · ');
}

// ---------- Written options, as the consultor of the simulated shift: one decision, graded per case ----------
const ambOpcions = () => vista.assignacio === 'opcions';
const textOpcio = id => vista.opcionsRecurs.find(o => o.id === id)?.text || '';
const llistaOpcions = triada => `<div class="opcions opcions-recurs">${vista.opcionsRecurs.map(o =>
  `<button class="opcio gran-opcio ${o.id === triada ? 'triada' : ''}" data-opcio="${esc(o.id)}">${o.id === triada ? '✓ ' : ''}${esc(o.text)}</button>`).join('')}</div>`;

// Units with their kind well in sight: in an accident the point is how many of each kind
const llistaUnitats = sel => `<div class="opcions">${vista.unitats.map(u => `<button class="opcio unitat-mobil ${sel.has(u.indicatiu) ? 'triada' : ''}" data-u="${esc(u.indicatiu)}" ${u.ocupada ? 'disabled' : ''}>
  <span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> <b>${esc(u.indicatiu)}</b> <span class="suau">${esc(u.tipus)}</span>
  <span class="nvots">${u.ocupada ? 'ocupada' : `${u.eta} min`}</span><br><span class="suau">${esc(u.base)} · ${u.km} km</span></button>`).join('')}</div>`;

// Unit list with the action always in sight: a fixed bar at the bottom; one tap and it is done
function triaUnitats(capçal, titol, text, etiquetaBoto, senseRes) {
  if (ambOpcions()) return triaOpcio(capçal);
  const sel = esborrany.recursos;
  contingut.innerHTML = `${capçal}<h2>${titol}</h2><p class="suau">${text}</p>${llistaUnitats(sel)}`;
  contingut.querySelectorAll('[data-u]').forEach(b => b.onclick = () => {
    sel.has(b.dataset.u) ? sel.delete(b.dataset.u) : sel.add(b.dataset.u);
    redibuixa(() => triaUnitats(capçal, titol, text, etiquetaBoto, senseRes));
  });
  $('barra-recurs').hidden = false;
  $('barra-recurs').innerHTML = `<button class="${sel.size ? 'activa-unitats' : 'cap-recurs'}">${etiquetaBoto(sel)}</button>`;
  $('barra-recurs').querySelector('button').onclick = () => {
    if (!sel.size && senseRes && !confirm(senseRes)) return;
    envia({ recursos: [...sel] });
  };
}

// The same with the written options: tap one, confirm with the fixed button
function triaOpcio(capçal) {
  const nivell = vista.resposta?.nivell;
  contingut.innerHTML = `${capçal}<h2>Què fas amb els recursos?</h2><p class="suau">Segons l'estat del pacient${nivell ? ` (nivell <span class="nivell n${nivell}">N${nivell}</span>)` : ''}. Tria una opció i confirma-la a baix.</p>${llistaOpcions(esborrany.opcio)}`;
  contingut.querySelectorAll('[data-opcio]').forEach(b => b.onclick = () => { esborrany.opcio = b.dataset.opcio; redibuixa(() => triaOpcio(capçal)); });
  $('barra-recurs').hidden = false;
  $('barra-recurs').innerHTML = `<button class="activa-unitats" ${esborrany.opcio ? '' : 'disabled'}>${esborrany.opcio ? '✓ Confirmar la decisió' : 'Tria una opció'}</button>`;
  $('barra-recurs').querySelector('button').onclick = () => { if (esborrany.opcio) envia({ recursos: esborrany.opcio }); };
}

// Step 5 (recording): units to send, starting from the ones activated while assessing
function pasRecursos(capçal) {
  const r = vista.resposta;
  // Units already activated with the bar: that is the answer, nothing else to confirm
  if (r.activacio && !esborrany.enviant) { esborrany.enviant = true; envia({ recursos: ambOpcions() ? r.activacio.opcio : r.activacio.recursos }); return; }
  esborrany.recursos ??= new Set();
  triaUnitats(`${capçal}${passos('Recursos')}`, 'Quines unitats actives?',
    `Incident a ${esc(vista.municipi)}.${r.nivell ? ` Nivell triat: <span class="nivell n${r.nivell}">N${r.nivell}</span>.` : ''} Toca les que vulguis i prem el botó de baix.`,
    sel => (sel.size ? `🚑 Activar: ${resum(sel)}` : '📞 Cap recurs: consell telefònic'), 'Confirmes que no hi envies cap recurs?');
}

// Card-only case: send units or not, and which and how many of each kind
// Card-only case: straight to the units; with none ticked the button says no units are sent
function pasCarta(capçal) {
  esborrany.recursos ??= new Set();
  triaUnitats(capçal, 'Quines unitats hi envies?', `Incident a ${esc(vista.municipi)}. Toca quantes en calguin de cada tipus i prem el botó de baix.`,
    sel => (sel.size ? `🚑 Activar: ${resum(sel)}` : '📞 No hi envio cap recurs'), 'Confirmes que no hi envies cap recurs?');
}

// Written options on the results: the student's decision with its grade and feedback, then every option graded
const VALORACIO = { optima: ['✓', 'Òptima'], acceptable: ['≈', 'Acceptable'], suboptima: ['↓', 'Subòptima'], perillosa: ['⚠', 'Perillosa'] };
const marcaValoracio = val => (VALORACIO[val] ? `<span class="valoracio val-${val}">${VALORACIO[val][0]} ${VALORACIO[val][1]}</span>` : '');
// With written options the grade is already on the decision card
const avisosRecurs = p => (p.avisos || []).filter(a => !(ambOpcions() && /^Recurs (perillós|subòptim)/.test(a)));
function decisioOpcions(v, p) {
  const meva = p.recurs;
  return `${meva ? `<div class="decisio-feta val-${meva.valoracio || 'cap'}"><span class="suau">La teva decisió</span><b>${esc(meva.text)}</b>${marcaValoracio(meva.valoracio)}
      ${meva.feedback ? `<p>${esc(meva.feedback)}</p>` : ''}</div>` : '<p>No has decidit els recursos.</p>'}
    <ul class="opcions-valorades">${v.opcionsRecurs.map(o => `<li class="${o.id === meva?.id ? 'meva' : ''}">${marcaValoracio(o.valoracio) || '<span class="valoracio">—</span>'} ${esc(o.text)}
      ${o.feedback && o.id !== meva?.id ? `<br><span class="suau">${esc(o.feedback)}</span>` : ''}</li>`).join('')}</ul>`;
}

// UCT activation: how long the decision took and whether the HEMS request was right
function uctResultat(v, r) {
  const [min, max] = v.correcte.hems || [0, 0], calia = min > 0, valia = max > 0;
  const be = r.hems ? valia : !calia;
  return `<p>⏱ Has decidit en <b>${r.temps ?? '—'} s</b> <span class="suau">(objectiu ${v.objectiu} s)</span> ${r.temps != null && r.temps <= v.objectiu ? '<span class="encert">✓</span>' : '<span class="error-resp">lent</span>'}<br>
    🚁 HEMS: <b>${r.hems ? 'sol·licitat' : 'no sol·licitat'}</b> ${be ? '<span class="encert">✓</span>' : '<span class="error-resp">✗</span>'}
    <span class="suau">(${calia ? 'calia demanar-lo' : valia ? 'era acceptable demanar-lo' : 'no calia'})</span></p>`;
}

function resultats(v) {
  const r = v.resposta, p = v.puntuacio;
  if (!r) return '<p>No has respost aquest cas.</p><p class="suau">Espera el següent.</p>';
  const ok = b => (b ? '<span class="encert">✓</span>' : '<span class="error-resp">✗</span>');
  const marcats = new Set(r.xabcde || []);
  const unitats = ids => (ids?.length ? ids.join(', ') : 'cap recurs');
  const f = v.fases;
  const meves = (f.recursos ? r.recursos : r.activacio?.recursos) || [];
  const recursos = !f.recursos && !f.activacio ? '' : `<h3>Recursos</h3>
    ${f.activacio ? `<p>${r.activacio ? `🚑 Has activat al segon <b>${r.activacio.t}</b>, ${r.activacio.abansValoracio ? 'abans d\'acabar la valoració' : 'després de la valoració'}${p.deteccio ? ' <span class="encert">+1 detecció precoç</span>' : ''}` : 'No has activat cap recurs durant la valoració.'}</p>` : ''}
    ${ambOpcions() ? decisioOpcions(v, p) : `<p>Els teus: <b>${esc(meves.length ? resum(new Set(meves)) : 'cap recurs')}</b> <span class="suau">(${esc(unitats(meves))})</span><br>
    Correcte: <b>${esc(v.correcte.text)}</b> ${ok(p.recursos >= 2)}<br><span class="suau">Les més properes: ${esc(unitats(v.correcte.recursos))}</span></p>`}
    ${v.tipus === 'uct' ? uctResultat(v, r) : ''}
    ${avisosRecurs(p).length ? `<ul class="resultat-llista avisos">${avisosRecurs(p).map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
    ${v.correcte.explicacio ? `<div class="explicacio"><b>Per què</b><p>${esc(v.correcte.explicacio)}</p></div>` : ''}`;
  if (!LOCALS.some(x => f[x]) && !f.nivell) return `<p class="xifra">${p.punts} / ${p.maxim} punts</p>${recursos}`;
  // Right items chosen, items chosen that did not apply, and right items missed
  const llista = seccions => {
    const totes = v.xabcde.flatMap(l => l.items.filter(it => seccions.includes(it.seccio)).map(it => ({ ...it, lletra: l.lletra })));
    const files = totes.filter(it => it.correcte || marcats.has(it.id)).map(it => {
      const marca = marcats.has(it.id);
      // Graded instructions: indicated, acceptable, dangerous or not applicable
      if (it.seccio === 'maniobres' && marca && it.valor !== 'indicada') {
        const etiqueta = { acceptable: '<span class="acceptable-resp">≈ acceptable (+1)</span>', perillosa: '<span class="error-resp">⚠ perillosa (−1)</span>' }[it.valor] || '<span class="falta">· no aplicava</span>';
        return `<li>${etiqueta} <b>${esc(it.lletra)}</b> ${esc(it.text)}</li>`;
      }
      // Extra questions only use up the budget; extra signs and instructions are wrong
      const sobra = it.seccio === 'anamnesi' ? '<span class="falta">· no era clau</span>' : '<span class="error-resp">✗ no tocava</span>';
      const estat = it.correcte && marca ? '<span class="encert">✓</span>' : marca ? sobra : '<span class="falta">○ faltava</span>';
      return `<li>${estat} <b>${esc(it.lletra)}</b> ${esc(it.seccio === 'noavaluable' ? 'No avaluable' : it.text)}</li>`;
    });
    return files.length ? `<ul class="resultat-llista">${files.join('')}</ul>` : '<p class="suau">Res a marcar.</p>';
  };
  const bons = v.correcte.nivells?.length ? v.correcte.nivells : [v.correcte.nivell];   // one or several right levels
  const capInstruccio = marcats.has(CAP_MANIOBRA);
  const capCorrecte = !v.xabcde.some(l => l.items.some(it => it.seccio === 'maniobres' && it.correcte));
  return `<p class="xifra">${p.punts} / ${p.maxim} punts</p>
    ${f.escolta ? `<h3>Escolta <span class="suau">(${p.escolta} punts)</span></h3>${llista(['signes', 'noavaluable'])}` : ''}
    ${f.preguntes ? `<h3>Preguntes <span class="suau">(${p.preguntes} punts)</span></h3>${llista(['anamnesi'])}` : ''}
    ${f.instruccio ? `<h3>${(v.instruccions || 1) > 1 ? 'Instruccions' : 'Primera instrucció'} <span class="suau">(${p.instruccio} punts)</span></h3>${capInstruccio || capCorrecte
      ? `<p>${capInstruccio ? 'Has triat: cap instrucció' : ''} ${capCorrecte ? `· correcte: cap instrucció ${ok(capInstruccio)}` : ''}</p>` : ''}${llista(['maniobres'])}` : ''}
    ${f.nivell ? `<h3>Nivell</h3><p>El teu: ${r.nivell ? `<span class="nivell n${r.nivell}">N${r.nivell}</span>` : '—'}
      ${v.correcte.nivell ? ` · correcte: ${bons.map(n => `<span class="nivell n${n}">N${n}</span>`).join(' o ')} ${ok(bons.includes(r.nivell))}` : ''}</p>` : ''}
    ${recursos}`;
}

// ---------- Team scenario: one shared board per team ----------

let triantPer = null;   // incident whose unit picker is open

function renderEscenari() {
  const v = vista, d = v.decisio;
  const capçal = `<p class="marcador">${esc(nom)} · <b>${esc(v.titol)}</b></p>`;
  $('barra-recurs').hidden = true;
  if (!v.equip) {
    contingut.innerHTML = `${capçal}<h2>Tria el teu equip</h2><div class="opcions">${v.equips.map(e => `<button class="opcio gran-opcio equip-${esc(e.nom)}" data-equip="${esc(e.nom)}">Equip ${esc(e.nom)} <span class="nvots">${e.membres} ${e.membres === 1 ? 'membre' : 'membres'}</span></button>`).join('')}</div>`;
    contingut.querySelectorAll('[data-equip]').forEach(b => b.onclick = () => envia({ equip: b.dataset.equip }));
    return;
  }
  const capEquip = `<div class="equip-cap equip-${esc(v.equip)}">Equip ${esc(v.equip)} <span>${esc(d.membres.join(', '))}</span></div>`;
  if (v.estat === 'preparada') { contingut.innerHTML = `${capçal}${capEquip}<p class="xifra">Prepareu-vos.</p><p class="suau">Quan s'obri l'escenari veureu diversos incidents alhora i unes poques unitats per a tots.</p>`; return; }
  if (v.estat === 'resultats') { contingut.innerHTML = capçal + capEquip + resultatsEscenari(v); return; }
  const inc = id => v.incidents.find(x => x.id === id);
  const unitatsDe = id => Object.entries(d.assignacio).filter(([, i]) => i === id).map(([u]) => v.unitats.find(x => x.indicatiu === u)).filter(Boolean);
  const lliures = v.unitats.filter(u => !u.ocupada && !d.assignacio[u.indicatiu]);
  const tancat = d.confirmat != null;
  contingut.innerHTML = `${capçal}${capEquip}
    ${d.canvi ? `<p class="canvi">✎ ${esc(d.canvi)}</p>` : ''}
    <p class="suau">Entre tots: marqueu els duplicats, ordeneu per prioritat i repartiu les unitats. Quan la majoria hi estigui d'acord, la decisió queda confirmada.</p>
    <h2>Incidents per prioritat</h2>
    ${d.ordre.map((id, k) => {
      const x = inc(id), dup = d.duplicats[id];
      return `<div class="inc-equip ${dup ? 'duplicat' : ''}">
        <div class="inc-cap"><span class="prio">${dup ? 'DUP' : k + 1}</span><b>${x.numero}</b> <span class="suau">${esc(x.municipi)}</span>
          ${tancat ? '' : `<span class="mou"><button data-amunt="${id}" ${k ? '' : 'disabled'}>▲</button><button data-avall="${id}" ${k < d.ordre.length - 1 ? '' : 'disabled'}>▼</button></span>`}</div>
        <p class="carta-text carta-mobil">${esc(x.carta)}</p>
        <label class="dup">Duplicat de <select data-dup="${id}" ${tancat ? 'disabled' : ''}><option value="">No és duplicat</option>
          ${v.incidents.filter(y => y.id !== id).map(y => `<option value="${y.id}" ${dup === y.id ? 'selected' : ''}>${y.numero} · ${esc(y.municipi)}</option>`).join('')}</select></label>
        <div class="assignades">${unitatsDe(id).map(u => `<span class="unitat-xip"><span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> ${esc(u.indicatiu)} <span class="suau">${u.etes[id]}'</span>
          ${tancat ? '' : `<button data-treu="${esc(u.indicatiu)}">✕</button>`}</span>`).join('') || '<span class="suau">Sense unitats</span>'}</div>
        ${tancat ? '' : `<button class="boto-petit" data-afegeix="${id}">+ Assignar unitat</button>`}</div>`;
    }).join('')}
    <h3>Unitats lliures</h3><p>${lliures.map(u => `<span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> ${esc(u.indicatiu)}`).join(' · ') || '<span class="suau">Totes assignades</span>'}</p>`;
  const mou = (id, pas) => { const o = [...d.ordre], i = o.indexOf(id); [o[i], o[i + pas]] = [o[i + pas], o[i]]; envia({ accio: { tipus: 'ordre', ordre: o } }); };
  contingut.querySelectorAll('[data-amunt]').forEach(b => b.onclick = () => mou(b.dataset.amunt, -1));
  contingut.querySelectorAll('[data-avall]').forEach(b => b.onclick = () => mou(b.dataset.avall, 1));
  contingut.querySelectorAll('[data-dup]').forEach(s => s.onchange = () => envia({ accio: { tipus: 'duplicat', incident: s.dataset.dup, de: s.value || null } }));
  contingut.querySelectorAll('[data-treu]').forEach(b => b.onclick = () => envia({ accio: { tipus: 'assigna', unitat: b.dataset.treu, incident: null } }));
  contingut.querySelectorAll('[data-afegeix]').forEach(b => b.onclick = () => { triantPer = b.dataset.afegeix; selectorEscenari(); });
  // Agreement bar: the decision counts when most of the team agree
  $('barra-recurs').hidden = false;
  $('barra-recurs').innerHTML = tancat ? `<button class="activat">✓ Decisió d'equip confirmada (${d.confirmat} s)</button>`
    : `<button class="${d.meuAcord ? 'activat' : 'acord'}">${d.meuAcord ? '✓ Hi estàs d\'acord' : '✋ Hi estic d\'acord'} · ${d.acords}/${d.necessaris} necessaris</button>`;
  if (!tancat) $('barra-recurs').querySelector('button').onclick = () => envia({ accio: { tipus: 'acord', si: !d.meuAcord } });
  if (triantPer) selectorEscenari();
}

// Unit picker for one incident: free units with their arrival time to it; units already elsewhere can be moved
function selectorEscenari() {
  const v = vista, d = v.decisio, x = v.incidents.find(i => i.id === triantPer);
  if (!x || v.estat !== 'oberta' || d.confirmat != null) { $('capa-recurs').hidden = true; triantPer = null; return; }
  const unitats = v.unitats.filter(u => !u.ocupada && d.assignacio[u.indicatiu] !== x.id).sort((a, b) => a.etes[x.id] - b.etes[x.id]);
  $('capa-recurs').hidden = false;
  $('capa-recurs').innerHTML = `<div class="capa-contingut"><h2>Unitat per a ${x.numero}</h2><p class="suau">${esc(x.municipi)} · temps d'arribada a aquest incident</p>
    <div class="opcions">${unitats.map(u => { const on = d.assignacio[u.indicatiu]; return `<button class="opcio unitat-mobil" data-u="${esc(u.indicatiu)}">
      <span class="cat-unitat cat-${u.cat}">${NOM_CAT[u.cat]}</span> <b>${esc(u.indicatiu)}</b> <span class="suau">${esc(u.tipus)}</span><span class="nvots">${u.etes[x.id]} min</span>
      <br><span class="suau">${esc(u.base)}${on ? ` · ara a ${v.incidents.find(i => i.id === on)?.numero}` : ''}</span></button>`; }).join('') || '<p class="suau">No queden unitats.</p>'}</div>
    <button class="boto secundari" id="tanca-capa">Tancar</button></div>`;
  $('capa-recurs').querySelectorAll('[data-u]').forEach(b => b.onclick = () => { const id = triantPer; triantPer = null; $('capa-recurs').hidden = true; envia({ accio: { tipus: 'assigna', unitat: b.dataset.u, incident: id } }); });
  $('tanca-capa').onclick = () => { triantPer = null; $('capa-recurs').hidden = true; };
}

function resultatsEscenari(v) {
  const p = v.decisio.puntuacio;
  return `<p class="xifra">${p.punts} / ${p.maxim} punts d'equip</p>
    <p>Duplicats ${p.duplicats} · Prioritat ${p.prioritat} · Recursos ${p.recursos} · Rapidesa ${p.rapidesa}</p>
    ${p.errors.length ? `<h3>A revisar</h3><ul class="resultat-llista">${p.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p class="encert">Cap error. Molt bé!</p>'}
    <h3>Proposta</h3><ol class="resultat-llista">${v.solucio.filter(s => !s.duplicatDe).sort((a, b) => a.ordre - b.ordre)
      .map(s => `<li><b>${s.numero}</b> ${s.nivell ? `<span class="nivell n${s.nivell}">N${s.nivell}</span>` : ''} · ${esc(s.text)} <span class="suau">(${esc(s.correctes.join(', ') || '—')})</span></li>`).join('')}</ol>
    ${v.solucio.filter(s => s.duplicatDe).map(s => `<p>🔁 <b>${s.numero}</b> era un duplicat de ${s.duplicatDe}: no calia cap recurs.</p>`).join('')}`;
}

function entra() {
  contingut.innerHTML = `<form class="opcions" id="entra">
    <label>Codi de la sessió <input name="codi" maxlength="4" value="${esc(codi)}" autocapitalize="characters" required style="text-transform:uppercase"></label>
    <label>El teu nom o àlies <input name="nom" maxlength="24" value="${esc(nom)}" required ${codi ? 'autofocus' : ''}></label>
    <button class="boto gran-boto">Entrar</button></form>`;
  $('entra').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    nom = guardat('gamcecos-nom', f.get('nom').trim());
    codi = f.get('codi').trim().toUpperCase();
    history.replaceState(null, '', `?codi=${codi}`);
    pregunta();
  };
  // On a computer the cursor is already where it has to type
  $('entra').querySelector(codi ? '[name=nom]' : '[name=codi]').focus({ preventScroll: true });
}

if (demo) {
  // In the presentation the arrow keys move the slides even after tapping the example phone
  document.addEventListener('keydown', e => {
    if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(e.key)) { e.preventDefault(); parent.postMessage({ tecla: e.key }, location.origin); }
  });
  if (demo === 'entrada') { codi = 'DEMO'; nom = ''; entra(); $('entra').onsubmit = e => e.preventDefault(); }
  else {
    rep(vistaDemo(demo));
    // Screens inside the assessment and the activation window
    if (['preguntes', 'instruccio'].includes(demo)) { esborrany.pas = demo; render(); }
    if (demo === 'activa') { esborrany.activa = new Set(['C205']); capaRecurs(); }
  }
} else if (codi && nom) pregunta(); else entra();
