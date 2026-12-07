// Consultor training ("Aprenentatge consultors"): separate from the shift game; it only shares the real units, the
// travel times and the scoring scale. Each case has a recording or only the 112 data card, and the tutor chooses
// which screens the students go through (fases):
//  - escolta: what was heard, per XABCDE letter (or "not assessable")
//  - preguntes: a few key questions (a budget)
//  - instruccio: the first life-saving instruction (one, or none needed)
//  - nivell: the triage level
//  - recursos: which units to send and how many of each kind
//  - activacio: a bar to activate units at any moment; the second of the first activation shows when they saw the severity
// The tutor can also choose which units the students see, which are busy and which are the right answer.
import { CATEGORIA, distanciaKm, tempsArribada, entornDe, aleatori, XABCDE, SECCIONS, OPCIONS_RECURS, PUNTS } from './app/motor.mjs';
import { Escenari, EQUIPS } from './escenari.mjs';

// AURE response per level, as units of each kind (used when the case does not set the numbers)
const RESPOSTA = { 1: { SVA: 1, SVB: 1 }, 2: { SVA: 1, SVB: 1 }, 3: { SVB: 1 }, 4: {}, 5: {} };
const CATS = ['SVA', 'SVB', 'HEMS'];
export const NOM_CAT = { SVA: 'SVA', SVB: 'SVB', HEMS: 'Helicòpter' };
export const FASES = ['escolta', 'preguntes', 'instruccio', 'nivell', 'recursos', 'activacio'];
const FASES_XABCDE = ['escolta', 'preguntes', 'instruccio'];
const PER_DEFECTE = {
  veu: { escolta: true, preguntes: true, instruccio: true, nivell: true, recursos: true, activacio: true },
  carta: { escolta: false, preguntes: false, instruccio: false, nivell: false, recursos: true, activacio: false },
  // UCT activation: only the units (and the HEMS request), from the 112 card, as fast as possible; no consultoria
  uct: { escolta: false, preguntes: false, instruccio: false, nivell: false, recursos: true, activacio: false },
};
const OCUPACIO = 0.2;
const MAX_UNITATS = 12;
export const CAP_MANIOBRA = 'cap';   // "no instruction needed: watch and wait" in the instruction step

// How right an instruction is: indicated (2 points), acceptable (1), dangerous (-1); unmarked ones do not apply (0)
export const VALORS = { indicada: 2, acceptable: 1, perillosa: -1 };

// "2–3 SVA + 2–4 SVB + 0–1 Helicòpter" from a range per kind
export function textInterval(iv) {
  const parts = CATS.filter(c => iv[c][1] > 0).map(c => `${iv[c][0] === iv[c][1] ? iv[c][0] : `${iv[c][0]}–${iv[c][1]}`} ${NOM_CAT[c]}`);
  return parts.length ? parts.join(' + ') : 'Cap recurs';
}

// "2 SVA + 3 SVB" from a count per kind
export function textComposicio(n) {
  const parts = CATS.filter(c => n[c]).map(c => `${n[c]} ${NOM_CAT[c]}`);
  return parts.length ? parts.join(' + ') : 'Cap recurs';
}

const llocValid = l => (l && Number.isFinite(l.lat) && Number.isFinite(l.lon) ? l : { municipi: 'Barcelona', zona: 'Barcelona ciutat', lat: 41.3874, lon: 2.1686 });

// Real units around a place, nearest first, with how many of each kind; used for the students' list and for the
// tutor to choose the units of a case
export function unitatsProperes(dades, llocCas, quantes = { SVB: 10, SVA: 6, HEMS: 3 }) {
  const lloc = llocValid(llocCas);
  const entorn = lloc.entorn || entornDe(lloc.zona, lloc.municipi, dades.aure.entorn_per_zona).entorn;
  const totes = dades.unitats.filter(u => CATEGORIA[u.tipus])
    .map(u => ({ indicatiu: u.indicatiu, tipus: u.tipus, cat: CATEGORIA[u.tipus], base: u.base.nom, lat: u.base.lat, lon: u.base.lon,
      km: Math.round(distanciaKm(u.base, lloc)), eta: tempsArribada(u.tipus, u.base, lloc, entorn) }))
    .filter(u => u.km <= (u.tipus === 'HELI' ? 150 : 60))
    .sort((a, b) => a.eta - b.eta);
  return CATS.flatMap(cat => totes.filter(u => u.cat === cat).slice(0, quantes[cat] || 0)).sort((a, b) => a.eta - b.eta);
}

