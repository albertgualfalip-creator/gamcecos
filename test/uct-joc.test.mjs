import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PartidaUct, netejaIncident, netejaPeticions } from '../uct-joc.mjs';

const d = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const dades = { unitats: d('data/unitats.json'), aure: d('data/resposta_aure.json'), centres: d('data/centres.json') };
const lloc = { municipi: 'Manresa', zona: 'Catalunya Central', lat: 41.7251, lon: 1.8266 };
const aturada = { titol: 'Aturada al carrer', lloc, carta: 'HOME INCONSCIENT AL CARRER, NO RESPIRA', objectiu: 20, nombre: { SVA: 1, SVB: 1 }, hems: 'no' };
const caiguda = { titol: 'Caiguda sense ferides', lloc, carta: 'DONA DE 80 ANYS, CAIGUDA A CASA, ES VA AIXECAR SOLA, NO TÉ DOLOR', objectiu: 15, hems: 'no' };

function partida(incidents) {
  let t = 0;
  const p = new PartidaUct(incidents, dades, { llavor: 4, ara: () => t });
  return { p, passa: s => { t += s * 1000; } };
}

test('joc UCT: el tutor llança l\'incident, els jugadors trien unitats i es puntua unitats, HEMS i rapidesa', () => {
  const { p, passa } = partida([aturada, caiguda]);
  assert.equal(p.entra('a', 'Anna'), null);
  assert.equal(p.entra('b', 'Biel'), null);
  assert.equal(p.entra('c', 'Carla'), null);
  assert.match(p.respon('a', { recursos: [] }), /no hi ha cap incident/);
  assert.equal(p.ordre({ tipus: 'seguent' }), null);
  // The players never see the right answer while deciding
  const v = p.vistaAlumne('a');
  assert.equal(v.incident.carta, aturada.carta);
  assert.ok(!('solucio' in v.incident));
  assert.ok(v.incident.unitats.every(u => Number.isFinite(u.lat) && Number.isFinite(u.eta)));
  assert.ok(v.incident.hospitals.length > 0);
  const inc = p.actual;
  assert.equal(inc.correctes.length, 2);
  const lluny = inc.unitats.filter(u => u.cat === 'SVB' && !u.ocupada && !inc.correctes.includes(u.indicatiu) && !inc.acceptables.includes(u.indicatiu)).pop();
  passa(8);
  assert.equal(p.respon('a', { recursos: inc.correctes, hems: false }), null);
  assert.match(p.respon('a', { recursos: [] }), /Ja has decidit/);
  passa(20);
  // Biel: the SVA right but a far SVB, and the HEMS when it was not needed; slow (28 s, objective 20)
  p.respon('b', { recursos: [inc.correctes.find(id => inc.unitats.find(u => u.indicatiu === id).cat === 'SVA'), lluny.indicatiu], hems: true });
  assert.equal(p.estat, 'oberta');
  // Carla does not decide; the tutor closes
  assert.equal(p.ordre({ tipus: 'tanca' }), null);
  const pa = p.puntuacions.get('a'), pb = p.puntuacions.get('b'), pc = p.puntuacions.get('c');
  assert.deepEqual([pa.punts, pa.unitats, pa.peticions, pa.rapidesa, pa.maxim], [15, 6, 7, 2, 15]);
  assert.deepEqual([pb.unitats, pb.peticions, pb.rapidesa], [3, 6, 1]);
  assert.ok(pb.avisos.includes('No calia: HEMS'));
  assert.ok(pb.avisos.some(x => x.includes(lluny.indicatiu) && /més a prop/.test(x)));
  assert.equal(pc.punts, 0);
  const t = p.vistaTutor();
  assert.deepEqual(t.classificacio.map(x => x.nom), ['Anna', 'Biel', 'Carla']);
  assert.deepEqual(t.distribucio.peticions, { hems: 1, risc: 0, uis: 0, ap: 0, mossos: 0, bombers: 0, trobada: 0 });
  assert.equal(t.distribucio.encerts, 1);
  assert.equal(p.vistaAlumne('a').incident.solucio.text, '1 SVA + 1 SVB');
  // Second incident: no unit needed. Everybody decides, so it closes by itself
  p.ordre({ tipus: 'seguent' });
  passa(5);
  for (const c of ['a', 'b']) p.respon(c, { recursos: [] });
  p.respon('c', { recursos: [p.actual.unitats.find(u => !u.ocupada).indicatiu] });
  assert.equal(p.estat, 'resultats');
  assert.equal(p.puntuacions.get('a').punts, 15);
  assert.ok(p.puntuacions.get('c').avisos.includes('No calia activar cap unitat'));
  assert.match(p.ordre({ tipus: 'seguent' }), /No queden/);
  p.ordre({ tipus: 'final' });
  assert.deepEqual(p.vistaAlumne('b').podi.map(x => x.nom), ['Anna', 'Biel', 'Carla']);
});

