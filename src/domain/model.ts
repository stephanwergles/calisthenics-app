/* ──────────────────────────────────────────────────────────────────────────
   v2-Datenmodell

   Leitregel: Jede Referenz läuft über eine stabile ID, nie über eine Position.
   In v1 hing die Historie an Positionen wie „0-0@1" (Tag 0, Slot 0, Stufe 1) –
   jede Planänderung konnte sie still an die falsche Übung hängen. IDs sind
   kleingeschriebene Slugs, werden einmal vergeben und nie umbenannt oder
   wiederverwendet. Ein umbenannter Anzeigename ändert die ID nicht.

   Zwei Hälften:
   - Katalog (Übungen, Progressionen, Workouts, Wochenplan) → später Payload-CMS
   - Nutzerdaten (Sessions, Aktivitäten, Stand) → lokal (IndexedDB) + Sync
   ────────────────────────────────────────────────────────────────────────── */

export type ExerciseId = string;
export type ProgressionId = string;
export type WorkoutId = string;
export type RoutineItemId = string;
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type Block = "skill" | "strength" | "core" | "accessory" | "extra";

/* ── Katalog ─────────────────────────────────────────────────────────────── */

export interface Exercise {
  id: ExerciseId;
  name: string;
  unit: "reps" | "seconds";
  weighted: boolean;            // Zusatzgewicht erfassbar
  perSide: boolean;             // Werte gelten pro Seite
  technique: { setup: string; execution: string; faults: string; scaling: string };
  media: { sketch?: string; videoQuery?: string };
  /** bis zu drei kurze Kernpunkte für den Blick zwischen zwei Sätzen (src/seed/coaching.json) */
  cues?: string[];
  /** Hauptmuskeln bzw. Schwerpunkte, wichtigste zuerst */
  muscles?: string[];
}

/** Vorgabe einer Stufe. Gehört zur Progression, nicht zur Übung: Dieselbe Übung
    kann in einem anderen Plan andere Ziele haben. */
export interface Target {
  label: string;                // Originaltext, z. B. "4 × 6–8"
  sets: number;
  min?: number;                 // fehlt bei „max“-Vorgaben
  max?: number;
  restSec: number;
  unlockAt: number | null;      // jeder Satz ≥ unlockAt in 2 Einheiten → nächste Stufe
}

/** Körperregion einer Progression – gruppiert den Skill-Tree */
export type Region = "pull" | "push" | "core" | "legs";
export const REGIONS: { id: Region; label: string; detail: string }[] = [
  { id: "pull", label: "Ziehen", detail: "Rücken, Bizeps, Griff" },
  { id: "push", label: "Drücken", detail: "Brust, Schultern, Trizeps" },
  { id: "core", label: "Rumpf", detail: "Bauch, Hüftbeuger" },
  { id: "legs", label: "Beine", detail: "Oberschenkel, Gesäß, Waden" },
];

export interface Progression {
  id: ProgressionId;
  /** Anzeigename (der Weg, z. B. „Muscle-up · Zugkraft“); fehlt = Name der letzten Stufe */
  name?: string;
  region?: Region;
  steps: { exercise: ExerciseId; target: Target }[];
}

export interface RoutineItem {
  id: RoutineItemId;
  name: string;
  detail: string;
  cardio?: boolean;             // öffnet die Cardio-Erfassung statt eines Häkchens
}

export interface Workout {
  id: WorkoutId;
  name: string;
  focus: string;
  /** Array-Reihenfolge = Trainingsreihenfolge. v1 brauchte dafür `ord`.
      `sets` (nur im eigenen Plan) überschreibt die Satzzahl der Stufe. `exercise` (nur im eigenen
      Plan) hält eine feste Stufe der Leiter, z. B. normale Liegestütze, obwohl die eigene Stufe
      schon weiter ist – sie wächst nicht mit und schaltet nichts frei. */
  slots: { block: Block; progression: ProgressionId; sets?: number; reason?: string; exercise?: ExerciseId; goal?: SlotGoal }[];
  warmup: RoutineItem[];
  cooldown: RoutineItem[];
  /** nur im eigenen Plan: selbst angelegt (statt aus dem Katalog/Generator) */
  custom?: boolean;
  /** nur im eigenen Plan: gelöscht – bleibt für Namen und Reihenfolge im Verlauf erhalten */
  archived?: boolean;
  /** Runden-Blöcke nach den Leiter-Übungen (nur im eigenen Plan) */
  circuits?: Circuit[];
}

