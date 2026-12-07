// UCT game ("Joc UCT"): the coordination unit's first decision. An incident comes in with the 112 card and the
// municipality; each player sees the real units around it on the map and decides, in a few seconds, which ones to
// activate (none, if no resource is needed) and whether to request the HEMS. Nothing else: no consultoria.
// The tutor launches the incidents one after another, closes each one to show the right answer, and the points add up.
//
// Each incident has its right answer in one of two ways:
//  - auto: how many SVA and SVB; the nearest free ones are right, and other free ones of the same kind a few
//    minutes further are acceptable. Some units are busy at random, so each game is a bit different.
//  - manual: the tutor chooses which units appear and marks each one free, busy, right or acceptable.
import { unitatsProperes } from './aula.mjs';
import { aleatori, distanciaKm } from './app/motor.mjs';

export const HEMS = { no: 'No cal', si: 'Cal demanar-lo', opcional: 'Opcional' };
export const ESTATS = ['lliure', 'ocupada', 'correcta', 'acceptable'];
export const PUNTS = { unitats: 6, hems: 2, rapidesa: 2 };
const KINDS = ['SVA', 'SVB'];
const OCUPACIO = 0.2;
const MARGE_ACCEPTABLE = 3;   // minutes: a free unit of the same kind this close to a right one is acceptable (auto)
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
    objectiu: limita(c.objectiu, 5, 300, 20),
    hems: Object.hasOwn(HEMS, c.hems) ? c.hems : 'no',
    mode: manual ? 'manual' : 'auto',
    nombre: { SVA: limita(c.nombre?.SVA, 0, 6, 0), SVB: limita(c.nombre?.SVB, 0, 6, 0) },
    unitats: manual && Array.isArray(c.unitats)
      ? c.unitats.filter(u => u && /^[\w-]{1,30}$/.test(u.indicatiu) && ESTATS.includes(u.estat)).slice(0, 40).map(u => ({ indicatiu: u.indicatiu, estat: u.estat })) : [],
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

