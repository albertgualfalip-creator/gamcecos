#!/usr/bin/env bash
# Installs (or updates) the OSRM routing engine on the server, for arrival times by road in the UCT game.
# It downloads the OpenStreetMap roads of Catalonia, prepares them once (a few minutes, ~2 GB of RAM) and leaves
# OSRM listening only on this machine (127.0.0.1:5000), restarting by itself with the server.
#   sudo bash scripts/osrm.sh          (run it again to update the map, e.g. every few months)
# GamCECOS finds it on its own; nothing else to configure. Without it, the game uses the straight-line estimate.
set -euo pipefail

DIR=/srv/osrm
IMATGE=ghcr.io/project-osrm/osrm-backend:v5.27.1
MAPA=https://download.geofabrik.de/europe/spain/cataluna-latest.osm.pbf

if ! command -v docker >/dev/null; then
  echo "== Instal·lant Docker"
  apt-get update && apt-get install -y docker.io
  systemctl enable --now docker
fi

mkdir -p "$DIR"
cd "$DIR"
echo "== Descarregant el mapa de carreteres de Catalunya (OpenStreetMap)"
curl -fL --retry 3 -o cataluna-latest.osm.pbf.nou "$MAPA"
mv cataluna-latest.osm.pbf.nou cataluna-latest.osm.pbf

echo "== Preparant les rutes (uns minuts)"
docker pull "$IMATGE"
docker run --rm -v "$DIR":/data "$IMATGE" osrm-extract -p /opt/car.lua /data/cataluna-latest.osm.pbf
docker run --rm -v "$DIR":/data "$IMATGE" osrm-partition /data/cataluna-latest.osrm
docker run --rm -v "$DIR":/data "$IMATGE" osrm-customize /data/cataluna-latest.osrm

echo "== Engegant OSRM a 127.0.0.1:5000"
docker rm -f osrm >/dev/null 2>&1 || true
docker run -d --name osrm --restart unless-stopped -p 127.0.0.1:5000:5000 -v "$DIR":/data "$IMATGE" \
  osrm-routed --algorithm mld --max-table-size 1000 /data/cataluna-latest.osrm

sleep 3
echo "== Prova: de la plaça Sant Joan de Lleida a l'Hospital Arnau de Vilanova"
if curl -fs "http://127.0.0.1:5000/route/v1/driving/0.6253,41.6156;0.6106,41.6277?overview=false" | grep -q '"code":"Ok"'; then
  echo "OSRM funciona. Els temps d'arribada del joc UCT ja seran per carretera (no cal reiniciar GamCECOS)."
else
  echo "OSRM no respon encara: mireu 'docker logs osrm'." >&2
  exit 1
fi
