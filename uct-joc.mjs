// UCT game ("Joc UCT"): the coordination unit's first decision. An incident comes in with the 112 card and the
// municipality; each player sees the real units around it on the map and decides, in a few seconds, which ones to
// activate (none, if no resource is needed) and whether to request the HEMS. Nothing else: no consultoria.
// The tutor launches the incidents one after another, closes each one to show the right answer, and the points add up.
//
// Each incident has its right answer in one of two ways:
//  - auto: how many SVA and SVB; the nearest free ones are right, and other free ones of the same kind a few
//    minutes further are acceptable. Some units are busy at random, so each game is a bit different.
//  - manual: the tutor chooses which units appear and marks each one free, busy, right or acceptable.
import { aleatori, distanciaKm, enServei, tempsArribada, entornDe } from './app/motor.mjs';
import { clauPunt } from './rutes.mjs';
import { GRUPS, netejaRespostes, maximPerCategoria, resol, textRespostes } from './app/respostes-uct.mjs';
export { netejaRespostes, textRespostes };

// Kinds of unit in the UCT game: as in the rest of the game, plus the logistic support units (SL)
export const CATEGORIA_UCT = { SVAm: 'SVA', SVAi: 'SVA', VIR: 'SVA', SVB: 'SVB', 'SVB-P': 'SVB', SLS: 'SL' };

// Bases of the units within reach of a place (to ask the routing engine for their times by road)
export function basesUct(dades, lloc) {
  return [...new Map(dades.unitats.filter(u => CATEGORIA_UCT[u.tipus] && distanciaKm(u.base, lloc) <= 60)
    .map(u => [clauPunt(u.base), { lat: u.base.lat, lon: u.base.lon }])).values()];
}

// Real units around a place, nearest first, a few of each kind; without those off duty at the incident's hour.
// "rutes": minutes by road from each base (Map clauPunt -> minutes, see rutes.mjs); without it, the estimate
export function unitatsUct(dades, lloc, quantes, hora = '', rutes = null) {
  const entorn = lloc.entorn || entornDe(lloc.zona, lloc.municipi, dades.aure.entorn_per_zona).entorn;
  const fora = foraDeServei(dades, hora);
  const totes = dades.unitats.filter(u => CATEGORIA_UCT[u.tipus] && !fora.has(u.indicatiu))
    .map(u => ({ indicatiu: u.indicatiu, tipus: u.tipus, cat: CATEGORIA_UCT[u.tipus], base: u.base.nom, lat: u.base.lat, lon: u.base.lon,
      km: Math.round(distanciaKm(u.base, lloc)), eta: rutes?.get(clauPunt(u.base)) ?? tempsArribada(u.tipus, u.base, lloc, entorn) }))
    .filter(u => u.km <= 60)
    .sort((a, b) => a.eta - b.eta);
  return KINDS.flatMap(k => totes.filter(u => u.cat === k).slice(0, quantes[k] || 0)).sort((a, b) => a.eta - b.eta);
}

// Fields of the incident card with a dropdown each (e.g. type of demand, incident classification): the tutor
// edits their names and options; each incident keeps the option chosen
export const CAMPS_PER_DEFECTE = [
  { id: 'tipus', nom: 'Tipus de demanda', opcions: ['Urgència', 'Emergència', 'Consulta sanitària', 'Transport sanitari', 'Interhospitalari'] },
  { id: 'classificacio', nom: 'Classificació de l\'incident', opcions: ['Inconscient / no respira', 'Dolor toràcic', 'Dificultat respiratòria', 'Trànsit', 'Caiguda / traumatisme', 'Ictus', 'Malaltia', 'Psiquiatria', 'Intoxicació'] },
];

export function netejaCamps(llista) {
  const vistos = new Set();
  return (Array.isArray(llista) ? llista : []).filter(c => String(c?.nom || '').trim()).slice(0, 8).map((c, i) => {
    let id = /^[a-z0-9_]{1,20}$/.test(c.id || '') && !vistos.has(c.id) ? c.id : `camp${i + 1}`;
    while (vistos.has(id)) id += '_';
    vistos.add(id);
    const opcions = [...new Set((Array.isArray(c.opcions) ? c.opcions : []).map(o => String(o ?? '').trim().slice(0, 80)).filter(Boolean))].slice(0, 60);
    return { id, nom: String(c.nom).trim().slice(0, 40), opcions };
  });
}

