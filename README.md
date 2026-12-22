# Calisthenics

Progressionsbasierte Trainings-App für drei feste Workouts pro Woche.

| | |
|---|---|
| **v1** (im Einsatz) | `index.html` – eine Datei, läuft auf GitHub Pages, Daten im Browser |
| **v2** (im Aufbau) | Next.js 16 + Payload 3 + Postgres, Deployment über Ploi: API, Sync, Admin unter `/admin`, Landingpage und Datenschutz. Trainiert wird in der **Expo-App** (`mobile/`, iOS) |

v1 bleibt im Hauptverzeichnis, bis v2 im Training trägt – GitHub Pages liefert
sie von dort aus. Danach wird sie gelöscht; die Git-Historie bewahrt sie.

## v2 lokal starten

Voraussetzungen: Node ≥ 22.18, Docker.

```bash
cp .env.example .env        # PAYLOAD_SECRET setzen: openssl rand -hex 32
npm install
npm run db:up               # Postgres 17 auf Port 5433
npm run payload -- migrate  # Schema anlegen
npm run seed                # Katalog einspielen (wiederholbar)
npm run dev                 # http://localhost:3000/admin – erste Person anlegen
npm run import:v1 -- <v1-export.json> <email>   # Trainingshistorie übernehmen
```

## Aufbau

| Pfad | Inhalt |
|---|---|
| `mobile/` | Expo-App (iOS): Oberfläche, Plattform-Adapter, Release – siehe `mobile/README.md` |
| `src/core/` | Gemeinsamer Kern für App und Server: `logic.ts` (reine Trainingslogik, getestet), `useTraining.ts` (Zustand + Sync-Ablauf), `api.ts` (Server-Aufrufe, Konfliktregel), `i18n/`, `platform.ts` (Adapter-Schnittstelle) |
| `src/sync/` | Sync-Endpunkt `POST /api/sync` (`endpoint.ts`) und die reinen Umrechnungen App ↔ Payload (`convert.ts`, getestet) |
| `public/3d` | Echtzeit-3D: Figur (`figure.glb`), Bewegung je Übung (`anim/<id>.glb`), Kameras (`index.json`) – die App bündelt sie |
| `public/clip-stills` | Standbilder für Listen und Kacheln, direkt aus der 3D-Bewegung gerendert (`art/blender/stills.sh`) |
| `src/domain/model.ts` | Datenmodell. Leitregel: Jede Referenz über eine **stabile ID**, nie über eine Position |
| `src/seed/catalog.json` | Katalog: 47 Übungen, 24 Progressionen, 3 Workouts, Wochenplan |
| `src/collections/`, `src/globals/` | Payload-Collections; Katalog-IDs sind die Slugs aus dem Katalog |
| `src/migrations/` | Datenbank-Migrationen – auch lokal, kein automatisches Schema-Push |
| `src/migrate/` | Import für v1-Exporte (`core.ts` ohne Dateizugriff – läuft in Node und im Browser) |
| `scripts/` | Katalog aus v1 erzeugen, Katalog einspielen, v1-Export importieren |
| `test/` | `npm test` – v1-Smoke-Test, Import-, Logik- und Sync-Tests (nur erfundene Daten, das Repo ist öffentlich) |

## App

Die Trainingsoberfläche ist die Expo-App in `mobile/` (Aufbau, Entwickeln, Veröffentlichen:
`mobile/README.md`). Sie liest und schreibt **nur lokal** (SQLite) und gleicht im Hintergrund
mit Payload ab – im Gym lädt keine Ansicht Daten vom Server. Anmeldung mit einem Payload-Nutzer
(Token im Schlüsselbund, Sitzung 60 Tage, wird bei jedem Start verlängert).

**Sync** (`POST /api/sync`, ein Aufruf hin und zurück):

- Jede Änderung landet im Postausgang (lokal, `outbox`) und wird ~2,5 s später
  gesendet; außerdem beim Start, bei Netz-Rückkehr, beim Zurückholen der App und per Button.
- Der erste Abgleich nach der Anmeldung lädt alles vom Gerät hoch, danach nur Geändertes.
  Vom Server kommt alles, was seit dem letzten Abgleich (`serverTime`) geändert wurde.
- Konflikte: Die jüngere Änderung gewinnt (`updatedAt` aus der App, in Payload als
  `clientUpdatedAt`). Lokal noch nicht gesendete Änderungen überschreibt der Server nie mit
  einer älteren Fassung.
- Einheiten sind über `datum-workout` eindeutig, Aktivitäten über ihre ID; Trainingsstand
  (aktuelle Stufen, Pausierte) liegt am Nutzer.