// Written resource options of a case (the default ones without grades if there are none)
export function opcionsRecurs(llista) {
  const fonts = Array.isArray(llista) && llista.some(o => String(o?.text || '').trim()) ? llista : OPCIONS_RECURS;
  const vistos = new Set();
  return fonts.filter(o => String(o?.text || '').trim()).slice(0, 8).map((o, i) => {
    let id = /^[a-z0-9_]{1,20}$/.test(o.id || '') && !vistos.has(o.id) ? o.id : `o${i + 1}`;
    while (vistos.has(id)) id += '_';
    vistos.add(id);
    return { id, text: String(o.text).trim().slice(0, 160), valoracio: o.valoracio in PUNTS ? o.valoracio : null, feedback: String(o.feedback || '').trim().slice(0, 400) };
  });
}

export class Aula {
  constructor(config, dades) {
    this.dades = dades;
    this.estat = 'preparada';   // preparada → oberta (answering) → resultats
    this.ronda = 0;
    this.historia = [];         // cases already played in this session, for the incident tray on the projector
    this.respostes = new Map();
    // Teams last the whole session: client -> team, client -> nickname
    this.equipDe = new Map();
    this.noms = new Map();
    this.configura(config);
  }

  // A new round (or the first one): case data, location and the units the students will see
  configura(c = {}) {
    if (this.config) this.historia.unshift({ numero: this.numero, titol: this.config.titol, municipi: this.config.lloc.municipi, nivell: this.config.nivell });
    const llavor = c.llavor ?? Date.now();
    this.respostes = new Map();
    this.estat = 'preparada';
    this.obertaT = null;
    this.pagina = 0;            // feedback slide shown on the projector once the results are out (-1 = all at once)
    this.ronda++;
    this.numero = 261800000 + Math.floor(aleatori(llavor + 1)() * 99999);   // incident number shown on the projector
    this.temps = Math.max(0, Math.min(1800, Math.round(Number(c.temps) || 0)));   // seconds to answer, 0 = no limit
    if (c.tipus === 'escenari') {
      const lloc = llocValid(c.lloc);
      const equips = Math.max(2, Math.min(EQUIPS.length, Math.round(Number(c.equips) || 4)));
      this.config = { tipus: 'escenari', titol: String(c.titol || 'Escenari').slice(0, 80), carta: '', fases: {}, xabcde: [], nivell: null, preguntes: 3,
        equips: EQUIPS.slice(0, equips), lloc: { ...lloc, entorn: entornDe(lloc.zona, lloc.municipi, this.dades.aure.entorn_per_zona).entorn } };
      this.esc = new Escenari(c, this.dades, llavor, this.config.lloc);
      this.unitats = [];
      this.correctes = [];
      return;
    }
    this.esc = null;
    const tipus = ['carta', 'uct'].includes(c.tipus) ? c.tipus : 'veu';
    const fases = Object.fromEntries(FASES.map(f => [f, tipus !== 'uct' && typeof c.fases?.[f] === 'boolean' ? c.fases[f] : PER_DEFECTE[tipus][f]]));
    if (!FASES.some(f => fases[f] && f !== 'activacio')) fases.recursos = true;   // at least one screen
    const ambXabcde = FASES_XABCDE.some(f => fases[f]);
    // Each letter: items in the sections (what to ask, what is heard, what to instruct, not assessable); the tutor
    // marks the right ones. Accepts {items: [...]} or the default {anamnesi, signes, maniobres, noavaluable}
    const xabcde = !ambXabcde ? [] : (Array.isArray(c.xabcde) && c.xabcde.length ? c.xabcde : XABCDE.filter(l => !l.opcional)).filter(l => !l.ocult).map((l, i) => {
      const lletra = String(l.lletra || XABCDE[i]?.lletra || '?').slice(0, 4);
      const fonts = Array.isArray(l.items) ? l.items : SECCIONS.flatMap(sec => (l[sec.id] || []).map(text => ({ seccio: sec.id, text })));
      const comptes = {};
      const items = fonts.filter(it => SECCIONS.some(sec => sec.id === it.seccio) && String(it.text || '').trim()).slice(0, 30).map(it => {
        comptes[it.seccio] = (comptes[it.seccio] || 0) + 1;
        // Instructions can be graded; the rest are right or not
        const valor = it.valor in VALORS ? it.valor : it.correcte === true ? 'indicada' : null;
        return { id: `${lletra}-${it.seccio[0]}${comptes[it.seccio]}`, seccio: it.seccio, text: String(it.text).trim().slice(0, 120), correcte: valor === 'indicada', valor };
      });
      return { lletra, nom: String(l.nom || XABCDE[i]?.nom || '').slice(0, 60), items };
    }).filter(l => l.items.length);
    // Right levels: one or several (e.g. N1 or N2); the first is the one shown
    const nivells = [...new Set((Array.isArray(c.nivells) ? c.nivells : [c.nivell]).map(Number).filter(n => [1, 2, 3, 4, 5].includes(n)))].sort();
    const nivell = nivells.includes(Number(c.nivell)) ? Number(c.nivell) : nivells[0] ?? null;
    const lloc = llocValid(c.lloc);
    const entorn = entornDe(lloc.zona, lloc.municipi, this.dades.aure.entorn_per_zona).entorn;
    this.config = {
      tipus, fases, titol: String(c.titol || 'Cas').slice(0, 80), carta: String(c.carta || '').trim().slice(0, 1000), xabcde, nivell, nivells,
      preguntes: Math.max(1, Math.min(6, Math.round(Number(c.preguntes) || 3))), lloc: { ...lloc, entorn },
      instruccions: Math.max(1, Math.min(3, Math.round(Number(c.instruccions) || 1))),   // how many instructions each student gives
      explicacio: String(c.explicacio || '').trim().slice(0, 1000),                        // shown with the results
      // How the students decide the resources: concrete units, or one of the written options, as the consultor does
      assignacio: ['opcions', 'tipus'].includes(c.assignacio) ? 'opcions' : 'unitat',
      opcionsRecurs: opcionsRecurs(c.opcionsRecurs),
      // UCT activation: seconds to decide that still get the speed points
      objectiu: Math.max(5, Math.min(600, Math.round(Number(c.objectiu) || 30))),
    };
    // The UCT does not activate a helicopter: it asks for the HEMS (a separate request)
    if (tipus === 'uct') this.config.assignacio = 'unitat';
    // Units: the ones the tutor chose (free or busy), or the nearest with some busy at random
    const triades = Array.isArray(c.unitats) ? c.unitats.filter(u => ['lliure', 'ocupada'].includes(u?.estat)) : [];
    const mode = c.recursos?.mode;
    // Right response as a range per kind (several injured: no single answer). A number is a range of one value
    const num = x => Math.max(0, Math.min(8, Math.round(Number(x) || 0)));
    const interval = mode === 'interval' ? Object.fromEntries(CATS.map(k => { const [a, b] = [num(c.recursos[k]?.[0]), num(c.recursos[k]?.[1])]; return [k, [Math.min(a, b), Math.max(a, b)]]; }))
      : mode === 'nombre' ? Object.fromEntries(CATS.map(k => [k, [num(c.recursos[k]), num(c.recursos[k])]]))
      : Object.fromEntries(CATS.map(k => [k, [RESPOSTA[nivell]?.[k] || 0, RESPOSTA[nivell]?.[k] || 0]]));
    const nombre = Object.fromEntries(CATS.map(k => [k, interval[k][1]]));
    if (triades.length) {
      const estat = new Map(triades.map(u => [u.indicatiu, u.estat]));
      this.unitats = unitatsProperes(this.dades, this.config.lloc, { SVB: 99, SVA: 99, HEMS: tipus === 'uct' ? 0 : 99 })
        .filter(u => estat.has(u.indicatiu)).map(u => ({ ...u, ocupada: estat.get(u.indicatiu) === 'ocupada' }));
    } else {
      const rnd = aleatori(llavor);
      // The UCT sees the map of the area: more units around, and no helicopters (the HEMS is requested)
      const quantes = tipus === 'uct' ? { SVB: Math.max(12, nombre.SVB + 6), SVA: Math.max(6, nombre.SVA + 3), HEMS: 0 }
        : { SVB: Math.max(6, nombre.SVB + 3), SVA: Math.max(4, nombre.SVA + 2), HEMS: Math.max(1, nombre.HEMS + 1) };
      this.unitats = unitatsProperes(this.dades, this.config.lloc, quantes).map((u, i) => ({ ...u, ocupada: i > 0 && rnd() < OCUPACIO }));
    }
    const lliure = id => this.unitats.some(u => u.indicatiu === id && !u.ocupada);
    // Right units: the ones the tutor ticked ("manual", empty = no units), or the nearest per kind
    this.correctes = mode === 'manual' || (!mode && Array.isArray(c.correctes)) ? (c.correctes || []).filter(lliure)
      : this.mesProperes(Object.fromEntries(CATS.map(k => [k, interval[k][0]])));
    // Units chosen by the tutor: exactly the kinds and numbers ticked
    this.interval = mode === 'manual' || (!mode && Array.isArray(c.correctes)) ? Object.fromEntries(Object.entries(this.composicio(this.correctes)).map(([k, n]) => [k, [n, n]])) : interval;
  }