// Decimal hour of "HH:MM"
const horaDecimal = h => { const [a, b] = h.split(':').map(Number); return a + b / 60; };

// Requests besides the units, one button each (as the HEMS): for each incident, needed, not needed or optional.
// The tutor edits the list (name, icon, shortcut key)
export const PETICIO = { no: 'No cal', si: 'Cal', opcional: 'Opcional' };
export const PETICIONS_PER_DEFECTE = [
  { id: 'hems', nom: 'HEMS', icona: '🚁', tecla: 'h' },
  { id: 'risc', nom: 'Risc afegit', icona: '⚠️', tecla: 'r' },
  { id: 'uis', nom: 'Activació UIS', icona: '🚒', tecla: 'u' },
  { id: 'ap', nom: 'Activació AP', icona: '🩺', tecla: 'a' },
  { id: 'mossos', nom: 'Trucada a Mossos', icona: '🚓', tecla: 'm' },
  { id: 'bombers', nom: 'Trucada a Bombers', icona: '🔥', tecla: 'b' },
  // Only with an added risk: the button works once "Risc afegit" is pressed
  { id: 'trobada', nom: 'Generar punt de trobada', icona: '📍', tecla: 't', depen: 'risc' },
];
export const MAX_PETICIONS = 10;
export function netejaPeticions(llista) {
  const vistos = new Set(), tecles = new Set();
  const netes = (Array.isArray(llista) ? llista : []).filter(p => String(p?.nom || '').trim()).slice(0, MAX_PETICIONS).map((p, i) => {
    let id = /^[a-z0-9_]{1,20}$/.test(p.id || '') && !vistos.has(p.id) ? p.id : `peticio${i + 1}`;
    while (vistos.has(id)) id += '_';
    vistos.add(id);
    const tecla = /^[a-z]$/i.test(p.tecla || '') && !tecles.has(p.tecla.toLowerCase()) ? p.tecla.toLowerCase() : '';
    if (tecla) tecles.add(tecla);
    return { id, nom: String(p.nom).trim().slice(0, 30), icona: [...String(p.icona || '').trim()].slice(0, 2).join(''), tecla, depen: String(p.depen || '') };
  });
  // "depen": another button that has to be pressed first (e.g. the meeting point, only with an added risk)
  for (const p of netes) {
    const pare = netes.find(x => x.id === p.depen && x.id !== p.id && !x.depen);
    if (pare) p.depen = pare.id; else delete p.depen;
  }
  return netes;
}
export const ESTATS = ['lliure', 'ocupada', 'correcta', 'acceptable'];
export const PUNTS = { unitats: 6, peticio: 1, rapidesa: 2 };
const KINDS = ['SVA', 'SVB', 'SL'];
const OCUPACIO = 0.2;
const MAX_JUGADORS = 200;

const text = (s, n) => String(s ?? '').trim().slice(0, n);
const limita = (x, min, max, perDefecte) => (Number.isFinite(Number(x)) && x !== '' && x != null ? Math.max(min, Math.min(max, Math.round(Number(x)))) : perDefecte);