export class PartidaUct {
  constructor(incidents, dades, { llavor = Date.now(), ara = () => Date.now() } = {}) {
    this.incidents = (incidents || []).map(netejaIncident).filter(c => c.lloc && c.carta).slice(0, 40);
    this.dades = dades;
    this.rnd = aleatori(llavor);
    this.ara = ara;
    this.index = -1;
    this.estat = 'espera';          // espera → oberta → resultats → oberta ... → final
    this.jugadors = new Map();      // client → { nom, punts, temps, historial }
    this.respostes = new Map();     // client → { recursos, hems, temps } for the incident on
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
    let unitats, correctes, acceptables;
    if (cas.mode === 'manual') {
      const estat = new Map(cas.unitats.map(u => [u.indicatiu, u.estat]));
      unitats = unitatsProperes(this.dades, cas.lloc, { SVB: 99, SVA: 99, HEMS: 0 }).filter(u => estat.has(u.indicatiu))
        .map(u => ({ ...u, ocupada: estat.get(u.indicatiu) === 'ocupada' }));
      correctes = unitats.filter(u => estat.get(u.indicatiu) === 'correcta').map(u => u.indicatiu);
      acceptables = unitats.filter(u => estat.get(u.indicatiu) === 'acceptable').map(u => u.indicatiu);
    } else {
      const n = cas.nombre;
      unitats = unitatsProperes(this.dades, cas.lloc, { SVB: Math.max(8, n.SVB + 5), SVA: Math.max(5, n.SVA + 3), HEMS: 0 })
        .map(u => ({ ...u, ocupada: this.rnd() < OCUPACIO }));
      correctes = []; acceptables = [];
      for (const k of KINDS) {
        const del = unitats.filter(u => u.cat === k);
        // Never so many busy that the right answer is impossible
        for (const u of del) if (del.filter(x => !x.ocupada).length < n[k]) u.ocupada = false;
        const lliures = del.filter(u => !u.ocupada);
        const bones = lliures.slice(0, n[k]);
        correctes.push(...bones.map(u => u.indicatiu));
        const limit = bones.length ? bones[bones.length - 1].eta + MARGE_ACCEPTABLE : -1;
        acceptables.push(...lliures.slice(n[k]).filter(u => u.eta <= limit).map(u => u.indicatiu));
      }
    }
    const hospitals = (this.dades.centres || []).filter(h => h.tipus === 'HOSPITAL' && distanciaKm(h, cas.lloc) <= 40)
      .sort((a, b) => distanciaKm(a, cas.lloc) - distanciaKm(b, cas.lloc)).slice(0, 8).map(h => ({ nom: h.nom, lat: h.lat, lon: h.lon }));
    return { ...cas, unitats, correctes, acceptables, hospitals };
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

  respon(client, { nom, recursos, hems } = {}) {
    if (this.estat !== 'oberta') return 'Ara no hi ha cap incident per decidir';
    const error = this.entra(client, nom);
    if (error) return error;
    if (this.respostes.has(client)) return 'Ja has decidit aquest incident';
    const lliures = new Set(this.actual.unitats.filter(u => !u.ocupada).map(u => u.indicatiu));
    const triades = [...new Set(Array.isArray(recursos) ? recursos : [])].filter(id => lliures.has(id)).slice(0, 12);
    this.respostes.set(client, { recursos: triades, hems: hems === true, temps: this.segons() });
    // Everybody has decided: no need to wait for the tutor
    if ([...this.jugadors.keys()].every(c => this.respostes.has(c))) this.tanca();
    return null;
  }

  // Points of a decision: units 6, HEMS request 2, speed 2; with what to review
  puntua(r, inc = this.actual) {
    const maxim = PUNTS.unitats + PUNTS.hems + PUNTS.rapidesa;
    if (!r) return { punts: 0, unitats: 0, hems: 0, rapidesa: 0, maxim, avisos: ['No has decidit a temps'] };
    const avisos = [];
    const unitat = id => inc.unitats.find(u => u.indicatiu === id);
    const valides = new Set([...inc.correctes, ...inc.acceptables]);
    let calen = 0, bones = 0, sobren = 0;
    for (const k of KINDS) {
      const correctes = inc.correctes.filter(id => unitat(id)?.cat === k);
      const triades = r.recursos.filter(id => unitat(id)?.cat === k);
      calen += correctes.length;
      bones += Math.min(correctes.length, triades.filter(id => valides.has(id)).length);
      const sobra = Math.max(0, triades.length - correctes.length);
      sobren += sobra;
      if (triades.length < correctes.length) avisos.push(`Falta ${correctes.length - triades.length} ${k}`);
      if (sobra && correctes.length) avisos.push(`${sobra} ${k} de més`);
      // Chose a unit further away while a nearer right one was free
      const lluny = triades.filter(id => !valides.has(id));
      const oblidades = correctes.filter(id => !r.recursos.includes(id));
      lluny.slice(0, oblidades.length).forEach((id, i) => {
        const a = unitat(id), b = unitat(oblidades[i]);
        avisos.push(`${a.indicatiu} (${a.eta}') en lloc de ${b.indicatiu} (${b.eta}'), que era més a prop`);
      });
    }
    let unitats;
    if (calen) unitats = Math.max(0, Math.round((PUNTS.unitats * bones) / calen) - 2 * sobren);
    else {
      unitats = Math.max(0, PUNTS.unitats - 2 * r.recursos.length);
      if (r.recursos.length) avisos.push('No calia activar cap unitat');
    }
    const cal = inc.hems === 'si';
    const hems = inc.hems === 'opcional' || r.hems === cal ? PUNTS.hems : 0;
    if (!hems) avisos.push(cal ? 'Calia demanar el HEMS' : 'No calia demanar el HEMS');
    const rapidesa = r.temps <= inc.objectiu ? PUNTS.rapidesa : r.temps <= 2 * inc.objectiu ? 1 : 0;
    if (rapidesa < PUNTS.rapidesa) avisos.push(`Decisió en ${r.temps} s (objectiu ${inc.objectiu} s)`);
    return { punts: unitats + hems + rapidesa, unitats, hems, rapidesa, maxim, avisos };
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
      numero: this.index + 1, total: this.incidents.length, titol: c.titol, lloc: c.lloc, carta: c.carta, objectiu: c.objectiu, hospitals: c.hospitals,
      unitats: c.unitats.map(({ indicatiu, tipus, cat, base, lat, lon, km, eta, ocupada }) => ({ indicatiu, tipus, cat, base, lat, lon, km, eta, ocupada })),
      ...(ambSolucio ? { solucio: { correctes: c.correctes, acceptables: c.acceptables, text: textUnitats(c.unitats, c.correctes), hems: c.hems, explicacio: c.explicacio } } : {}),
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
      resposta: r ? { recursos: r.recursos, hems: r.hems, temps: r.temps } : null,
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
        hems: { si: fets.filter(r => r.hems).length, no: fets.filter(r => !r.hems).length },
        temps: fets.map(r => r.temps).sort((a, b) => a - b),
        encerts: [...this.puntuacions.values()].filter(p => p.unitats === PUNTS.unitats).length,
      },
      classificacio: this.classificacio().map(({ client, ...x }) => x),
    };
  }
}