/** Vorgabe des Coachs für die nächste Einheit: Wert je Satz (Wdh. oder Sekunden) und Zusatzgewicht.
    Gilt nur für `exercise` – nach einem Stufenwechsel passt der Wert nicht mehr. */
export interface SlotGoal { exercise: ExerciseId; value: number; weightKg?: number }

export type CircuitId = string;
/** Runden-Block, z. B. Cindy: feste Übungen mit fester Zahl je Runde – bewusst unabhängig von den
    Leiterstufen. amrap = so viele Runden wie möglich in `minutes`; rounds = `rounds` Runden auf Zeit.
    `reps` gilt bei Halteübungen (unit seconds) als Sekunden. */
export interface Circuit {
  id: CircuitId;
  name: string;
  mode: "amrap" | "rounds";
  minutes?: number;
  rounds?: number;
  items: { exercise: ExerciseId; reps: number }[];
}
/** Ergebnis eines Runden-Blocks in der Einheit: AMRAP = Runden + angefangene Wiederholungen,
    feste Runden = Zeit in Sekunden */
export interface CircuitResult { id: CircuitId; rounds: number; reps?: number; durationSec?: number }

export interface Catalog {
  schema: 1;
  exercises: Exercise[];
  progressions: Progression[];
  workouts: Workout[];
  weekplan: Partial<Record<Weekday, WorkoutId>>;
  /* v3, aus Payload (fehlen sie, nutzt die App die mitgelieferten Seed-Daten) */
  meta?: Record<ExerciseId, ExerciseMeta>;
  skills?: Skill[];
  splits?: SplitTemplate[];
  assessment?: AssessmentData;
  templates?: Template[];
}

/** Vorlage aus der Bibliothek: ein ganzer Plan (mehrere Workouts + Wochentage) oder ein einzelnes
    Workout. Slots zeigen auf Progressionen – übernommen startet sie auf der aktuellen Stufe. */
export interface Template {
  id: string;
  kind: 'plan' | 'workout';
  name: string;
  description: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  minutes: number;
  equipment: Equipment[];
  days?: number;
  workouts: Workout[];
  weekplan?: Partial<Record<Weekday, WorkoutId>>;
}

/* ── Nutzerdaten ─────────────────────────────────────────────────────────── */

/** Persönlicher Plan (pro Person, synchronisiert). Fehlt er, gilt der Plan aus dem Katalog –
    so bleibt jeder bestehende Plan unverändert, bis die Person ihn selbst ändert. */
export interface Plan {
  id: string;                   // „main“ – später evtl. mehrere
  version: number;              // jede bestätigte Änderung +1
  name: string;
  source: "catalog" | "generated" | "custom";
  workouts: Workout[];          // gleiche Form wie im Katalog; Workout-IDs sind Plan-Schlüssel
  weekplan: Partial<Record<Weekday, WorkoutId>>;
  /** Eingaben, aus denen der Plan erzeugt wurde (Generator) */
  inputs?: { skills: string[]; equipment: string[]; days: Weekday[]; minutes: number; split?: string };
  /** Einschätzung des KI-Coachs, aus der dieser Plan entstand (auf allen Geräten sichtbar) */
  coach?: CoachReport;
  updatedAt?: number;
}