// Incident as saved in the library: only known fields, within limits
export function netejaIncident(c = {}) {
  const l = c.lloc;
  const lloc = l && Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lon))
    ? { municipi: text(l.municipi, 80), zona: text(l.zona, 80), lat: Number(l.lat), lon: Number(l.lon) } : null;
  const manual = c.mode === 'manual';
  return {
    id: /^[a-z0-9-]{3,60}$/.test(c.id || '') ? c.id : null,
    titol: text(c.titol, 80), lloc, carta: text(c.carta, 1000),
    adreca: text(c.adreca, 120),
    hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(c.hora || '') ? c.hora : '',
    camps: c.camps && typeof c.camps === 'object' ? Object.fromEntries(Object.entries(c.camps).filter(([k, v]) => /^[a-z0-9_]{1,20}$/.test(k) && typeof v === 'string' && v.trim()).slice(0, 8).map(([k, v]) => [k, v.trim().slice(0, 80)])) : {},
    objectiu: limita(c.objectiu, 5, 300, 20),
    // What each request should be (an old "hems" field counts as the HEMS request)
    peticions: Object.fromEntries(Object.entries({ ...(Object.hasOwn(PETICIO, c.hems) ? { hems: c.hems } : {}), ...(c.peticions && typeof c.peticions === 'object' ? c.peticions : {}) })
      .filter(([k, v]) => /^[a-z0-9_]{1,20}$/.test(k) && Object.hasOwn(PETICIO, v) && v !== 'no').slice(0, MAX_PETICIONS)),
    mode: manual ? 'manual' : 'auto',
    // Automatic: one or more equivalent answers (e.g. 1 SVAm + 1 SVB, or 1 VIR + 1 SVAi + 1 SVB)
    respostes: netejaRespostes(c.respostes, c.nombre),
    unitats: manual && Array.isArray(c.unitats)
      ? c.unitats.filter(u => u && /^[\w-]{1,30}$/.test(u.indicatiu) && ESTATS.includes(u.estat)).slice(0, 40).map(u => ({ indicatiu: u.indicatiu, estat: u.estat })) : [],
    // Automatic answer: units the tutor sets busy or free (the rest busy at random, unless "atzar" is off)
    estats: !manual && c.estats && typeof c.estats === 'object'
      ? Object.fromEntries(Object.entries(c.estats).filter(([k, v]) => /^[\w-]{1,30}$/.test(k) && ['lliure', 'ocupada'].includes(v)).slice(0, 60)) : {},
    atzar: manual ? false : c.atzar !== false,
    explicacio: text(c.explicacio, 800),
    perfils: Array.isArray(c.perfils) ? [...new Set(c.perfils.map(p => text(p, 30)).filter(Boolean))].slice(0, 8) : [],
  };
}

// "1 SVA + 1 SVB", "Cap unitat"
export function textUnitats(unitats, ids) {
  const n = Object.fromEntries(KINDS.map(k => [k, ids.filter(id => unitats.find(u => u.indicatiu === id)?.cat === k).length]));
  const parts = KINDS.filter(k => n[k]).map(k => `${n[k]} ${k}`);
  return parts.length ? parts.join(' + ') : 'Cap unitat';
}

// Units off duty at a given hour ("HH:MM"; none if no hour)
export function foraDeServei(dades, hora) {
  if (!hora) return new Set();
  const h = horaDecimal(hora);
  return new Set(dades.unitats.filter(u => !enServei(u.horari, h)).map(u => u.indicatiu));
}

export class PartidaUct {
  constructor(incidents, dades, { llavor = Date.now(), ara = () => Date.now(), camps = CAMPS_PER_DEFECTE, peticions = PETICIONS_PER_DEFECTE, rutes = new Map() } = {}) {
    this.rutes = rutes;             // incident point (clauPunt) -> minutes by road from each base, computed beforehand
    this.camps = netejaCamps(camps);
    this.peticions = netejaPeticions(peticions);
    this.incidents = (incidents || []).map(netejaIncident).filter(c => c.lloc && c.carta).slice(0, 40);
    this.dades = dades;
    this.rnd = aleatori(llavor);
    this.ara = ara;
    this.index = -1;
    this.estat = 'espera';          // espera → oberta → resultats → oberta ... → final
    this.jugadors = new Map();      // client → { nom, punts, temps, historial }
    this.respostes = new Map();     // client → { recursos, peticions, temps } for the incident on
    this.puntuacions = new Map();   // client → score of the incident just closed
    this.actual = null;
  }

  entra(client, nom) {
    if (!client) return 'Falta el client';
    if (this.jugadors.has(client)) { if (nom) this.jugadors.get(client).nom = text(nom, 30); return null; }
    if (!text(nom, 30)) return 'Escriu el teu nom';
    if (this.jugadors.size >= MAX_JUGADORS) return 'La partida és plena';
    this.jugadors.set(client, { nom: text(nom, 30), punts: 0, temps: 0, historial: [] });
    return null;
  }