  // Default right answer: the nearest free units of each kind, as many as the response asks (or all that are free)
  mesProperes(nombre) {
    return CATS.flatMap(cat => this.unitats.filter(u => !u.ocupada && u.cat === cat).slice(0, nombre[cat] || 0).map(u => u.indicatiu));
  }

  composicio(ids) {
    const n = { SVA: 0, SVB: 0, HEMS: 0 };
    for (const id of ids || []) { const u = this.unitats.find(x => x.indicatiu === id); if (u) n[u.cat]++; }
    return n;
  }

  ordre({ tipus, config, correctes, pagina }) {
    if (tipus === 'obre' && this.estat === 'preparada') { this.estat = 'oberta'; this.obertaT = Date.now(); }
    else if (tipus === 'resultats' && this.estat === 'oberta') { this.estat = 'resultats'; this.pagina = 0; }
    else if (tipus === 'pagina' && this.estat === 'resultats' && Number.isInteger(pagina)) this.pagina = Math.max(-1, Math.min(30, pagina));
    else if (tipus === 'nova') this.configura(config);
    else if (tipus === 'correctes' && Array.isArray(correctes)) {
      this.correctes = correctes.filter(id => this.unitats.some(u => u.indicatiu === id && !u.ocupada));
    } else return 'Ordre no disponible ara';
    return null;
  }