/** Einschätzung des KI-Coachs: was die Daten und Notizen zeigen und was daraus folgt */
export interface CoachReport {
  at: number;                   // Zeitpunkt der Auswertung (ms)
  /** Fingerabdruck der Eingaben (Ziele, Tage, Geräte, Phasen) – ändert er sich, wird neu geplant */
  basis: string;
  summary: string;
  observations: { kind: CoachObservation; text: string }[];
  tips: { title: string; text: string }[];
  skills: { skill: SkillId; when: "now" | "soon" | "later"; reason: string }[];
  /** was die Prüfung gefunden hat: korrigierte Punkte und Hinweise, die bleiben */
  fixed: number;
  warnings: string[];
  /** rules = der Vorschlag der KI hielt der Prüfung nicht stand, der Plan kommt aus dem Regelwerk */
  source: "ai" | "rules";
}
export const COACH_OBSERVATIONS = ["progress", "plateau", "pain", "recovery", "volume", "note"] as const;
export type CoachObservation = (typeof COACH_OBSERVATIONS)[number];


export interface SetLog {
  exercise: ExerciseId;         // die Historie folgt der Übung, egal wo sie im Plan steht
  progression: ProgressionId;   // Kontext: über welchen Slot sie trainiert wurde
  set: number;                  // Satznummer ab 1 (Lücken möglich)
  value: number;                // Wiederholungen oder Sekunden, je nach Übung
  weightKg?: number;
  attempts?: number;            // neu: Versuche, wenn nur Treffer gezählt werden
  note?: string;
}

/** Höchstlänge einer Notiz (Satz oder Einheit) – App und Server prüfen dasselbe */
export const NOTE_MAX = 500;
/** höchstens so viele Ziele gleichzeitig (mehr verteilt der Generator nicht sinnvoll aufs Zeitbudget) – gilt in App und Sync-Prüfung */
export const MAX_GOALS = 5;

export interface Session {
  id: string;                   // deterministisch `${date}-${workout}` → Import wiederholbar
  date: string;                 // YYYY-MM-DD, lokales Datum
  workout: WorkoutId;
  durationSec?: number;
  sets: SetLog[];
  skipped: ExerciseId[];
  routineDone: RoutineItemId[];
  /** Tagesanpassung: nur für diese Einheit hinzugefügte bzw. weggelassene Leitern */
  added?: ProgressionId[];
  removed?: ProgressionId[];
  /** heute geplante Satzzahl je Progression, wenn vom Ziel abgewichen wurde (± in der Ansicht) */
  setPlan?: Record<ProgressionId, number>;
  /** Freitext zur ganzen Einheit, z. B. „schlecht geschlafen, Schulter links zwickt“ */
  note?: string;
  /** Ergebnisse der Runden-Blöcke */
  circuits?: CircuitResult[];
  /** letzte Änderung in ms – Grundlage für den Sync */
  updatedAt?: number;
  /** gelöscht: bleibt als leere Markierung erhalten, damit das Löschen per Sync auf allen Geräten ankommt */
  deleted?: boolean;
}