  // The units of an incident, busy or free, with the right and acceptable ones
  prepara(cas) {
    let unitats, solucions;
    if (cas.mode === 'manual') {
      const estat = new Map(cas.unitats.map(u => [u.indicatiu, u.estat]));
      unitats = unitatsUct(this.dades, cas.lloc, { SVB: 99, SVA: 99, SL: 99 }, '', this.rutes.get(clauPunt(cas.lloc))).filter(u => estat.has(u.indicatiu))
        .map(u => ({ ...u, ocupada: estat.get(u.indicatiu) === 'ocupada' }));
      const de = e => unitats.filter(u => estat.get(u.indicatiu) === e).map(u => u.indicatiu);
      const correctes = de('correcta'), acceptables = de('acceptable');
      const cat = id => unitats.find(u => u.indicatiu === id).cat;
      // One answer, by kind: as many of each kind as the tutor marked right
      solucions = [{ text: textUnitats(unitats, correctes), correctes, acceptables, possible: true,
        grups: KINDS.map(k => ({ grup: k, n: correctes.filter(id => cat(id) === k).length, correctes: correctes.filter(id => cat(id) === k), acceptables: acceptables.filter(id => cat(id) === k) })).filter(g => g.n) }];
    } else {
      const m = maximPerCategoria(cas.respostes);
      // At the incident's hour, units off duty are not on the map
      unitats = unitatsUct(this.dades, cas.lloc, { SVB: Math.max(8, m.SVB + 5), SVA: Math.max(10, m.SVA + 6), SL: Math.max(2, m.SL + 1) }, cas.hora, this.rutes.get(clauPunt(cas.lloc)))
        .map(u => {
          const fixat = cas.estats[u.indicatiu], atzar = this.rnd() < OCUPACIO;
          return { ...u, ocupada: fixat ? fixat === 'ocupada' : cas.atzar && atzar, fixada: !!fixat };
        });
      // Never so many busy that an answer is impossible (only those busy at random: what the tutor set stays)
      for (const r of cas.respostes) resol(r, unitats, { allibera: true });
      solucions = cas.respostes.map(r => resol(r, unitats));
      // An alternative impossible here (e.g. no SVAi near, or the tutor set it busy) does not count, unless none is possible
      if (solucions.some(s => s.possible)) solucions = solucions.filter(s => s.possible);
    }
    const correctes = [...new Set(solucions.flatMap(s => s.correctes))];
    const acceptables = [...new Set(solucions.flatMap(s => s.acceptables))].filter(id => !correctes.includes(id));
    const hospitals = (this.dades.centres || []).filter(h => h.tipus === 'HOSPITAL' && distanciaKm(h, cas.lloc) <= 40)
      .sort((a, b) => distanciaKm(a, cas.lloc) - distanciaKm(b, cas.lloc)).slice(0, 8).map(h => ({ nom: h.nom, lat: h.lat, lon: h.lon }));
    return { ...cas, unitats, solucions, correctes, acceptables, hospitals };
  }

  segons() {
    if (this.estat !== 'oberta') return this.durada ?? null;
    return Math.max(0, Math.round((this.ara() - this.inici) / 1000));
  }

  ordre({ tipus } = {}) {
    if (tipus === 'seguent') {
      if (this.estat === 'oberta') return 'Primer tanqueu l\'incident que hi ha obert';
      if (this.index + 1 >= this.incidents.length) return 'No queden més incidents';
      this.index++;
      this.actual = this.prepara(this.incidents[this.index]);
      this.respostes.clear();
      this.puntuacions.clear();
      this.durada = null;
      this.inici = this.ara();
      this.estat = 'oberta';
      return null;
    }
    if (tipus === 'tanca') {
      if (this.estat !== 'oberta') return 'No hi ha cap incident obert';
      this.tanca();
      return null;
    }
    if (tipus === 'final') {
      if (this.estat === 'oberta') this.tanca();
      this.estat = 'final';
      return null;
    }
    return 'Ordre desconeguda';
  }

  // Closes the incident: scores everyone (no decision = 0 points and the slowest time) and adds them up
  tanca() {
    this.durada = this.segons();
    this.estat = 'resultats';
    for (const [client, j] of this.jugadors) {
      const r = this.respostes.get(client);
      const p = this.puntua(r);
      this.puntuacions.set(client, p);
      j.punts += p.punts;
      j.temps += r ? r.temps : Math.max(this.durada, 2 * this.actual.objectiu);
      j.historial.push({ incident: this.index, punts: p.punts, temps: r?.temps ?? null });
    }
  }