test('joc UCT: el tutor pot triar les unitats, les ocupades, les correctes i les acceptables', () => {
  const cas = netejaIncident({ ...aturada, mode: 'manual', hems: 'si', unitats: [
    { indicatiu: 'C205', estat: 'ocupada' }, { indicatiu: 'C215', estat: 'correcta' }, { indicatiu: 'C300', estat: 'acceptable' },
    { indicatiu: 'C451', estat: 'correcta' }, { indicatiu: 'C453', estat: 'lliure' }, { indicatiu: 'X', estat: 'rar' }] });
  assert.equal(cas.unitats.length, 5);
  const { p } = partida([cas]);
  p.entra('a', 'Anna'); p.entra('b', 'Biel');
  p.ordre({ tipus: 'seguent' });
  assert.deepEqual(p.actual.unitats.filter(u => u.ocupada).map(u => u.indicatiu), ['C205']);
  // A busy unit cannot be activated
  p.respon('a', { recursos: ['C205', 'C300', 'C451'], hems: true });
  assert.deepEqual(p.respostes.get('a').recursos, ['C300', 'C451']);
  p.respon('b', { recursos: ['C215', 'C451'], hems: false });
  assert.equal(p.puntuacions.get('a').unitats, 6, 'una acceptable val com la correcta');
  assert.equal(p.puntuacions.get('b').peticions, 6);
  assert.ok(p.puntuacions.get('b').avisos.includes('Calia: HEMS'));
});

test('joc UCT: hora de l\'incident i camps desplegables configurables', async () => {
  const { foraDeServei, netejaCamps } = await import('../uct-joc.mjs');
  const camps = netejaCamps([{ id: 'tipus', nom: 'Tipus de demanda', opcions: ['Urgència', 'Urgència', ' ', 'Emergència'] }, { nom: 'Prioritat', opcions: ['P1', 'P2'] }, { nom: '' }]);
  assert.deepEqual(camps, [{ id: 'tipus', nom: 'Tipus de demanda', opcions: ['Urgència', 'Emergència'] }, { id: 'camp2', nom: 'Prioritat', opcions: ['P1', 'P2'] }]);
  const nit = { ...aturada, hora: '03:15', camps: { tipus: 'Emergència', camp2: 'P1', rar: 3 } };
  assert.equal(netejaIncident({ ...nit, hora: '25:00' }).hora, '');
  // Units working only by day are off duty at night and do not appear
  const fora = foraDeServei(dades, '03:15');
  assert.ok(fora.size > 0 && foraDeServei(dades, '').size === 0);
  let t = 0;
  const p = new PartidaUct([nit], dades, { llavor: 1, ara: () => t, camps });
  p.entra('a', 'Anna');
  p.ordre({ tipus: 'seguent' });
  assert.ok(p.actual.unitats.every(u => !fora.has(u.indicatiu)));
  const inc = p.vistaAlumne('a').incident;
  assert.equal(inc.hora, '03:15');
  assert.deepEqual(inc.camps, [{ nom: 'Tipus de demanda', valor: 'Emergència' }, { nom: 'Prioritat', valor: 'P1' }]);
});