  segons() { return Math.round((Date.now() - (this.obertaT || Date.now())) / 1000); }

  // Time since the answers opened and, with a limit, the time left (it does not close the answers by itself)
  rellotge() {
    const segons = this.obertaT && this.estat === 'oberta' ? this.segons() : null;
    return { segons, temps: this.temps, queden: this.temps && segons != null ? Math.max(0, this.temps - segons) : null };
  }

  lliures(ids) {
    const lliures = new Set(this.unitats.filter(u => !u.ocupada).map(u => u.indicatiu));
    return [...new Set(ids)].filter(id => lliures.has(id)).slice(0, MAX_UNITATS);
  }

  // The last screen of the case: the answer is complete when it arrives
  darrera() {
    const { fases } = this.config;
    return fases.recursos ? 'recursos' : fases.nivell ? 'nivell' : 'xabcde';
  }

  // A student's answer arrives in steps: the assessment screens (all as "xabcde" item ids), the level and the units,
  // each one only if the case has it
  respon(client, { nom, xabcde, nivell, recursos, activa, equip, accio, pas, hems }) {
    if (!client) return 'Falta el client';
    if (nom) this.noms.set(client, String(nom).slice(0, 24));
    if (this.esc) return this.responEscenari(client, { equip, accio });
    if (this.estat !== 'oberta') return 'Les respostes no estan obertes';
    // The screen a student is on, so the tutor can see where the class is
    if (typeof pas === 'string' && !xabcde && nivell == null && !recursos && !activa) {
      const r = this.respostes.get(client) || { nom: this.noms.get(client) || 'Anònim', xabcde: null, nivell: null, recursos: null };
      r.pas = pas.slice(0, 20);
      this.respostes.set(client, r);
      return null;
    }
    const { fases } = this.config;
    const ambXabcde = FASES_XABCDE.some(f => fases[f]);
    const r = this.respostes.get(client) || { nom: 'Anònim', xabcde: null, nivell: null, recursos: null };
    if (r.fet) return 'Ja has enviat la resposta';
    if (nom) r.nom = String(nom).slice(0, 24);
    // Written options (as the consultor): the answer is the id of one option
    const ambOpcions = this.config.assignacio === 'opcions';
    const opcio = x => (typeof x === 'string' && this.config.opcionsRecurs.some(o => o.id === x) ? x : null);
    if (ambOpcions && activa != null && fases.activacio) {
      const id = opcio(activa);
      r.activacio = !id ? null : r.activacio?.t != null ? { ...r.activacio, opcio: id } : { opcio: id, recursos: [], t: this.segons(), abansValoracio: !r.xabcde };
      activa = null;
    }
    if (Array.isArray(activa) && fases.activacio) {
      const ids = this.lliures(activa);
      // The first activation is the one that counts; later ones only change the units
      r.activacio = r.activacio?.t != null && ids.length ? { ...r.activacio, recursos: ids }
        : ids.length ? { recursos: ids, t: this.segons(), abansValoracio: !r.xabcde } : null;
    }
    if (Array.isArray(xabcde) && ambXabcde) {
      const items = new Map(this.config.xabcde.flatMap(l => l.items).map(it => [it.id, it]));
      const triats = [...new Set(xabcde)];
      const de = seccio => triats.filter(id => items.get(id)?.seccio === seccio);
      // Within budget: a few questions and a single instruction (or none needed)
      r.xabcde = [...(fases.escolta ? [...de('signes'), ...de('noavaluable')] : []), ...(fases.preguntes ? de('anamnesi').slice(0, this.config.preguntes) : []),
        ...(!fases.instruccio ? [] : triats.includes(CAP_MANIOBRA) ? [CAP_MANIOBRA] : de('maniobres').slice(0, this.config.instruccions))];
      if (this.darrera() === 'xabcde') r.fet = true;
    }
    if (nivell != null && fases.nivell) {
      if (ambXabcde && !r.xabcde) return 'Primer acaba la valoració';
      if (![1, 2, 3, 4, 5].includes(Number(nivell))) return 'Nivell desconegut';
      r.nivell = Number(nivell);
      if (this.darrera() === 'nivell') r.fet = true;
    }
    if (recursos && fases.recursos) {
      if (fases.nivell && !r.nivell) return 'Primer tria el nivell';
      if (!fases.nivell && ambXabcde && !r.xabcde) return 'Primer acaba la valoració';
      if (ambOpcions && !opcio(recursos)) return 'Tria una de les opcions';
      if (ambOpcions) r.opcio = opcio(recursos);
      r.recursos = ambOpcions ? [] : this.lliures(Array.isArray(recursos) ? recursos : []);
      if (this.config.tipus === 'uct') r.hems = hems === true;
      r.fet = true;
    }
    if (r.fet) r.temps = this.segons();
    this.respostes.set(client, r);
    return null;
  }