- Der Katalog kommt vom Server, sobald er sich geändert hat (`catalogVersion` = jüngste
  Änderung an Übungen, Progressionen, Workouts, Wochenplan) – Änderungen im Admin landen
  so ohne Deploy in der App. Ohne Server-Katalog gilt `src/seed/catalog.json` aus dem Build.

Die frühere Web-Trainingsoberfläche unter `/` ist abgeschaltet; `public/sw.js` meldet ihren
Service Worker bei früheren Nutzern ab. Bei jedem Server-Deploy `APP_VERSION` in
`src/client/version.ts` erhöhen (steht auf der Landingpage).

## Marke & 3D (`art/`)

Grafiken entstehen per Skript in Blender (headless, `art/vendor/Blender.app`, nicht im Repo):

| Skript | Ergebnis |
|---|---|
| `art/brand/mark.py` | Marke „Gelenk“: einzige Quelle der Geometrie (Modul M, 7°, Gehrungsfuge, optische Korrekturen, Progressionsstufen, Wortmarke mit dem Zeichen als L); schreibt die SVG-Master in `art/brand/`, `public/favicon.svg` und `src/client/brandPaths.ts` (`python3 art/brand/mark.py`). Anwendungsregeln: `art/brand/guidelines.html` |
| `art/blender/brand.py` | App-Icon (1024/512/180) und iOS-Startbild aus `mark.py`; Startbild zeigt die Tuck-Stufe, `Splash.tsx` verlängert den Hebel bis Full |
| `art/blender/lever.py` | Übungen (3D, Standbilder) und Körperkarte aus den **Human Base Meshes** (Blender Foundation, CC0): realistischer Körper, per Skript athletischer geformt, eigenes Skelett, Posing-Werkzeuge (IK, Platzierung, Prüfung) |
| `art/blender/moves.py` | Die Übungen als Schlüsselposen, eine Funktion je Katalog-ID |
| `art/blender/stills.sh` | Rendert das Standbild je Übung nach `public/clip-stills/<id>.jpg` (nur was die Prüfung besteht) |
| `art/blender/export3d.sh` | Exportiert Figur und Bewegungen nach `public/3d` (nur was die Prüfung besteht) |

### Übungen in 3D

Jede Übung aus `src/seed/catalog.json` ist eine 2-Sekunden-Bewegung (Loop, 48 Bilder bei 24 fps) – es gibt
**keine Videos** mehr, alles kommt aus derselben Blender-Bewegung.

**In der App:** Die Übung läuft als drehbare 3D-Figur (three.js auf WebGPU, `mobile/src/ui/figure3d.tsx`),
nicht als Video – ein Videoplayer übernahm auf iOS die Audio-Sitzung und pausierte Musik im Hintergrund.
`art/blender/export3d.sh [<id> …]` schreibt Figur und Bewegungen nach `public/3d` (**mitcommitten**).
Listen und Kacheln zeigen Standbilder: `art/blender/stills.sh [<id> …]` rendert je Übung das Bild nach 1 s
(gleiche Kamera wie die 3D-Ansicht, 800×600, Hintergrund `#1a1a1a`) nach `public/clip-stills/<id>.jpg`
(**mitcommitten**, `npm run stills` = alle). `mobile/scripts/media.js` bündelt beides automatisch; ohne 3D bleibt
das Standbild bzw. die Skizze. Ändert sich eine Bewegung, 3D **und** Standbild neu erzeugen.

```bash
art/blender/export3d.sh pull-up muscle-up   # 3D für die App (Prüfung + Export, ~30 s je Übung)
art/blender/stills.sh pull-up muscle-up     # Standbild aus derselben Bewegung (Prüfung + Cycles, ~25 s je Übung)
```

Einzeln über `lever.py -- <modus> <id> <ordner>` (Aufruf oben in der Datei):
`still` rendert jede Schlüsselpose, `check` rendert nichts und meldet je Bild Durchdringungen
(Boden, Stange, Kasten …; bei Stangen und Holmen zusätzlich, ob die Mittellinie im Körper liegt – sonst
fiele eine dünne Stange quer durch den Oberschenkel nicht auf), Reichweite der Hände/Füße und die betroffene Körperpartie,
`poster` das Standbild (Bild 24, `LEVER_POSTER_FRAME`), `clip` alle 48 Bilder (nur zur Kontrolle). `LEVER_CAM="x,y,z,zx,zy,zz"` setzt eine Kontrollkamera.
Die Finger haben zwei Glieder (`fingers` = Grundglied, `fingertips` = Mittel- und Endglied): `hand()` teilt die
gewünschte Fingerrichtung so auf, dass sie sich um Stange, Holm oder Ring legen (`finger_split`), statt als gerade
Kralle abzustehen. Ändert sich das Skelett, Figur und alle Bewegungen neu exportieren (`FIGURE=1 art/blender/export3d.sh`)
– die Bewegungen tragen nur Knochenspuren und passen nur zur Figur mit denselben Knochen.