/** Cardio-Arten (selbst eintragbar); dazu „workout“ (z. B. Cindy, nur Bestand) und „challenge“ */
export const CARDIO_KINDS = ["run", "ride", "walk", "hike", "swim", "row", "climb", "jumprope", "other"] as const;
export type CardioKind = (typeof CARDIO_KINDS)[number];
export const ACTIVITY_KINDS = [...CARDIO_KINDS, "workout", "challenge"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
/** welche Angaben je Cardio-Art sinnvoll sind (Minuten immer) */
export const CARDIO_FIELDS: Record<CardioKind, { km?: boolean; hm?: boolean }> = {
  run: { km: true, hm: true }, ride: { km: true, hm: true }, walk: { km: true }, hike: { km: true, hm: true },
  swim: { km: true }, row: { km: true }, climb: {}, jumprope: {}, other: { km: true },
};

export interface Activity {
  id: string;
  date: string;
  kind: ActivityKind;
  name?: string;                // z. B. „Cindy“, bei Challenges der Name der Vorlage
  durationMin?: number;
  distanceKm?: number;
  elevationM?: number;
  rounds?: number;
  /** Challenge: Vorlage, Ergebnis (Wiederholungen oder Sekunden), gestoppte Zeit, Teilsätze */
  challenge?: ChallengeId;
  value?: number;
  durationSec?: number;
  parts?: number[];
  note?: string;
  /** letzte Änderung in ms – Grundlage für den Sync */
  updatedAt?: number;
}

export type ChallengeId = string;
/** Challenge-Vorlage: Selbsttest neben dem Plan (zählt nicht ins Plan-Volumen, nicht in die Serie).
    amrap = so viele wie möglich in `seconds`; fortime = `target` Wiederholungen auf Zeit;
    max = ein Satz bis zum Ende (Wiederholungen oder Haltezeit, je nach `unit`). */
export interface Challenge {
  id: ChallengeId;
  name: string;
  kind: "amrap" | "fortime" | "max";
  unit: "reps" | "seconds";
  /** Übung für Clip und Technik (optional – nicht jede Challenge hat eine Katalog-Übung) */
  exercise?: ExerciseId;
  seconds?: number;
  target?: number;
  /** selbst angelegt (Nutzerstand, synchronisiert) */
  custom?: boolean;
}

/** Profil: Eingaben für Skill- und Planvorschläge. Fehlt es, gibt es noch keine Ziele. */
export interface Profile {
  goals: SkillId[];             // 0–3 Ziel-Skills
  equipment: Equipment[];       // vorhandene Geräte (floor/wall gelten immer)
  days: Weekday[];              // gewünschte Trainingstage
  minutes: number;              // Budget je Einheit inkl. Warm-up
  split?: string;               // Split-Vorlage; fehlt = automatisch (suggestSplits)
  /** letzter Kurztest: Ergebnis je Test-ID (Wdh., Sekunden oder Level-Index) */
  assessment?: { date: string; results: Record<string, number> };
  /** Körpergewicht: macht Sätze mit und ohne Zusatzgewicht vergleichbar */
  bodyweightKg?: number;
  /** Coach-Pläne erst nach Bestätigung übernehmen (fehlt = der Coach plant selbstständig) */
  confirmPlans?: boolean;
}
export const BODYWEIGHT = { min: 30, max: 250, fallback: 75 } as const;

/** Phase: Zeitraum, in dem der Plan anders gilt. `to` fehlt = bis auf Weiteres (bis „Beenden“). */
export type PhaseKind = "pause" | "vacation" | "injury" | "equipment";
export interface Phase {
  id: string;                   // z. B. "2026-10-14-injury"
  kind: PhaseKind;
  from: string;                 // YYYY-MM-DD
  to?: string;                  // letzter Tag (inklusive)
  tendons?: BodyArea[];         // Verletzung: betroffene Gelenke und Muskelbereiche (Feldname historisch)
  equipment?: Equipment[];      // Equipment-Phase: was in dieser Zeit da ist
  note?: string;
}

export interface UserState {
  /** aktuelle Stufe je Progression – als Übungs-ID, nicht als Index */
  current: Record<ProgressionId, ExerciseId>;
  paused: ProgressionId[];
  profile?: Profile;
  phases?: Phase[];
  /** eigene Challenges (zusätzlich zu den Vorlagen) */
  challenges?: Challenge[];
  /** letzte Änderung in ms – Grundlage für den Sync */
  updatedAt?: number;
}

export interface Dataset {
  schema: 1;
  source: { app: "v1"; exportVersion: number | null; exportedAt: string | null };
  sessions: Session[];
  activities: Activity[];
  state: UserState;
}

/* ── v3-Prototyp: Training aus Skills (Generator, src/domain/generator.ts) ── */

export type Equipment = "bar" | "rings" | "parallettes" | "dip-bars" | "band" | "box" | "weight" | "pole" | "ab-wheel" | "floor" | "wall";
/** kleines, festes Set an Bewegungsmustern – Grundlage für ausgeglichene Pläne */
export type Pattern = "vertical-pull" | "horizontal-pull" | "vertical-push" | "horizontal-push" | "squat" | "hinge" | "core" | "isolation" | "conditioning";
export type Tendon = "wrist" | "elbow" | "shoulder" | "knee" | "hip" | "back" | "ankle";
/** alle Gelenke/Bereiche mit Belastungsangabe – Reihenfolge von oben nach unten (Auswahl bei Verletzung) */
export const TENDONS: Tendon[] = ["shoulder", "elbow", "wrist", "back", "hip", "knee", "ankle"];
/** Muskelbereiche für Verletzungen (Zerrung, Prellung) – aus Bewegungsmuster und Übung abgeleitet
    (logic.ts musclesOf), bewusst nicht in der Folgetag-Regel des Generators */
export type MuscleArea = "chest" | "upperBack" | "arms" | "abs" | "thigh" | "calf";
export const MUSCLE_AREAS: MuscleArea[] = ["chest", "upperBack", "arms", "abs", "thigh", "calf"];
/** betroffener Bereich einer Verletzung: Gelenk/Sehne oder Muskelbereich */
export type BodyArea = Tendon | MuscleArea;

export interface ExerciseMeta {
  /** Alternativen – jede eine Liste nötiger Geräte; floor und wall gelten als immer vorhanden */
  equipment: Equipment[][];
  pattern: Pattern;
  difficulty: number;            // 1–5
  stress: Partial<Record<Tendon, number>>; // 0–2 je Sehne
  unsure?: string;               // fachlich zu prüfen
}

export type SkillId = string;
export interface Skill {
  id: SkillId;
  name: string;
  /** Leitern, die den Skill selbst trainieren (Skill-Slots) */
  targets: ProgressionId[];
  /** Leitern, die immer mittrainiert werden (z. B. Bar Dips für den Muscle-up) */
  support: ProgressionId[];
  /** Kraft-Voraussetzungen: andere Leiter mindestens auf Stufe minStep (0-basiert) */
  prerequisites: { progression: ProgressionId; minStep: number }[];
}

/** Split-Vorlage: ein Thema je Trainingstag mit erlaubten Regionen (src/seed/splits.json) */
/** Kurztest: Tests und je Leiter die Schwellen (thresholds[i] = Mindestwert für Stufe i+1) */
export interface AssessmentData {
  tests: { id: string; name: string; unit: 'reps' | 'seconds' | 'level'; levels?: string[] }[]
  rules: { progression: ProgressionId; test: string; thresholds: number[] }[]
}

export interface SplitTemplate { id: string; name: string; themes: { id: string; name: string; regions: Region[] }[] }

export interface GeneratorInput {
  skills: SkillId[];              // 1–3 Ziel-Skills
  /** Split-Vorlage (Anzahl Themen = Anzahl Tage); fehlt = Generator bildet Tagesthemen selbst */
  split?: string;
  equipment: Equipment[];
  days: Weekday[];                // Trainingstage
  minutes: number;                // Budget je Einheit inkl. Warm-up
  /** aktuelle Stufe (0-basiert) je Progression; fehlt = 0 */
  current: Record<ProgressionId, number>;
  /** Leitern aus dem bisherigen Plan: beim Auffüllen bevorzugt, damit ein Vorschlag nicht ohne Not
      Gewohntes streicht (Kontinuität); fehlt = keine Vorliebe */
  keep?: ProgressionId[];
  /** pausierte Leitern (Verletzung, fehlendes Gerät): werden nicht eingeplant */
  paused?: ProgressionId[];
}

export type SlotKind = "skill" | "support" | "prerequisite" | "base" | "balance";
export interface PlanSlot {
  progression: ProgressionId;
  exercise: ExerciseId;
  kind: SlotKind;
  block: Block;
  sets: number;
  minutes: number;
  reason: string;                 // kurze Begründung, z. B. „Muscle-up“, „Ausgleich Druck“
}
export interface PlanDay { day: Weekday; restBefore: number; theme?: string; slots: PlanSlot[]; minutes: number }
export interface GeneratedPlan { days: PlanDay[]; warnings: string[] }