  respon(client, { nom, recursos, peticions, hems } = {}) {
    if (this.estat !== 'oberta') return 'Ara no hi ha cap incident per decidir';
    const error = this.entra(client, nom);
    if (error) return error;
    if (this.respostes.has(client)) return 'Ja has decidit aquest incident';
    const lliures = new Set(this.actual.unitats.filter(u => !u.ocupada).map(u => u.indicatiu));
    const triades = [...new Set(Array.isArray(recursos) ? recursos : [])].filter(id => lliures.has(id)).slice(0, 12);
    const demanades = new Set([...(Array.isArray(peticions) ? peticions : []), ...(hems === true ? ['hems'] : [])]);
    // A button that depends on another one only counts if that one was pressed too
    const ids = this.peticions.filter(p => demanades.has(p.id) && (!p.depen || demanades.has(p.depen))).map(p => p.id);
    this.respostes.set(client, { recursos: triades, peticions: ids, temps: this.segons() });
    // Everybody has decided: no need to wait for the tutor
    if ([...this.jugadors.keys()].every(c => this.respostes.has(c))) this.tanca();
    return null;
  }

  // Units chosen against one right answer: each group takes the chosen units of its types (right or acceptable
  // ones first, then any other, which is too far); what is left over is extra
  puntuaUnitats(sol, recursos, unitat) {
    const avisos = [], usades = new Set();
    let calen = 0, bones = 0;
    for (const g of sol.grups) {
      calen += g.n;
      const valides = new Set([...g.correctes, ...g.acceptables]);
      const del = recursos.filter(id => !usades.has(id) && (GRUPS[g.grup]?.tipus.includes(unitat(id)?.tipus) || unitat(id)?.cat === g.grup));
      const encert = del.filter(id => valides.has(id)).slice(0, g.n);
      const lluny = del.filter(id => !valides.has(id)).slice(0, g.n - encert.length);
      [...encert, ...lluny].forEach(id => usades.add(id));
      bones += encert.length;
      const falten = g.n - encert.length - lluny.length;
      if (falten > 0) avisos.push(`Falta ${falten} ${g.grup}`);
      // Chose a unit further away while a nearer right one was free
      const oblidades = g.correctes.filter(id => !recursos.includes(id));
      lluny.forEach((id, i) => {
        const a = unitat(id), b = unitat(oblidades[i]);
        if (b) avisos.push(`${a.indicatiu} (${a.eta}') en lloc de ${b.indicatiu} (${b.eta}'), que era més a prop`);
      });
    }
    const sobren = recursos.filter(id => !usades.has(id));
    if (!calen) {
      if (recursos.length) avisos.push('No calia activar cap unitat');
      return { unitats: Math.max(0, PUNTS.unitats - 2 * recursos.length), avisos };
    }
    for (const k of KINDS) {
      const n = sobren.filter(id => unitat(id)?.cat === k).length;
      if (n) avisos.push(`${n} ${k} de més`);
    }
    return { unitats: Math.max(0, Math.round((PUNTS.unitats * bones) / calen) - 2 * sobren.length), avisos };
  }

  // Points of a decision: units 6, each request 1 (HEMS, added risk...), speed 2; with what to review
  puntua(r, inc = this.actual) {
    const maxim = PUNTS.unitats + PUNTS.peticio * this.peticions.length + PUNTS.rapidesa;
    if (!r) return { punts: 0, unitats: 0, peticions: 0, rapidesa: 0, maxim, avisos: ['No has decidit a temps'] };
    // Units: scored against each right answer; the best one counts
    const unitat = id => inc.unitats.find(u => u.indicatiu === id);
    const millor = inc.solucions.map((sol, i) => ({ i, ...this.puntuaUnitats(sol, r.recursos, unitat) }))
      .sort((a, b) => b.unitats - a.unitats || a.avisos.length - b.avisos.length)[0];
    const avisos = [...millor.avisos], unitats = millor.unitats;
    let peticions = 0;
    for (const p of this.peticions) {
      const estat = inc.peticions[p.id] || 'no', demanada = r.peticions.includes(p.id);
      if (estat === 'opcional' || demanada === (estat === 'si')) peticions += PUNTS.peticio;
      else avisos.push(estat === 'si' ? `Calia: ${p.nom}` : `No calia: ${p.nom}`);
    }
    const rapidesa = r.temps <= inc.objectiu ? PUNTS.rapidesa : r.temps <= 2 * inc.objectiu ? 1 : 0;
    if (rapidesa < PUNTS.rapidesa) avisos.push(`Decisió en ${r.temps} s (objectiu ${inc.objectiu} s)`);
    return { punts: unitats + peticions + rapidesa, unitats, alternativa: millor.i, peticions, maximPeticions: PUNTS.peticio * this.peticions.length, rapidesa, maxim, avisos };
  }

