import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { tempsPerCarretera, reiniciaRutes, clauPunt } from '../rutes.mjs';
import { unitatsUct, basesUct, PartidaUct } from '../uct-joc.mjs';

const d = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const dades = { unitats: d('data/unitats.json'), centres: d('data/centres.json'), aure: d('data/resposta_aure.json') };
const lleida = { municipi: 'Lleida', zona: 'Lleida', lat: 41.6176, lon: 0.62 };

// Fake OSRM: answers the "table" service like the real one; the time of each base is set by the test
function osrmFals(segons) {
  const peticions = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    peticions.push(u);
    const coords = u.pathname.split('/').pop().split(';');
    const fonts = u.searchParams.get('sources').split(';').map(Number);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ code: 'Ok', durations: fonts.map(i => [segons(coords[i])]) }));
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}`, peticions })));
}

test('rutes: temps per carretera des de cada base, amb activació i factor d\'emergència', async t => {
  reiniciaRutes();
  const { srv, url, peticions } = await osrmFals(c => (c.startsWith('1.') ? null : 600));   // 10 min; bases at lon 1.x: no road
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const bases = [{ lat: 41.6, lon: 0.6 }, { lat: 41.7, lon: 0.7 }, { lat: 41.7, lon: 1.1 }];
  const tm = await tempsPerCarretera(bases, lleida, { url, factor: 0.8 });
  assert.equal(tm.get(clauPunt(bases[0])), 3 + 8);       // 3 min activation + 10 min x 0.8
  assert.equal(tm.get(clauPunt(bases[2])), null);       // no road: keeps the estimate
  // OSRM wants lon,lat; the incident is the destination
  assert.match(peticions[0].pathname, /^\/table\/v1\/driving\/0\.600000,41\.600000;/);
  assert.equal(peticions[0].searchParams.get('destinations'), '3');
  // Same place again: from the cache, no new query
  await tempsPerCarretera(bases, lleida, { url, factor: 0.8 });
  assert.equal(peticions.length, 1);
  // Many bases: several queries (OSRM limits the table size)
  reiniciaRutes();
  assert.ok(basesUct(dades, lleida).length > 10);
  const moltes = Array.from({ length: 200 }, (_, i) => ({ lat: 41.5 + i / 1000, lon: 0.5 + i / 1000 }));
  const t2 = await tempsPerCarretera(moltes, lleida, { url });
  assert.equal(peticions.length, 1 + Math.ceil(moltes.length / 90));
  assert.equal(t2.size, 200);
});

test('rutes: sense OSRM torna null de seguida i el joc fa servir l\'estimació', async () => {
  reiniciaRutes();
  const t0 = Date.now();
  assert.equal(await tempsPerCarretera([{ lat: 41.6, lon: 0.6 }], lleida, { url: 'http://127.0.0.1:9' }), null);
  assert.ok(Date.now() - t0 < 3000);
  reiniciaRutes();
});

test('rutes: les unitats s\'ordenen pel temps per carretera i la partida el fa servir', () => {
  const sense = unitatsUct(dades, lleida, { SVA: 3, SVB: 3, SL: 0 });
  // A far base made the fastest by road (e.g. along a motorway)
  const lluny = sense.filter(u => u.cat === 'SVB').pop();
  const rutes = new Map(basesUct(dades, lleida).map(b => [clauPunt(b), 30]));
  rutes.set(clauPunt(lluny), 4);
  const amb = unitatsUct(dades, lleida, { SVA: 3, SVB: 3, SL: 0 }, '', rutes);
  assert.equal(amb[0].base, lluny.base);   // the far base comes first (it may have several units)
  assert.equal(amb[0].eta, 4);
  const p = new PartidaUct([{ titol: 'X', lloc: lleida, carta: 'X', atzar: false, respostes: [{ SVB: 1 }] }], dades, { llavor: 1, ara: () => 0, rutes: new Map([[clauPunt(lleida), rutes]]) });
  p.entra('a', 'a');
  p.ordre({ tipus: 'seguent' });
  assert.equal(p.actual.unitats.find(u => u.indicatiu === p.actual.correctes[0]).base, lluny.base);
});
