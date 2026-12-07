// Right answers of an automatic UCT incident. An incident can have several equivalent answers ("alternatives"),
// e.g. for a level 1: 1 SVAm + 1 SVB, or 1 VIR + 1 SVAi + 1 SVB. Each answer says how many units of each group;
// a group is a kind of unit ("SVA" = any SVA) or a precise type (SVAm, SVAi, VIR). Shared by the game engine
// (server) and the incident editor's preview.

// Groups and the unit types each one takes; precise groups are filled before the generic SVA
export const GRUPS = {
  SVAm: { nom: 'SVAm', tipus: ['SVAm'], max: 6 },
  SVAi: { nom: 'SVAi', tipus: ['SVAi'], max: 6 },
  VIR: { nom: 'VIR', tipus: ['VIR'], max: 6 },
  SVA: { nom: 'SVA (qualsevol)', tipus: ['SVAm', 'SVAi', 'VIR'], max: 6 },
  SVB: { nom: 'SVB', tipus: ['SVB', 'SVB-P'], max: 6 },
  SL: { nom: 'SL', tipus: ['SLS'], max: 3 },
};
const ORDRE_TEXT = ['SVA', 'SVAm', 'VIR', 'SVAi', 'SVB', 'SL'];
export const MAX_ALTERNATIVES = 4;
export const MARGE_ACCEPTABLE = 3;   // minutes: a free unit of the same group this close to a right one is acceptable

const enter = (x, max) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(max, Math.round(Number(x)))) : 0);

// Clean list of answers; an old incident's "nombre" ({SVA, SVB, SL}) is its only answer
export function netejaRespostes(respostes, nombre) {
  const brutes = Array.isArray(respostes) && respostes.length ? respostes : [nombre || {}];
  const vistes = new Set(), netes = [];
  for (const r of brutes.slice(0, MAX_ALTERNATIVES)) {
    const neta = Object.fromEntries(Object.entries(GRUPS).map(([g, d]) => [g, enter(r?.[g], d.max)]).filter(([, n]) => n));
    const clau = JSON.stringify(neta);
    if (!vistes.has(clau)) { vistes.add(clau); netes.push(neta); }
  }
  return netes;
}

// "1 SVAm + 1 SVB", "Cap unitat"
export const textResposta = r => ORDRE_TEXT.filter(g => r[g]).map(g => `${r[g]} ${g}`).join(' + ') || 'Cap unitat';
export const textRespostes = rs => rs.map(textResposta).join(' o bé ');

// Units needed by group kind (SVA, SVB, SL) in the most demanding answer, to know how many to put on the map
export function maximPerCategoria(respostes) {
  const cat = g => (g === 'SVB' ? 'SVB' : g === 'SL' ? 'SL' : 'SVA');
  const m = { SVA: 0, SVB: 0, SL: 0 };
  for (const r of respostes) {
    const n = { SVA: 0, SVB: 0, SL: 0 };
    for (const [g, k] of Object.entries(r)) n[cat(g)] += k;
    for (const k in m) m[k] = Math.max(m[k], n[k]);
  }
  return m;
}

// Right and acceptable units of one answer, given the units on the map (nearest first, with "ocupada").
// With "allibera", random-busy units (not "fixada") are freed when a group has not enough free ones.
export function resol(resposta, unitats, { allibera = false } = {}) {
  const preses = new Set(), grups = [];
  for (const g of Object.keys(GRUPS)) {
    const n = resposta[g] || 0;
    if (!n) continue;
    const del = unitats.filter(u => GRUPS[g].tipus.includes(u.tipus) && !preses.has(u.indicatiu));
    if (allibera) for (const u of del) if (u.ocupada && !u.fixada && del.filter(x => !x.ocupada).length < n) u.ocupada = false;
    const lliures = del.filter(u => !u.ocupada);
    const bones = lliures.slice(0, n);
    bones.forEach(u => preses.add(u.indicatiu));
    const limit = bones.length ? bones[bones.length - 1].eta + MARGE_ACCEPTABLE : -1;
    grups.push({ grup: g, n, correctes: bones.map(u => u.indicatiu), acceptables: lliures.slice(n).filter(u => u.eta <= limit).map(u => u.indicatiu) });
  }
  const correctes = grups.flatMap(x => x.correctes);
  return {
    text: textResposta(resposta), grups, correctes,
    acceptables: [...new Set(grups.flatMap(x => x.acceptables))].filter(id => !correctes.includes(id)),
    possible: grups.every(x => x.correctes.length === x.n),
  };
}