Eine Übung in `moves.py` liefert `keys` (Schlüsselposen, der Clip läuft 0 → letzte → 0, Muscle-up
hat fünf), `timing` (`pp`, `hold` für Halteübungen, `fast`/`slow` für explosive bzw. negative
Phasen) und `view` (Kamerawinkel; der Ausschnitt wird aus allen Posen berechnet). Eine
Schlüsselpose setzt `rot` (Wurzel-Drehung), `pose` (Knochenrichtungen im Körperraum),
`place` (`hang` – Schultern relativ zu den Händen, unter oder über dem Griff; `pin` – Körperpunkt
an Weltpunkt; `ground` – tiefster Hautpunkt auf den Boden) sowie `hands`/`legs` als IK-Ziele.
Unbekannte Winkel (Neigung beim Rudern oder Liegestütz, Hüfthöhe im L-Sit) sucht `solve()`
per Halbierung, z. B. „Arme gestreckt“ oder „Brust 7 cm über dem Boden“. Varianten derselben
Bewegung teilen eine Familie (`hang_ex`, `row_ex`, `push_ex`, `pike_ex`, `lsit_ex` …) und
unterscheiden sich über Parameter und Geräte (Stange, Barren, Parallettes, Ringe, Wand, Kasten,
Band, Gewichtsscheibe).

Rohdaten (`art/vendor/`: Blender 5.2, Human Base Meshes) und Zwischenstände (`art/out/`)
liegen nicht im Repo; die Schrift in `art/fonts/` steht unter der SIL Open Font License.

## Schema ändern

```bash
# Collections anpassen, dann:
npm run payload -- migrate:create <name>
npm run payload -- migrate
npm run generate:types
```

Migrationsdateien committen – der Server führt beim Deploy genau diese aus.

## Deployment (Ploi, Server blank-apps)

Live unter **https://lever.offected.com** (Admin unter `/admin`; die alte Adresse calisthenics.apps.blank-studio.de bleibt als Alias für ältere App-Builds).
So ist die Site eingerichtet – beim Neuaufsetzen genauso:

1. **Datenbank** `calisthenics` (Postgres) auf blank-apps.
2. **Site** `calisthenics.apps.blank-studio.de`, Repo `stephanwergles/calisthenics-app`,
   Branch `main`, Projekttyp **NodeJS**, Web directory **`/public`** – nicht das
   Hauptverzeichnis: Dort liegen `.env` und die v1-`index.html`. Server-Node: 24.x.
3. **Environment** (Ploi legt `.env` aus `.env.example` an – Werte anpassen):
   ```
   DATABASE_URL=postgres://<db-user>:<db-passwort>@127.0.0.1:5432/calisthenics
   PAYLOAD_SECRET=<openssl rand -hex 32>
   NEXT_PUBLIC_SERVER_URL=https://lever.offected.com
   ```
   Port **5432** (nicht 5433 aus der lokalen Vorlage). Kein `NODE_ENV=production`
   setzen – sonst fehlen beim Build die Dev-Abhängigkeiten (TypeScript).
4. **Deploy-Skript** – ohne Composer:
   ```
   cd {SITE_DIRECTORY}
   git pull origin main
   npm ci
   npm run payload -- migrate
   npm run build
   npm run seed
   pm2 reload calisthenicsappsblank-studiode --update-env || pm2 start npm --name calisthenicsappsblank-studiode -- run start -- -p 3101
   pm2 save
   ```
   Die pm2-Zeile startet die App auch dann, wenn pm2 sie nicht (mehr) kennt – Ploi
   setzt sonst nur `pm2 reload`, und das scheitert mit „Process … not found“.
5. **pm2** (über den NodeJS-Projekttyp): Start-Befehl `npm run start -- -p 3101`.
   Der Port muss im Befehl stehen, sonst nimmt Next 3000. **Einmalig** per SSH
   `pm2 startup` ausführen und die ausgegebene `sudo`-Zeile übernehmen, danach
   `pm2 save` – sonst startet die App nach einem Server-Neustart nicht wieder
   (Symptom: 502, im Deploy-Log „Spawning PM2 daemon“ und „Process … not found“).
6. **Nginx**: Der NodeJS-Projekttyp richtet den Proxy **nicht** selbst ein. Den
   `location /`-Block ersetzen (PHP-Block entfernen):
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:3101;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection 'upgrade';
   }
   ```
   Symptom, wenn das fehlt: `/` liefert ein Nginx-403, nur `/sw.js` und das Icon kommen an.
7. **Nach dem ersten Deploy sofort** unter `/admin` das eigene Konto anlegen – solange
   keins existiert, darf das jede:r.

`npm run seed` ist wiederholbar und hält den Katalog auf dem Stand von
`src/seed/catalog.json`.