test('joc UCT: les unitats de suport logístic (SL) surten al mapa i es poden demanar', async () => {
  const { unitatsUct } = await import('../uct-joc.mjs');
  const lleida = { municipi: 'Lleida', zona: 'Lleida', lat: 41.6176, lon: 0.62 };
  const sl = unitatsUct(dades, lleida, { SVA: 2, SVB: 2, SL: 3 }).filter(u => u.cat === 'SL');
  assert.ok(sl.some(u => u.indicatiu === 'SL20'));
  let t = 0;
  const p = new PartidaUct([{ titol: 'Múltiples víctimes', lloc: lleida, carta: 'AUTOCAR BOLCAT', nombre: { SVA: 1, SVB: 1, SL: 1 } }], dades, { llavor: 2, ara: () => t });
  p.entra('a', 'Anna');
  p.ordre({ tipus: 'seguent' });
  assert.equal(p.vistaAlumne('a').incident.unitats.filter(u => u.cat === 'SL' && !u.ocupada).length >= 1, true);
  p.respon('a', { recursos: p.actual.correctes });
  assert.equal(p.puntuacions.get('a').unitats, 6);
  assert.equal(p.vistaAlumne('a').incident.solucio.text, '1 SVA + 1 SVB + 1 SL');
});

test('joc UCT: el tutor posa ocupades o lliures unitats de la zona i la resposta són les lliures més properes', () => {
  const lliures = new PartidaUct([], dades).prepara(netejaIncident({ ...aturada, atzar: false }));
  const [sva1, sva2] = lliures.unitats.filter(u => u.cat === 'SVA');
  assert.ok(lliures.unitats.every(u => !u.ocupada), 'sense atzar ni marques, totes lliures');
  assert.ok(lliures.correctes.includes(sva1.indicatiu));
  // The nearest SVA busy: the right one is the next
  const cas = netejaIncident({ ...aturada, atzar: false, estats: { [sva1.indicatiu]: 'ocupada', [sva2.indicatiu]: 'lliure', X: 'rar' } });
  assert.deepEqual(cas.estats, { [sva1.indicatiu]: 'ocupada', [sva2.indicatiu]: 'lliure' });
  const inc = new PartidaUct([], dades, { llavor: 9 }).prepara(cas);
  assert.equal(inc.unitats.find(u => u.indicatiu === sva1.indicatiu).ocupada, true);
  assert.ok(inc.correctes.includes(sva2.indicatiu) && !inc.correctes.includes(sva1.indicatiu));
});

test('joc UCT: peticions com el HEMS (risc afegit, activació UIS) configurables per incident', async () => {
  const { netejaPeticions } = await import('../uct-joc.mjs');
  assert.deepEqual(netejaPeticions([{ id: 'hems', nom: 'HEMS', icona: '🚁', tecla: 'H' }, { nom: 'Bombers', tecla: 'h' }, { nom: '' }]),
    [{ id: 'hems', nom: 'HEMS', icona: '🚁', tecla: 'h' }, { id: 'peticio2', nom: 'Bombers', icona: '', tecla: '' }]);
  const cas = netejaIncident({ ...aturada, hems: 'opcional', peticions: { risc: 'si', uis: 'no', x: 'rar' } });
  assert.deepEqual(cas.peticions, { hems: 'opcional', risc: 'si' });
  let t = 0;
  const p = new PartidaUct([cas], dades, { llavor: 4, ara: () => t });
  p.entra('a', 'Anna'); p.entra('b', 'Biel');
  p.ordre({ tipus: 'seguent' });
  assert.deepEqual(p.vistaAlumne('a').incident.peticions.map(x => x.id), ['hems', 'risc', 'uis', 'ap', 'mossos', 'bombers', 'trobada']);
  p.respon('a', { recursos: p.actual.correctes, peticions: ['risc', 'inventada'] });
  p.respon('b', { recursos: p.actual.correctes, peticions: ['uis', 'hems'] });
  assert.deepEqual(p.respostes.get('a').peticions, ['risc']);
  assert.equal(p.puntuacions.get('a').peticions, 7);
  assert.equal(p.puntuacions.get('b').peticions, 5);
  assert.deepEqual(p.puntuacions.get('b').avisos.filter(x => /calia/i.test(x)), ['Calia: Risc afegit', 'No calia: Activació UIS']);
  assert.deepEqual(p.vistaAlumne('a').incident.solucio.peticions, [{ id: 'hems', estat: 'opcional' }, { id: 'risc', estat: 'si' }, { id: 'uis', estat: 'no' }, { id: 'ap', estat: 'no' }, { id: 'mossos', estat: 'no' }, { id: 'bombers', estat: 'no' }, { id: 'trobada', estat: 'no' }]);
});

