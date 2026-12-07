// Arrival times by road: an OSRM routing engine on the server itself (OpenStreetMap roads of Catalonia: motorways,
// accesses, roundabouts, speed limits). One "table" query gives the time from every base to the incident.
// If OSRM is not installed or does not answer, it returns null and the game uses the straight-line estimate.
//   OSRM_URL     where it listens (default http://127.0.0.1:5000)
//   OSRM_FACTOR  an ambulance in emergency is faster than the ordinary car OSRM assumes (default 0.8)
// Installation on the server: scripts/osrm.sh

const ACTIVACIO_MIN = 3;          // as in the estimate: minutes until the unit leaves
const PER_CONSULTA = 90;          // bases per query (OSRM limits the table size)
const ESPERA_MS = 2500;
const REPOS_MS = 60_000;          // after a failure, do not try again for a minute (the game must not slow down)
const cache = new Map();          // incident point -> Map(base -> minutes)
let caigutFins = 0;

export const clauPunt = p => `${Number(p.lat).toFixed(5)},${Number(p.lon).toFixed(5)}`;

// Minutes by road from each base ({lat, lon}) to the incident: Map(clauPunt(base) -> minutes), or null without OSRM.
// Bases with no road to the place (OSRM gives null) map to null, so they keep the estimate.
export async function tempsPerCarretera(bases, desti, { url = process.env.OSRM_URL || 'http://127.0.0.1:5000', factor = Number(process.env.OSRM_FACTOR) || 0.8 } = {}) {
  if (!bases.length || Date.now() < caigutFins) return null;
  const clau = `${clauPunt(desti)}|${factor}`;
  const desat = cache.get(clau);
  const falten = [...new Map(bases.map(b => [clauPunt(b), b])).values()].filter(b => !desat?.has(clauPunt(b)));
  if (!falten.length) return desat;
  const temps = new Map(desat || []);
  try {
    for (let i = 0; i < falten.length; i += PER_CONSULTA) {
      const tros = falten.slice(i, i + PER_CONSULTA);
      const coords = [...tros, desti].map(p => `${Number(p.lon).toFixed(6)},${Number(p.lat).toFixed(6)}`).join(';');
      const fonts = tros.map((_, j) => j).join(';');
      const r = await fetch(`${url.replace(/\/$/, '')}/table/v1/driving/${coords}?sources=${fonts}&destinations=${tros.length}&annotations=duration`,
        { signal: AbortSignal.timeout(ESPERA_MS) });
      const d = await r.json();
      if (d.code !== 'Ok' || !Array.isArray(d.durations)) throw new Error(d.message || d.code || `HTTP ${r.status}`);
      tros.forEach((b, j) => {
        const s = d.durations[j]?.[0];
        // null: no road to the place (remembered too, so it is not asked again); the game uses the estimate
        temps.set(clauPunt(b), Number.isFinite(s) ? Math.round(ACTIVACIO_MIN + (s / 60) * factor) : null);
      });
    }
  } catch (e) {
    caigutFins = Date.now() + REPOS_MS;
    if (!tempsPerCarretera.avisat) console.warn(`OSRM no respon (${url}): temps d'arribada estimats en línia recta. ${e.message}`);
    tempsPerCarretera.avisat = true;
    return null;
  }
  tempsPerCarretera.avisat = false;
  if (cache.size > 500) cache.clear();
  cache.set(clau, temps);
  return temps;
}

// For tests: forget the cache and a previous failure
export function reiniciaRutes() { cache.clear(); caigutFins = 0; }
