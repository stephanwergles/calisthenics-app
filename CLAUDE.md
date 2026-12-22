# CLAUDE.md

## Projekt

Calisthenics-Trainings-App. **v1 ist eine einzelne, komplett self-contained `index.html`** (kein Build, keine Dependencies, keine externen Requests außer YouTube-Links), deployed auf GitHub Pages, genutzt als PWA-artige App auf dem Handy im Gym. v1 dient der Selbst-Validierung: 6–8 Wochen echte Trainingsdaten sammeln, bevor v2 (Next.js + Payload CMS) gebaut wird.

**Nutzer & Kontext:** Ein Nutzer (der Entwickler selbst), 39, trainiert 3×/Woche abends ~90 Min. Level: 8–10 Klimmzüge, 20 Dips, kurzer L-Sit. Ziele: Muscle-up, längerer L-Sit, „shredded" statt „bulked" (Erhaltung bis leichtes Defizit). Trainingsphilosophie der App: Skill-Arbeit zuerst, Progressionsleitern statt zufälliger Varianz, verdiente Freischaltungen, Sehnenschutz (wichtig ab Ende 30).

## Architektur von index.html

Eine Datei, drei Abschnitte: `<style>`, HTML-Gerüst, `<script>`. Einzige Zusatzdatei im Repo: `apple-touch-icon.png` (180×180, Home-Bildschirm-Icon — iOS akzeptiert dafür keine Daten-URIs; Kreide-C auf Graphit). Der Browser-Favicon ist dieselbe Grafik als Inline-SVG-Daten-URI im `<head>`. **Bei jeder Icon-Änderung den `?v=`-Cache-Buster in der `apple-touch-icon`-URL hochzählen** — Safari cached die Datei sonst über Neuinstallationen hinweg. Kein Framework, Vanilla JS, komplettes Re-Rendering über `render()` bei jeder State-Änderung.

### Datenmodell (im Script, Konstante `PLAN`)

```
PLAN = [ Tag ] → Tag = { name, sub, slots: [ Slot ] }
Slot = { block: "Skill"|"Kraft"|"Core"|"Zubehör"|"Extra", ord?: number, levels: [ Level ] }
Level = { name, reps, rest(s), query(YouTube-Suche), svg(Key in SVGS),
          pos, exec, fehler, reg,        // Technik-Texte (deutsch)
          up: number|null,               // Freischalt-Schwelle pro Satz
          opts?: { w?: 1, t?: 1 } }      // w = Zusatzgewicht-Feld, t = Sekunden statt Wdh.
```

- **Slot** = fester Platz im Trainingsplan, **Level** = Progressionsstufe (z.B. Body Rows → Tuck Front Lever Rows). 24 Slots, 47 Levels.
- **`ord`** (optional, am Slot) verschiebt nur die **Anzeige**-Reihenfolge, nicht den slotKey — so lässt sich eine Übung im Training vorziehen, ohne die Historie zu migrieren. Genutzt für Slot `0-5` (Uneven Pull-ups, `ord: 3.5`) — einarmiges Ziehen als fünfte Zugübung war real nicht ausführbar — und für Slot `1-7` (Handstand, `ord: -1`), der neu angehängt wurde, aber als erste Übung erscheinen soll. **Neue Slots immer ans Array-Ende hängen und über `ord` positionieren**, sonst verschieben sich die slotKeys aller folgenden Slots und die Historie hängt an der falschen Übung.
- `SLOTS` ist die flache Lookup-Map: `"di-si"` → Slot.
- **LogKeys:** Level 0 loggt unter `"di-si"` (Legacy-kompatibel), Level N>0 unter `"di-si@N"`. `parseLogKey()` löst beides auf. Jede Stufe hat getrennte Historie.

### localStorage-Keys