  // Team scenario: joining a team (any time) and changes to the team's shared board (while answers are open)
  responEscenari(client, { equip, accio }) {
    if (equip) {
      if (!this.config.equips.includes(equip)) return 'Equip desconegut';
      this.equipDe.set(client, equip);
      return null;
    }
    const nom = this.equipDe.get(client);
    if (!nom || !this.config.equips.includes(nom)) return 'Tria primer el teu equip';
    if (this.estat !== 'oberta') return 'Les respostes no estan obertes';
    return this.esc.accio(nom, this.membres(nom), { client, nom: this.noms.get(client) || 'Algú' }, accio || {}, this.segons());
  }

  membres(nom) { return [...this.equipDe].filter(([, e]) => e === nom).map(([c]) => c); }

  // The first team to agree gets the speed point
  primerEquip() {
    return [...this.esc.equips.values()].filter(e => e.confirmat != null).sort((a, b) => a.confirmat - b.confirmat)[0]?.nom;
  }

  vistaEquip(nom, resultats) {
    const eq = this.esc.equip(nom);
    return { nom, ...this.esc.decisio(eq, this.noms, this.membres(nom)), ...(resultats ? { puntuacio: this.esc.puntua(eq, this.primerEquip() === nom) } : {}) };
  }

  // Units within the range of each kind: none short (infradotat) or over (sobredotat), and whether they are the nearest
  // Kinds of a student's answer; in the UCT activation the HEMS is the request, not a unit
  composicioDe(unitats, hems) {
    const n = this.composicio(unitats);
    if (this.config.tipus === 'uct') n.HEMS = hems ? 1 : 0;
    return n;
  }