test('joc UCT: més d\'una resposta correcta (1 SVAm + 1 SVB, o bé 1 VIR + 1 SVAi + 1 SVB)', () => {
  const lleida = { municipi: 'Lleida', zona: 'Lleida', lat: 41.6176, lon: 0.62 };
  const n1 = { titol: 'Aturada', lloc: lleida, carta: 'NO RESPIRA', objectiu: 20, atzar: false,
    respostes: [{ SVAm: 1, SVB: 1 }, { VIR: 1, SVAi: 1, SVB: 1 }, { SVAm: 1, SVB: 1 }] };
  assert.deepEqual(netejaIncident(n1).respostes, [{ SVAm: 1, SVB: 1 }, { SVAi: 1, VIR: 1, SVB: 1 }]);
  assert.deepEqual(netejaIncident({ ...n1, respostes: undefined, nombre: { SVA: 2 } }).respostes, [{ SVA: 2 }]);
  let t = 0;
  const p = new PartidaUct([n1], dades, { llavor: 1, ara: () => t });
  for (const c of 'abcd') p.entra(c, c);
  p.ordre({ tipus: 'seguent' });
  const inc = p.actual, tipus = id => inc.unitats.find(u => u.indicatiu === id).tipus;
  assert.equal(inc.solucions.length, 2);
  const [s1, s2] = inc.solucions;
  assert.deepEqual(s1.correctes.map(tipus).sort(), ['SVAm', 'SVB']);
  assert.deepEqual(s2.correctes.map(tipus).sort(), ['SVAi', 'SVB', 'VIR']);
  const svb = s1.correctes.find(id => tipus(id) === 'SVB');
  const vir = s2.correctes.find(id => tipus(id) === 'VIR');
  p.respon('a', { recursos: s1.correctes });
  p.respon('b', { recursos: s2.correctes });
  p.respon('c', { recursos: [vir, svb] });                       // a VIR alone is not an SVAm
  p.respon('d', { recursos: [...s1.correctes, ...s2.correctes] }); // both answers: units in excess
  const pu = c => p.puntuacions.get(c);
  assert.equal(pu('a').unitats, 6);
  assert.equal(pu('b').unitats, 6);
  assert.equal(pu('b').alternativa, 1);
  assert.deepEqual(pu('b').avisos, []);
  assert.equal(pu('c').unitats, 4);
  assert.ok(pu('c').avisos.includes('Falta 1 SVAi'));
  assert.ok(pu('d').unitats < 6);
  const sol = p.vistaAlumne('a').incident.solucio;
  assert.equal(sol.text, '1 SVAm + 1 SVB o bé 1 VIR + 1 SVAi + 1 SVB');
  assert.equal(sol.alternatives.length, 2);
});

test('joc UCT: el punt de trobada només compta si s\'ha marcat el risc afegit', () => {
  // No loops: of two buttons depending on each other, only one keeps it
  assert.equal(netejaPeticions([{ id: 'a', nom: 'A', depen: 'b' }, { id: 'b', nom: 'B', depen: 'a' }]).filter(p => p.depen).length, 1);
  assert.equal(netejaPeticions([{ id: 'a', nom: 'A', depen: 'x' }])[0].depen, undefined);
  let t = 0;
  const p = new PartidaUct([{ ...aturada, peticions: { risc: 'si', trobada: 'si', mossos: 'si' } }], dades, { llavor: 3, ara: () => t });
  for (const c of 'ab') p.entra(c, c);
  p.ordre({ tipus: 'seguent' });
  p.respon('a', { recursos: p.actual.correctes, peticions: ['risc', 'trobada', 'mossos'] });
  p.respon('b', { recursos: p.actual.correctes, peticions: ['trobada', 'mossos'] });   // without the added risk
  assert.deepEqual(p.respostes.get('b').peticions, ['mossos']);
  assert.equal(p.puntuacions.get('a').peticions, 7);
  assert.equal(p.puntuacions.get('b').peticions, 5);
  assert.ok(p.puntuacions.get('b').avisos.includes('Calia: Generar punt de trobada'));
});