  classificacio() {
    return [...this.jugadors.entries()].map(([client, j]) => ({ client, nom: j.nom, punts: j.punts, temps: j.temps, darrer: this.puntuacions.get(client)?.punts ?? null }))
      .sort((a, b) => b.punts - a.punts || a.temps - b.temps);
  }

  // The incident as players see it; the right answer only once it is closed
  incident(ambSolucio) {
    const c = this.actual;
    if (!c) return null;
    return {
      numero: this.index + 1, total: this.incidents.length, titol: c.titol, lloc: c.lloc, carta: c.carta, objectiu: c.objectiu, hospitals: c.hospitals, hora: c.hora, adreca: c.adreca,
      // Card fields in the order the tutor set them, only those with a value
      camps: this.camps.filter(k => c.camps[k.id]).map(k => ({ nom: k.nom, valor: c.camps[k.id] })),
      peticions: this.peticions,
      unitats: c.unitats.map(({ indicatiu, tipus, cat, base, lat, lon, km, eta, ocupada }) => ({ indicatiu, tipus, cat, base, lat, lon, km, eta, ocupada })),
      ...(ambSolucio ? { solucio: { correctes: c.correctes, acceptables: c.acceptables, text: c.solucions.map(x => x.text).join(' o bé '), explicacio: c.explicacio,
        alternatives: c.solucions.map(x => ({ text: x.text, correctes: x.correctes })),
        peticions: this.peticions.map(p => ({ id: p.id, estat: c.peticions[p.id] || 'no' })) } } : {}),
    };
  }

  vistaAlumne(client) {
    const j = this.jugadors.get(client);
    const classificacio = this.classificacio();
    const posicio = classificacio.findIndex(x => x.client === client) + 1;
    const r = this.respostes.get(client);
    const obert = ['oberta', 'resultats'].includes(this.estat);
    return {
      estat: this.estat, segons: this.segons(), jugadors: this.jugadors.size, decidits: this.respostes.size,
      jo: j ? { nom: j.nom, punts: j.punts, posicio } : null,
      incident: obert ? this.incident(this.estat === 'resultats') : null,
      resposta: r ? { recursos: r.recursos, peticions: r.peticions, temps: r.temps } : null,
      puntuacio: this.estat === 'resultats' ? this.puntuacions.get(client) || null : null,
      podi: this.estat === 'final' ? classificacio.slice(0, 3).map(({ nom, punts }) => ({ nom, punts })) : null,
    };
  }

  vistaTutor() {
    const fets = [...this.respostes.values()];
    const compta = {};
    for (const r of fets) for (const id of r.recursos.length ? r.recursos : ['cap']) compta[id] = (compta[id] || 0) + 1;
    return {
      estat: this.estat, index: this.index, segons: this.segons(),
      incidents: this.incidents.map(c => ({ titol: c.titol, municipi: c.lloc.municipi })),
      incident: this.incident(true),
      jugadors: [...this.jugadors.entries()].map(([client, j]) => ({ nom: j.nom, decidit: this.respostes.has(client) })),
      decidits: fets.length,
      distribucio: this.estat === 'oberta' ? null : {
        unitats: compta,
        peticions: Object.fromEntries(this.peticions.map(p => [p.id, fets.filter(r => r.peticions.includes(p.id)).length])),
        temps: fets.map(r => r.temps).sort((a, b) => a - b),
        encerts: [...this.puntuacions.values()].filter(p => p.unitats === PUNTS.unitats).length,
      },
      classificacio: this.classificacio().map(({ client, ...x }) => x),
    };
  }
}