| Key | Inhalt |
|---|---|
| `cali-log` | `{ logKey: [ { d: "YYYY-MM-DD", s: [ [wert, gewicht] \| null ], n?: Satzzahl-Override für den Tag, sk?: 1 = an dem Tag übersprungen } ] }` |
| `cali-prog` | `{ slotKey: aktuellerLevelIndex }` |
| `cali-sess` | laufende Session `{ start: timestamp, day: di }` oder `null` |
| `cali-durs` | `{ datum: { day, dur(sekunden) } }` |
| `cali-day` | `{ sp: 0–2, d: "YYYY-MM-DD" }` — heute gewählter Split (Legacy: Zahl 0–3, wird migriert) |
| `cali-tab` | aktiver Tab (0 = Workout, 1 = Activity) |
| `cali-cardio` | `{ datum: [ { t: "rad"\|"lauf", min, km?, hm? } ] }` — Ausdauereinheiten |
| `cali-rt` | `{ datum: { w: [idx], c: [idx] } }` — abgehakte Warm-up-/Cool-down-Punkte |
| `cali-off` | `[ slotKey ]` — dauerhaft pausierte Übungen (fehlendes Gerät, Verletzung). Unterschied zu `sk`: gilt bis zum Aufheben, nicht nur für einen Tag |
| `cali-av` | Ansicht im Activity-Tab (`"cal"` = Kalender, `"prog"` = Fortschritt) |
| `cali-exp` | Datum des letzten JSON-Exports (für die Export-Erinnerung im Log) |

Alle Zugriffe über den `store`-Wrapper (try/catch, damit die Datei auch in Umgebungen ohne localStorage nicht crasht). JSON-Export/Import im Log-Tab (`version: 5`, enthält `log`, `prog`, `durs`, `cardio`, `rout`, `off`; ältere Dateien bleiben importierbar, fehlende Felder werden leer) — **das Export-Format ist das geplante Seed-Format für die v2-Datenbank.**

### Kernlogik