  valoraUnitats(unitats, hems) {
    const meva = this.composicioDe(unitats, hems), avisos = [];
    const uct = this.config.tipus === 'uct';
    let curt = 0, sobra = 0;
    for (const k of CATS) {
      const [min, max] = this.interval[k];
      if (uct && k === 'HEMS') {
        if (meva.HEMS < min) { curt++; avisos.push('Calia sol·licitar el HEMS'); }
        if (meva.HEMS > max) { sobra++; avisos.push('Petició de HEMS no indicada en aquest cas'); }
        continue;
      }
      if (meva[k] < min) { curt++; avisos.push(`Infradotat: ${meva[k]} ${NOM_CAT[k]} (calien ${min === max ? min : `${min}–${max}`})`); }
      if (meva[k] > max) { sobra++; avisos.push(`Sobredotat: ${meva[k]} ${NOM_CAT[k]} (n'hi havia prou amb ${max === min ? max : `${min}–${max}`})`); }
    }
    // Nearest: for each kind, the units sent are the nearest free ones of that kind
    const properes = CATS.every(k => {
      const seves = unitats.map(id => this.unitats.find(u => u.indicatiu === id)).filter(u => u?.cat === k);
      const millors = this.unitats.filter(u => !u.ocupada && u.cat === k).slice(0, seves.length).map(u => u.indicatiu);
      return seves.every(u => millors.includes(u.indicatiu));
    });
    if (!curt && !sobra && !properes) avisos.push('Hi havia unitats del mateix tipus més properes');
    return { punts: curt ? 0 : (sobra ? 1 : 2) + (properes && !sobra ? 1 : 0), avisos, dins: !curt && !sobra };
  }

  // Points, only for the screens of the case: heard and "not assessable" items +1 right / -1 not applicable (never
  // below zero), +1 per key question in the budget, instructions graded (indicated +2, acceptable +1, dangerous -1),
  // 3 for a right level (1 if one off), up to 3 for the units (2 within the range of every kind, 1 if only over it,
  // 0 if short of any; +1 if they are the nearest) and, when the case needs units, +1 for activating them before
  // finishing the assessment
  puntua(r) {
    const { xabcde, nivells, fases, preguntes, instruccions } = this.config;
    const detall = { escolta: 0, preguntes: 0, instruccio: 0, nivell: 0, recursos: 0, deteccio: 0, rapidesa: 0 };
    const avisos = [];
    const items = xabcde.flatMap(l => l.items);
    const marcats = new Set(r.xabcde || []);
    const de = seccions => items.filter(it => seccions.includes(it.seccio));
    const ambOpcions = this.config.assignacio === 'opcions';
    const calRecurs = ambOpcions ? this.config.opcionsRecurs.some(o => o.valoracio === 'optima' && o.id !== 'cap') : CATS.some(k => this.interval[k][0] > 0);
    let recurs = null;
    let maxim = 0;
    if (fases.escolta) {
      detall.escolta = Math.max(0, de(['signes', 'noavaluable']).filter(it => marcats.has(it.id)).reduce((s, it) => s + (it.correcte ? 1 : -1), 0));
      maxim += de(['signes', 'noavaluable']).filter(it => it.correcte).length;
    }
    if (fases.preguntes) {
      detall.preguntes = de(['anamnesi']).filter(it => it.correcte && marcats.has(it.id)).length;
      maxim += Math.min(preguntes, de(['anamnesi']).filter(it => it.correcte).length);
    }
    if (fases.instruccio) {
      const indicades = de(['maniobres']).filter(it => it.valor === 'indicada');
      const triades = de(['maniobres']).filter(it => marcats.has(it.id));
      const maximInstr = indicades.length ? 2 * Math.min(instruccions, indicades.length) : 2;
      // Nothing to do (no instruction indicated) and the student says so: full points
      const suma = !indicades.length && !triades.length && marcats.has(CAP_MANIOBRA) ? 2 : triades.reduce((s, it) => s + (VALORS[it.valor] || 0), 0);
      if (r.xabcde) detall.instruccio = Math.max(0, Math.min(maximInstr, suma));
      for (const it of triades.filter(x => x.valor === 'perillosa')) avisos.push(`Instrucció perillosa: ${it.text}`);
      maxim += maximInstr;
    }
    if (fases.nivell && nivells.length) {
      const dist = r.nivell ? Math.min(...nivells.map(n => Math.abs(n - r.nivell))) : null;
      if (r.nivell) detall.nivell = dist === 0 ? 3 : dist === 1 ? 1 : 0;
      maxim += 3;
    }
    // Without a units screen, the units activated with the bar are the answer
    const unitats = fases.recursos ? r.recursos : fases.activacio ? r.activacio?.recursos || (r.fet ? [] : null) : null;
    if (ambOpcions && (fases.recursos || fases.activacio)) {
      // The option chosen: its grade gives the points (optimal 3 ... dangerous 0) and its feedback
      const o = this.config.opcionsRecurs.find(x => x.id === (fases.recursos ? r.opcio : r.activacio?.opcio));
      if (o) {
        recurs = { id: o.id, text: o.text, valoracio: o.valoracio, feedback: o.feedback };
        detall.recursos = PUNTS[o.valoracio] ?? 0;
        if (o.valoracio === 'perillosa') avisos.push(`Recurs perillós: ${o.text}`);
        else if (o.valoracio === 'suboptima') avisos.push(`Recurs subòptim: ${o.text}`);
      }
      maxim += 3;
    } else if (fases.recursos || fases.activacio) {
      if (unitats) {
        const v = this.valoraUnitats(unitats, r.hems);
        detall.recursos = v.punts;
        avisos.push(...v.avisos);
      }
      maxim += 3;
    }
    if (fases.activacio && calRecurs) {
      if (r.activacio?.abansValoracio) detall.deteccio = 1;
      maxim += 1;
    }
    // UCT activation: deciding within the target time (2), or within twice of it (1)
    if (this.config.tipus === 'uct') {
      const { objectiu } = this.config;
      if (r.fet && r.temps != null) {
        detall.rapidesa = r.temps <= objectiu ? 2 : r.temps <= 2 * objectiu ? 1 : 0;
        if (!detall.rapidesa) avisos.push(`Decisió lenta: ${r.temps} s (objectiu ${objectiu} s)`);
      }
      maxim += 2;
    }
    return { ...detall, punts: Object.values(detall).reduce((a, b) => a + b, 0), maxim, avisos, ...(recurs ? { recurs } : {}) };
  }

