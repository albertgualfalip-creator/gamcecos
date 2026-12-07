# Instal·lació al servidor

GamCECOS és un únic procés de Node.js sense dependències externes. Serveix la pantalla de la sala, la pàgina de vot i les dades, i reparteix els vots en temps real (Server-Sent Events).

## VPS d'OVH amb el domini simcecos.es

1. **DNS.** Al panell d'OVH: *Web Cloud → Noms de domini → simcecos.es → Zona DNS*. Les entrades de tipus **A** amb subdomini buit (simcecos.es) i amb `www` han d'apuntar a la IP del VPS (modifica-les si apunten a un altre lloc). Pot tardar de minuts a unes hores a funcionar.
2. **Entrar al VPS.** Des de l'ordinador: `ssh ubuntu@IP_DEL_VPS` (a OVH l'usuari sol ser `ubuntu` o `debian`).
3. **Clau perquè el VPS pugui baixar el codi** (el repositori és privat):
   ```bash
   sudo apt-get update && sudo apt-get install -y git
   ssh-keygen -t ed25519 -f ~/.ssh/gamcecos -N ""
   cat ~/.ssh/gamcecos.pub
   ```
   Copia la línia que surt i, a GitHub: repositori → *Settings → Deploy keys → Add deploy key* (sense marcar "Allow write access").
4. **Baixar el codi:**
   ```bash
   sudo mkdir -p /srv/gamcecos && sudo chown "$USER" /srv/gamcecos
   GIT_SSH_COMMAND="ssh -i ~/.ssh/gamcecos" git clone -b claude/vigilant-turing-56krps git@github.com:albertgualfalip-creator/gamcecos.git /srv/gamcecos
   cd /srv/gamcecos && git config core.sshCommand "ssh -i ~/.ssh/gamcecos"
   ```
5. **Instal·lar** (Node.js, servei i HTTPS; inclou www.simcecos.es si també apunta al VPS):
   ```bash
   sudo bash scripts/instal-vps.sh simcecos.es LA_TEVA_CONTRASENYA el-teu@correu
   ```
6. Obre `https://simcecos.es`.

Si el VPS ja servia una altra web a simcecos.es amb nginx, desactiva-la abans (`sudo rm /etc/nginx/sites-enabled/<aquella-web>`), perquè dues webs no poden tenir el mateix domini.

**Actualització automàtica (recomanat).** Cada canvi pujat a GitHub passa les proves i s'instal·la sol al VPS (`.github/workflows/desplega.yml`). Configuració, una sola vegada:

1. Al VPS, crea una clau per a GitHub:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/desplegament -N ""
   cat ~/.ssh/desplegament.pub >> ~/.ssh/authorized_keys
   cat ~/.ssh/desplegament
   ```
2. A GitHub: repositori → *Settings → Secrets and variables → Actions → New repository secret*, i crea'n tres:
   - `VPS_HOST`: la IP del VPS
   - `VPS_USER`: l'usuari amb què entres (p. ex. `ubuntu`)
   - `VPS_SSH_KEY`: tot el text que ha sortit de l'últim `cat` (inclou les línies `-----BEGIN` i `-----END`)
3. L'usuari ha de poder fer `sudo systemctl restart gamcecos` sense contrasenya (als VPS d'OVH, l'usuari `ubuntu` ja pot).

Es pot llançar a mà des de la pestanya *Actions → Desplega al VPS → Run workflow*.

**Actualitzar a mà** quan hi hagi canvis: `cd /srv/gamcecos && git pull && sudo systemctl restart gamcecos`.
**Veure si funciona:** `sudo systemctl status gamcecos` · **Registres:** `sudo journalctl -u gamcecos -n 50`.

## Requisits

- Node.js 18 o superior (recomanat 22 LTS), o bé Docker.
- Un port accessible des de la xarxa on hi hagi els mòbils del públic (per defecte el 8080).
- Recomanat: HTTPS davant (nginx, Apache o el balancejador de l'organització).

## Variables d'entorn

| Variable | Per a què serveix | Per defecte |
|---|---|---|
| `PORT` | Port on escolta | `8080` |
| `GAMCECOS_CLAU` | Contrasenya de la zona del formador (preparar i dirigir els jocs). Els candidats no la necessiten: entren a la pàgina d'inici amb el codi de 4 lletres (classe de consultoria, joc UCT o guàrdia simulada, on trien el rol) | sense contrasenya |
| `OSRM_URL` | On escolta el motor de rutes (temps d'arribada per carretera al joc UCT) | `http://127.0.0.1:5000` |
| `OSRM_FACTOR` | Factor sobre el temps d'un cotxe normal (una ambulància en urgència va més ràpid): més baix = arriben abans | `0.8` |

## Temps d'arribada per carretera (OSRM)

Al joc UCT, els temps d'arribada de les unitats es calculen per carretera (autopistes, accessos, rotondes, límits de velocitat d'OpenStreetMap) si el servidor té el motor de rutes OSRM. S'instal·la una vegada amb:

```bash
cd /srv/gamcecos && sudo bash scripts/osrm.sh
```

Descarrega el mapa de Catalunya, el prepara (uns minuts, cal ~2 GB de RAM) i deixa OSRM escoltant només a la mateixa màquina, i s'engega sol amb el servidor. No cal reiniciar GamCECOS. Per actualitzar el mapa, torneu a executar el mateix script. Al temps de ruta s'hi sumen 3 minuts d'activació i es multiplica per `OSRM_FACTOR`. Sense OSRM, o si no respon, el joc fa servir l'estimació en línia recta i continua funcionant; a l'editor d'incidents es veu quin dels dos s'està fent servir.

## Opció 1: Node.js directament

```bash
git clone <repositori> /srv/gamcecos
cd /srv/gamcecos
git checkout claude/vigilant-turing-56krps
PORT=8080 GAMCECOS_CLAU='canvieu-aquesta-clau' node server.js
```

Per deixar-lo sempre en marxa amb systemd, `/etc/systemd/system/gamcecos.service`:

```ini
[Unit]
Description=GamCECOS
After=network.target

[Service]
WorkingDirectory=/srv/gamcecos
ExecStart=/usr/bin/node server.js
Environment=PORT=8080
Environment=GAMCECOS_CLAU=canvieu-aquesta-clau
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now gamcecos
```

## Opció 2: Docker

```bash
docker build -t gamcecos .
docker run -d --name gamcecos --restart unless-stopped -p 8080:8080 -e GAMCECOS_CLAU='canvieu-aquesta-clau' gamcecos
```

## Darrere d'un proxy (nginx)

Cal desactivar la memòria intermèdia perquè els vots arribin en directe:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_read_timeout 1h;
}
```

## Ús

- Sala: `https://<servidor>/` (demana la contrasenya si n'hi ha). Cada pantalla de sala obre una **sala amb un codi de 4 lletres**; diversos grups poden jugar alhora sense barrejar vots.
- Públic: escaneja el QR de la sala, o entra a `https://<servidor>/vota` i escriu el codi.
- Les sales sense activitat es tanquen soles al cap de 12 hores. No es guarda res al disc.

## Actualitzar

```bash
cd /srv/gamcecos && git pull && sudo systemctl restart gamcecos
```