- **`nextSplit(wd?)`**: empfiehlt den Split (oranger Punkt in der Split-Wahl) über die Konstante `WEEKPLAN` — der Nutzer trainiert fest So/Mo/Mi: **So = Tag A** (3 Ruhetage davor, Muscle-up braucht Frische), **Mo = Tag C** (folgt direkt auf Sonntag, minimale Überschneidung), **Mi = Tag B**. An anderen Wochentagen greift `lastTrained()` und schlägt den Split mit der längsten Pause vor. Anderer Rhythmus = nur `WEEKPLAN` anpassen.
- **`ROUTINES`**: Warm-up und Cool-down pro Trainingstag als Checkliste (`routineCard()`), bewusst **ohne** Satz-Logging — Mobilisation soll die Trainingsstatistik nicht verwässern. Abhaken landet in `cali-rt`. Items mit `cardio: 1` (Tag A und B, jeweils erster Cool-down-Punkt) verhalten sich anders: Antippen öffnet den Cardio-Editor, und der Haken leitet sich aus `cali-cardio` ab statt aus `cali-rt`. Tag C hat bewusst keinen — nach Pistols und Nordics ist Laufen ein Verletzungsrisiko.
- **Pausieren vs. Überspringen**: `sk` im Tages-Eintrag = heute ausgelassen. `cali-off` = Übung ruht dauerhaft (Button im Technik-Toggle), erscheint als stark ausgegraute Mini-Karte und zählt weder in Fortschritt noch in die Meta-Zeile. Aufheben per Tap auf die Karte oder gesammelt über den Zähler in der Meta-Zeile.
- **Fortschritt** (Activity-Tab → „Fortschritt“): `slotHistory()` sammelt pro Slot alle Einheiten über **alle Stufen** (Summe, bester Satz, max. Zusatzgewicht), `progressTile()` zeigt Wert der letzten Einheit, Delta zur vorigen Einheit **derselben** Stufe und `sparkSVG()` (letzte 12 Einheiten; grau `#6a6a6a`, jüngste orange, Stufenwechsel als Linie — Farben gegen `--card` validiert). Antippen öffnet die Wertetabelle (zugleich die barrierefreie Alternative zum Diagramm). `slotOrder(di)` liefert die Anzeige-Reihenfolge inkl. `ord` für Workout und Fortschritt.
- **`readyToProgress(slotKey)`**: true, wenn die letzten **2** vollständigen Einheiten der aktuellen Stufe in **allen** Sätzen ≥ `up` waren → Bernstein-Unlock-Button. `up: null` = nie automatisch (nur manuell über die Ladder im Technik-Toggle).
- **Satz-Editor**: Tap auf Satz-Kreis → Bottom-Sheet mit Steppern. Prefill-Kaskade: heutiger Wert → gleicher Satz der letzten Einheit → vorheriger Satz heute → `up` bzw. 10s. Speichern startet den Pausen-Timer der Übung und (falls keine läuft) die Trainings-Session.
- **Session-Timer**: Zeit über `Date.now() - start` berechnet (übersteht Reload/Display-aus). Sessions < 60 s werden verworfen, mehrere pro Tag summiert.
- **Pausen-Timer-Alarm**: `navigator.vibrate` gibt es **auf iOS nicht** — deshalb Ton (Web Audio, drei Töne) plus optischer Alarm (Timer-Leiste blinkt 6 s, Uhr zeigt „FERTIG"). Der AudioContext wird in `startTimer()` geweckt, weil iOS Audio nur nach einer Nutzergeste erlaubt; bei aktivem Stummschalter bleibt der Ton trotzdem aus, das Blinken ist deshalb das verlässliche Signal.
- **SVGs**: schematische Kreide-Strichfiguren, inline im `SVGS`-Dict, Figur = `#e9e7df`, Gerät/Boden = `#f2c94c`. Keine externen Bilder (CSP der Claude-Vorschau + Offline-Anspruch + Bildrechte).

## Design-Tokens

Offected-Palette (seit v1.7.0): neutrales Schwarz mit Signal-Orange als einziger Signalfarbe, Kreideweiß für Erledigtes („eingekreidet", mit Staubrand-Box-Shadow). **Die CSS-Var-Namen `--amber`/`--chalk` sind historisch und bleiben** — `--amber` ist jetzt das Orange:

```
--bg #101010 (Offected-Schwarz) · --card #1a1a1a · --card2 #232323 · --line #2e2e2e
--text #ededed · --muted #979797 · --amber #FF4D00 · --chalk #f4f4f4
```

Keine blaustichigen Grautöne — alle Flächen sind neutrale Abstufungen von #101010 (auch in `rgba()`-Werten wie der Timer-Leiste darauf achten).

### Button-System (seit v1.10.0)

Varianten-Klassen statt Einzelstile — beim Anlegen neuer Buttons **immer** `class="btn btn-<variante>"` verwenden:

| Klasse | Einsatz |
|---|---|
| `.btn-primary` | genau eine Hauptaktion pro Kontext (Workout starten, Speichern) |
| `.btn-secondary` | Standard-Aktionen (Abbrechen, Export, Pausen-Presets, Stepper) |
| `.btn-outline` | betonte Sekundäraktion in Orange (Freischalten, Heute, Hold-Timer) |
| `.btn-ghost` | Nebenaktionen (Überspringen, Löschen, Stopp) |
| `.btn-danger` | destruktiv (Satz löschen) |
| `.btn-sm` `.btn-icon` `.btn-block` | Größen/Breite |

**Leitregel: Fläche oder Rand = anfassbar.** Statische Labels (`.lvl`, `.wmeta`) tragen deshalb bewusst weder Rand noch Fläche — vor v1.10.0 sah das Stufen-Badge exakt aus wie der Zuklappen-Button. `.btn-ghost` hat als einzige „randlose" Variante trotzdem eine schwache Fläche, weil es auf Touch keinen Hover gibt.

Alle Touch-Ziele mindestens `--tap` (44px) — Gym-Kontext. Ausnahme: Satzzahl-Stepper (36px, seltene Korrektur). Fokus-Ringe über `:focus-visible` sind gesetzt und dürfen nicht entfernt werden.

Typo: System-Stack, Display-Stil über `font-stretch: condensed` + Uppercase (Klasse `.display`). **Bewusst keine Webfonts** — Offline-Fähigkeit schlägt Typo-Feinheit in v1. Mobile-first, `prefers-reduced-motion` respektiert, Safe-Area-Insets an fixen Leisten.

## Konventionen

- UI-Sprache Deutsch, Nutzeransprache **du**. Deutsche Anführungszeichen „…“ in Texten — **Achtung:** in JS-Strings niemals mit ASCII-`"` schließen (hat schon einmal 9 Syntaxfehler produziert).
- Übungstexte folgen dem Schema: `pos` (Ausgangsposition, 1 Satz) → `exec` (Ausführung, 2–3 Sätze) → `fehler` (2–3 mit `·` getrennt) → `reg` („Leichter: … Schwerer: …").
- Keine externen Ressourcen einbauen (einzige Ausnahme: YouTube-Links, die in neuem Tab öffnen).
- Die Versionsnummer steht im Header (`<span>Progressionsbasiert · vX.Y.Z</span>`) und wird bei **jedem** Push erhöht (Patch für Fixes/Kleinkram, Minor für Features) — sie ist das Erkennungszeichen, welcher Stand auf dem Handy wirklich läuft.
- Vor Abschluss: `node test/smoke.cjs` — extrahiert das `<script>` aus der index.html, prüft die Syntax und fährt die Logik gegen einen DOM-Stub (localStorage-Mock wirft absichtlich, damit die try/catch-Pfade mitlaufen). Bei neuen Features dort einen Fall ergänzen.

## v2 (Next.js 16 + Payload 3 + Postgres, im Aufbau)

Liegt im selben Repo neben der v1-`index.html` – Aufbau und Befehle in `README.md`. Wichtig für die Arbeit daran:

- **Rechte** (`src/access.ts`): Katalog (exercises, progressions, workouts, weekplan) lesen alle Angemeldeten, ändern nur `role: admin`; `users` sieht/ändert nur sich selbst, Rolle nur durch Admins, Admin-Panel nur Admins; Nutzerdaten über `ownDocs`/`setOwner`. Local-API-Aufrufe mit Nutzereingaben **immer** mit `{ req, overrideAccess: false }` (Standard der Local API ist `true` = keine Rechteprüfung) – siehe `src/sync/endpoint.ts`. Nach Änderungen an Rechten: `npm run check:access` (gegen die lokale DB).
- **Stabile IDs:** Übungen, Progressionen und Workouts haben Slug-IDs als Primärschlüssel (`slugId`-Feld). Nie aus Namen ableiten, nie ändern. Nutzerdaten (`sessions`, `activities`) haben Payload-IDs plus einen `key` (`datum-workout`), über den Import und Sync abgleichen.
- **Schema nur über Migrationen** (`push: false`): Collection ändern → `npm run payload -- migrate:create <name>` → `migrate` → `generate:types`, Migration committen. `migrate:create` fragt interaktiv nach, wenn sich nichts geändert hat – das heißt: keine Migration nötig.
- **`payload run` reicht nur Positionsargumente durch**, Flags wie `--email` verschluckt es. Skripte deshalb mit Positionsargumenten bauen.
- **Skills, Split-Vorlagen, Einstufung (Global + Gruppe `assessment` an Progressionen), Übungs-Metadaten (Gruppe `meta`):** Quelle ist Payload (Admin-Panel). `npm run seed` legt aus `src/seed/*.json` nur an, was fehlt – gepflegte Werte überschreibt ein Deploy nie. Die App liest sie aus dem Katalog (`src/core/data.ts`), die JSONs sind nur Rückfall.
- **Neue Übungen/Progressionen (nicht aus v1):** in `src/seed/catalog-extra.json` (gleiches Format wie der Katalog, Progression mit `name` und `region`), Metadaten in `exercise-meta.json`, Skill in `skills.json`; `npm run catalog:extract` mischt sie in `catalog.json`. Sie stehen bewusst in keinem Standard-Workout.
- **Bei jeder Planänderung in v1:** `npm run catalog:extract` (neue Übung → ID in `EXERCISE_IDS`, neue Progression → `PROGRESSION_IDS` und Körperregion in `REGION_OF` in `scripts/extract-catalog.ts`; Kernpunkte/Muskeln in `src/seed/coaching.json`), bei Bedeutungswechsel einer v1-Position einen datierten Eintrag in `src/migrate/v1-history.ts`, dann `npm test`.
- **Gemeinsamer Kern** (`src/core/`): Logik (`logic.ts`), Zustand (`useTraining.ts`, `usePlanSuggestion.ts`), Timer-Hooks, Sync-Client (`api.ts`), Wörterbücher (`i18n/`), Katalog-Zugriff (`data.ts`) – genutzt von der Expo-App (`mobile/`, Import `@lever/core/…`) und vom Server (Tests, Skripte). Regel: nur relative Importe mit `.ts`-Endung, nur `react` als Paket, **kein** `window`/`document`/`localStorage`/IndexedDB/natives Modul – alles Plattformabhängige über `platform()` (`src/core/platform.ts`; Umsetzung der App: `mobile/src/platform.ts`).
- **Sync** (`src/sync/`, `src/core/api.ts`): Neue Felder an Session/Activity/UserState müssen in `src/sync/convert.ts` in beide Richtungen umgerechnet und in `test/sync.test.ts` per Roundtrip abgedeckt werden – sonst gehen sie beim Abgleich still verloren. Jede lokale Änderung setzt `updatedAt` (davon hängt die Konfliktregel ab).
- **KI-Coach** (Claude Haiku 5.5, nur Server; `ANTHROPIC_API_KEY`, Modell über `COACH_MODEL`): `src/coach/run.ts` = Vorschlag → Prüfung (Regeln + zweiter Durchgang) → Überarbeitung → Reparatur → Rückfall aufs Regelwerk. Was gilt, entscheidet `src/domain/coach.ts` (Schema, `checkProposal`, `repairProposal`), nie das Modell; `src/core/coach.ts` baut die Eingabe (**nie Name oder E-Mail**) und übersetzt in Plan (`coach-<tag>`) und Stand; `src/core/useCoach.ts` löst aus und übernimmt (nicht im Training, nicht an einem Tag mit Einheit). Eigene Einwilligung `consent.aiVersion`: gehen mehr oder andere Daten an Anthropic, Text, `AI_CONSENT_VERSION` und `/datenschutz` anpassen. Tests mit ersetztem Modell: `test/coach.test.ts`. Nach Änderungen an Prompt, Schema oder Modellaufruf zusätzlich `npm run coach:live` (echtes Modell, erfundene Personen, kostet wenige Cent) – die Attrappe zeigt weder Token-Limit noch Textqualität.
- **Zusatzgewicht:** Einheiten nie über reine Wiederholungen vergleichen, sondern über `L.setScore`/`setsScore` (Gegenwert ohne Gewicht, Grundlast `L.baseLoad`).
- Lokale DB: `npm run db:up` (Docker, Port 5433). Echte Trainingsexporte nie ins Repo – es ist öffentlich (`.gitignore` schließt `calisthenics-log-*.json` aus).
- **App** (`mobile/`, Expo SDK 58 / React Native, Expo Router): **die** Trainingsoberfläche – Aufbau, Befehle und Stand in `mobile/README.md` und `mobile/MIGRATION.md`. Logik ausschließlich in `src/core/logic.ts` als reine Funktionen (getestet in `test/logic.test.ts`), Screens bleiben dünn. Daten lokal in SQLite (Adapter `mobile/src/platform.ts`), Zustand über `useApp()` (`mobile/src/state/app.tsx` um `src/core/useTraining.ts`). Historie wird **pro Übungs-ID** gesucht, nie pro Slot. Datum immer über `localDate()`. Gestaltung: Akzent **Volt `#D4FF3A`** (Text darauf `#101010`), Barlow Condensed (Überschriften, Zahlen) + Barlow, Touch-Ziele ≥ 44 pt, „Fläche oder Rand = anfassbar“, nur Bausteine aus `mobile/src/ui` (Tokens, Buttons, Karten, gruppierte Listen) und Icons über `ui/icon.tsx` (SF Symbols/Material) – keine Text-Glyphen als Icons. Navigation: native Tabs **Heute · Plan · Skills · Log**, laufende Session als Mini-Player (`NativeTabs.BottomAccessory`), Profil über den Glas-Button oben rechts; **formSheet** für Aufgaben (Satz erfassen, Phase, Cardio), **Modal mit eigenem Stack** für Bereiche mit Push-Seiten (Profil, Vorlagen, Workouts, Onboarding), Header transparent mit nativem Glas-Zurück (`mobile/src/navigation.tsx`). Training im Vollbild mit eigenem Pausen-Screen. **Einheiten löschen** = Lösch-Markierung (`deleted`, `L.deletedSession`), kein echtes Löschen – sonst kommt die Löschung per Sync nie auf anderen Geräten an (`L.live`). **Eigener Plan:** Änderungen nur über `t.editPlan`; Workouts löschen = `archived`. Kernpunkte und Muskeln pro Übung pflegt `src/seed/coaching.json`, die Kreide-Skizzen kommen als `src/seed/sketches.json` aus v1, Übungen als drehbare 3D-Figur aus `public/3d` (`art/blender/export3d.sh`, three.js auf WebGPU in `mobile/src/ui/figure3d.tsx` – bewusst kein Video: Videoplayer pausieren auf iOS die Musik), Standbilder für Listen aus `public/clip-stills` (aus derselben 3D-Bewegung gerendert: `art/blender/stills.sh`, keine Videos mehr) – die App bündelt beides über `mobile/scripts/media.js`. Simulator: Entwicklungs-App „Lever Dev“ (`APP_VARIANT=development`) hat eigene lokale Daten und ist gefahrlos bedienbar; die TestFlight-App ist mit dem echten Konto verbunden.
- **Veröffentlichen:** `npm run release:ios` in `mobile/` (prebuild → Archiv → Upload zu TestFlight über das Xcode-Konto, Team 3498DS659A). Server-Aufrufe der App immer über `call()` in `src/core/api.ts` (setzt Basis-URL und Token) – nie `fetch('/api/…')` direkt. EAS-Projekt `@offected/lever`; OTA-Updates siehe ROADMAP.
- **Marke** (Zeichen „Gelenk“: zwei Hebelarme + Gehrungsfuge, 7° wie die Wortmarke, optisch korrigiert; in der Wortmarke ist das Zeichen das L): Geometrie nur in `art/brand/mark.py` – `python3 art/brand/mark.py` schreibt SVG-Master, `public/favicon.svg` und `src/client/brandPaths.ts` (Pfade für `Wordmark`/`LeverMark` in App und Landingpage, nicht von Hand ändern), dann `art/blender/brand.py` neu rendern: App-Icon (1024) nach `mobile/assets/icon.png`, Startbild-Ausschnitt nach `mobile/assets/splash.png`, Web-Icons nach `public/`. Icon-Änderung → `?v=` in `layout.tsx` hochzählen. Regeln zur Anwendung: `art/brand/guidelines.html`.
- **Web** (`src/app/(frontend)`): nur noch Landingpage und `/datenschutz` – die frühere Web-Trainingsoberfläche ist abgeschaltet (`public/sw.js` meldet alte Service Worker ab). `APP_VERSION` in `src/client/version.ts` bei jedem Server-Deploy erhöhen (steht auf der Landingpage).
- Vor Abschluss: `npm test` und `npm run build`.

## Deployment

**v1:** GitHub Pages: Repo → `index.html` in `main` → Settings → Pages → Deploy from branch. Keine Build-Pipeline, `.nojekyll` verhindert Jekyll-Verarbeitung der v2-Dateien. Handy: „Zum Startbildschirm hinzufügen".

**v2:** Ploi, Server blank-apps – Schritte in `README.md`.

## Was v1 bewusst NICHT bekommt

Externe DB/Auth (→ v2 mit Payload), echte Fotos/Videos, Tagesform-/Regenerationslogik, Multi-User. Wenn ein Feature localStorage-Gefrickel über ~50 Zeilen erfordert oder Sync braucht: nicht in v1 bauen, in ROADMAP.md unter v2 eintragen.