  correcte() {
    const n = this.composicio(this.correctes);
    const opcions = this.config.assignacio === 'opcions' ? this.config.opcionsRecurs : null;
    const optimes = opcions?.filter(o => o.valoracio === 'optima').map(o => o.text) || [];
    return { nivell: this.config.nivell, nivells: this.config.nivells, recursos: this.correctes, composicio: n, interval: this.interval,
      text: opcions ? optimes.join(' · o bé · ') || 'Cap opció marcada com a òptima' : textInterval(this.interval), explicacio: this.config.explicacio,
      hems: this.interval.HEMS,
      ...(opcions ? { opcions } : {}) };
  }

  // What a student's phone sees: never the right answers before the results
  vistaAlumne(client) {
    if (this.esc) {
      const resultats = this.estat === 'resultats', meu = this.equipDe.get(client);
      const equip = this.config.equips.includes(meu) ? meu : null;
      return { estat: this.estat, ronda: this.ronda, tipus: 'escenari', titol: this.config.titol, fases: {}, ...this.rellotge(),
        equips: this.config.equips.map(e => ({ nom: e, membres: this.membres(e).length })), equip, ...this.esc.publics(),
        decisio: equip ? { ...this.vistaEquip(equip, resultats), meuAcord: this.esc.equip(equip).acords.has(client) } : null,
        ...(resultats ? { solucio: this.esc.solucio() } : {}) };
    }
    const r = this.respostes.get(client);
    const resultats = this.estat === 'resultats';
    const { tipus, fases, titol, carta, preguntes, instruccions, assignacio } = this.config;
    return {
      // UCT activation: the card arrives when the decision opens, so that the time is the same for everyone
      estat: this.estat, ronda: this.ronda, tipus, fases, titol, carta: tipus === 'uct' && this.estat === 'preparada' ? '' : carta, preguntes, instruccions, assignacio, objectiu: this.config.objectiu, ...this.rellotge(),
      // UCT activation: the place of the incident, for the map
      ...(tipus === 'uct' ? { lloc: { lat: this.config.lloc.lat, lon: this.config.lloc.lon, municipi: this.config.lloc.municipi, zona: this.config.lloc.zona } } : {}),
      // Written options without their grades until the results
      opcionsRecurs: assignacio === 'opcions' ? this.config.opcionsRecurs.map(({ id, text, valoracio, feedback }) => ({ id, text, ...(resultats ? { valoracio, feedback } : {}) })) : [],
      xabcde: this.config.xabcde.map(l => ({ lletra: l.lletra, nom: l.nom,
        items: l.items.map(({ id, seccio, text, correcte, valor }) => ({ id, seccio, text, ...(resultats ? { correcte, valor } : {}) })) })),
      unitats: this.unitats.map(({ indicatiu, tipus: t, cat, base, km, eta, ocupada, lat, lon }) => ({ indicatiu, tipus: t, cat, base, km, eta, ocupada, ...(tipus === 'uct' ? { lat, lon } : {}) })),
      municipi: this.config.lloc.municipi,
      resposta: r ? { xabcde: r.xabcde, nivell: r.nivell, recursos: r.recursos, hems: !!r.hems, temps: r.temps ?? null, opcio: r.opcio || null, activacio: r.activacio || null, fet: !!r.fet } : null,
      ...(resultats ? { correcte: this.correcte(), puntuacio: r ? this.puntua(r) : null } : {}),
    };
  }

  // Tutor and projector: progress, answer distribution and ranking
  vistaTutor() {
    if (this.esc) {
      const resultats = this.estat === 'resultats';
      const equips = this.config.equips.map(e => this.vistaEquip(e, resultats));
      return {
        estat: this.estat, pagina: this.pagina, ronda: this.ronda, numero: this.numero, config: this.config, historia: this.historia.slice(0, 8), ...this.rellotge(),
        correctes: [], correcte: { text: '' }, ...this.esc.publics(), unitats: this.esc.unitats, solucio: this.esc.solucio(), equips,
        progres: { connectats: this.equipDe.size, acabats: equips.filter(e => e.confirmat != null).length, equips: equips.length },
        classificacio: resultats ? equips.map(e => ({ nom: `Equip ${e.nom}`, membres: e.membres.length, temps: e.confirmat, ...e.puntuacio }))
          .filter(e => e.membres).sort((a, b) => b.punts - a.punts || (a.temps ?? 1e9) - (b.temps ?? 1e9)) : [],
      };
    }
    const rs = [...this.respostes.values()];
    const compta = (llista, clau) => llista.reduce((m, x) => { const k = clau(x); if (k != null) m[k] = (m[k] || 0) + 1; return m; }, {});
    const fets = rs.filter(r => r.recursos);
    return {
      estat: this.estat, pagina: this.pagina, ronda: this.ronda, numero: this.numero, config: this.config, unitats: this.unitats, correctes: this.correctes,
      correcte: this.correcte(), historia: this.historia.slice(0, 8), ...this.rellotge(),
      progres: { connectats: rs.length, activats: rs.filter(r => r.activacio).length, xabcde: rs.filter(r => r.xabcde).length,
        nivell: rs.filter(r => r.nivell).length, recursos: fets.length, acabats: rs.filter(r => r.fet).length,
        perPas: rs.filter(r => !r.fet).reduce((m, r) => { const p = r.pas || 'inici'; m[p] = (m[p] || 0) + 1; return m; }, {}) },
      distribucio: {
        xabcde: compta(rs.flatMap(r => r.xabcde || []), id => id),
        nivell: compta(rs, r => r.nivell),
        unitats: compta(fets.flatMap(r => (r.recursos.length ? r.recursos : ['cap'])), x => x),
        composicio: compta(fets, r => textComposicio(this.composicioDe(r.recursos, r.hems))),
        // Which of the answered compositions are within the right range, for the results
        composicioDins: Object.fromEntries(fets.map(r => [textComposicio(this.composicioDe(r.recursos, r.hems)), this.valoraUnitats(r.recursos, r.hems).dins])),
        hems: { si: fets.filter(r => r.hems).length, no: fets.filter(r => !r.hems).length },
        // Written options: how many chose each one (the units screen, or the activation without it)
        opcions: compta(rs, r => (this.config.fases.recursos ? r.opcio : r.activacio?.opcio) || null),
        envien: { si: fets.filter(r => r.recursos.length).length, no: fets.filter(r => !r.recursos.length).length },
        // Seconds from opening the answers (and starting the recording) to the first activation, and to the final answer
        activacio: rs.filter(r => r.activacio).map(r => ({ nom: r.nom, t: r.activacio.t, abansValoracio: r.activacio.abansValoracio })).sort((a, b) => a.t - b.t),
        senseActivacio: rs.filter(r => !r.activacio).length,
        temps: rs.filter(r => r.fet).map(r => ({ nom: r.nom, t: r.temps })).sort((a, b) => a.t - b.t),
      },
      classificacio: this.estat === 'resultats'
        ? rs.map(r => ({ nom: r.nom, activacio: r.activacio?.t ?? null, temps: r.temps ?? null, ...this.puntua(r) })).sort((a, b) => b.punts - a.punts || (a.temps ?? 1e9) - (b.temps ?? 1e9)).slice(0, 15) : [],
    };
  }
}
