/* Trainingslogik der v2-App – rein funktional, ohne React, DOM oder Speicher.
   Die Oberfläche ruft diese Funktionen auf; getestet wird direkt mit node --test. */
import type {
  Activity, Block, Catalog, Challenge, ChallengeId, Equipment, Exercise, ExerciseId, Plan, Profile, Progression, ProgressionId, Region, Session, SetLog,
  Skill, SkillId, Target, UserState, Weekday, Workout, WorkoutId, Circuit, CircuitId, CircuitResult, GeneratedPlan, GeneratorInput, SplitTemplate, Phase, PhaseKind, Tendon, ExerciseMeta, Template, MuscleArea, BodyArea, Pattern, SlotGoal, CoachReport,
} from '../domain/model.ts'
import { assignThemes, restDays, usable } from '../domain/generator.ts'
import { slotMinutes, WARMUP_MIN } from '../domain/generator.ts'
import { suggestSkills, suggestSplits, type SkillSuggestion } from '../domain/assessment.ts'
import { ACTIVITY_KINDS, BODYWEIGHT, MAX_GOALS, MUSCLE_AREAS, NOTE_MAX, REGIONS, TENDONS } from '../domain/model.ts'
import { intl, t, tn, type Key } from './i18n/index.ts'

export { NOTE_MAX }

export const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** Beschriftungen als Objekte mit Gettern: lesen immer in der aktuellen Sprache (i18n) */
function labels<K extends string>(keys: readonly K[], key: (k: K) => string): Record<K, string> {
  return Object.defineProperties({} as Record<K, string>,
    Object.fromEntries(keys.map(k => [k, { get: () => t(key(k) as Key), enumerable: true }])))
}
export const WEEKDAY_SHORT = labels(WEEKDAYS, d => `logic.weekday.${d}`)
export const WEEKDAY_LONG = labels(WEEKDAYS, d => `logic.weekdayLong.${d}`)
export const regionLabel = (id: Region | 'other' | undefined) => t(`logic.region.${id ?? 'other'}` as Key)
export const regionDetail = (id: Region | 'other' | undefined) => t(`logic.regionDetail.${id ?? 'other'}` as Key)
/** Zahl im Format der Sprache (Dezimalkomma im Deutschen) */
export const fmtNum = (n: number) => n.toLocaleString(intl())
/** Anzeige-Reihenfolge: Woche beginnt Montag */
export const WEEK_ORDER: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

/** Lokales Datum YYYY-MM-DD. Nie toISOString – UTC verschiebt den Tag nach Mitternacht. */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const weekdayOf = (date: string): Weekday => WEEKDAYS[new Date(`${date}T12:00`).getDay()]
/** Einheit-ID: Datum + Workout; dasselbe Workout ein weiteres Mal am selben Tag bekommt „-2“, „-3“ … */
export const sessionId = (date: string, workout: WorkoutId, n = 1) => (n > 1 ? `${date}-${workout}-${n}` : `${date}-${workout}`)
/** jüngste Einheit dieses Workouts an diesem Tag (höchste Nummer, gelöschte zählen nicht) */
export function latestSessionId(sessions: Map<string, Session> | Session[], date: string, workout: WorkoutId): { id: string; n: number } {
  const has = (id: string) => { const s = sessions instanceof Map ? sessions.get(id) : sessions.find(x => x.id === id); return !!s && !s.deleted }
  let n = 1
  while (n < 50 && has(sessionId(date, workout, n + 1))) n++
  return { id: sessionId(date, workout, n), n }
}

/* ── Katalog ─────────────────────────────────────────────────────────────── */

export interface Index {
  catalog: Catalog
  exercises: Map<ExerciseId, Exercise>
  progressions: Map<ProgressionId, Progression>
  workouts: Map<WorkoutId, Workout>
}
/** Katalog mit dem eigenen Plan überlagert: dessen Workouts und Wochenplan statt der aus dem Katalog.
    Slots mit Leitern, die der Katalog nicht (mehr) kennt, fallen weg. Ohne Plan: der Katalog unverändert. */
export function effectiveCatalog(catalog: Catalog, plan: Plan | null | undefined): Catalog {
  // ohne eigenen Plan: Katalog-Workouts ohne Wochentage – der Wochenplan im Katalog ist der
  // Rhythmus aus v1 und gehört niemandem sonst; Tage entstehen erst im Onboarding bzw. Plan
  if (!plan || !plan.workouts.length) return catalog.weekplan && Object.keys(catalog.weekplan).length ? { ...catalog, weekplan: {} } : catalog
  const known = new Set(catalog.progressions.map(p => p.id))
  return { ...catalog, workouts: plan.workouts.map(w => ({ ...w, slots: w.slots.filter(s => known.has(s.progression)) })), weekplan: plan.weekplan }
}

/** Anzeigename einer Progression: eigener Name, sonst die letzte Stufe */
export function progressionName(ix: Index, pid: ProgressionId): string {
  const p = ix.progressions.get(pid)
  if (!p) return pid
  return p.name ?? ix.exercises.get(p.steps[p.steps.length - 1]?.exercise)?.name ?? pid
}

/** Plan aus dem Katalog als Ausgangspunkt für eigene Änderungen (gleiche Workouts, noch keine Tage) */
export const planFromCatalog = (catalog: Catalog): Plan => ({
  id: 'main', version: 1, name: 'Mein Plan', source: 'catalog',
  workouts: structuredClone(catalog.workouts), weekplan: {},
})
/** Katalog-Workouts auf die gewählten Trainingstage verteilen (der Reihe nach, bei mehr Tagen als
    Workouts wieder von vorn) – Onboarding ohne Ziele */
export function planForDays(catalog: Catalog, days: Weekday[]): Plan {
  const plan = planFromCatalog(catalog)
  const order = [...days].sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b))
  const ws = plan.workouts.filter(w => !w.archived)
  if (ws.length) order.forEach((d, i) => { plan.weekplan[d] = ws[i % ws.length].id })
  return plan
}

/* ── Eigener Plan bearbeiten (jede Änderung ergibt einen neuen Plan, gespeichert wird in useTraining) ── */

/** stabiler Key aus dem Namen: Kleinbuchstaben, Umlaute ausgeschrieben, eindeutig im Plan */
export function workoutKey(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const base = name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'workout'
  let key = base, n = 2
  while (used.has(key)) key = `${base}-${n++}`
  return key
}
/** Fokuszeile aus den Körperregionen der Slots, z. B. „Ziehen · Rumpf“ */
export function focusOf(ix: Index, slots: { progression: ProgressionId }[]): string {
  const regions = new Set(slots.map(sl => ix.progressions.get(sl.progression)?.region).filter(Boolean))
  return REGIONS.filter(r => regions.has(r.id)).map(r => regionLabel(r.id)).join(' · ') || t('logic.customWorkout')
}
/** neues eigenes Workout (ohne Warm-up/Cool-down, solange keins übernommen wird) */
export function newWorkout(ix: Index, name: string, slots: Workout['slots'], from?: Workout): Workout {
  return {
    id: workoutKey(name, ix.workouts.keys()), name: name.trim().slice(0, 80) || t('logic.customWorkout'), focus: focusOf(ix, slots),
    slots, warmup: from ? structuredClone(from.warmup) : [], cooldown: from ? structuredClone(from.cooldown) : [], custom: true,
  }
}
/** heutige Einheit als neues Workout: angepasste Übungsliste, Satzzahlen des Tages, Warm-up/Cool-down des Ausgangs-Workouts */
export function workoutFromDay(ix: Index, workout: WorkoutId, s: Session | undefined, name: string): Workout {
  const slots = daySlots(ix, workout, s).map(({ added, ...sl }) => {
    const sets = s?.setPlan?.[sl.progression] ?? sl.sets
    return { block: added ? 'strength' as const : sl.block, progression: sl.progression, ...(sets ? { sets } : {}) }
  })
  return newWorkout(ix, name, slots, ix.workouts.get(workout))
}
/** Workout einfügen oder ersetzen (gleiche id) */
export const withWorkout = (plan: Plan, w: Workout): Plan => ({
  ...plan, workouts: plan.workouts.some(x => x.id === w.id) ? plan.workouts.map(x => (x.id === w.id ? w : x)) : [...plan.workouts, w],
})
/** Workout löschen: bleibt als gelöscht markiert (Verlauf kennt Namen und Reihenfolge weiter), fällt aus dem Wochenplan */
export const withoutWorkout = (plan: Plan, id: WorkoutId): Plan => ({
  ...plan,
  workouts: plan.workouts.map(w => (w.id === id ? { ...w, archived: true } : w)),
  weekplan: Object.fromEntries(Object.entries(plan.weekplan).filter(([, w]) => w !== id)),
})
/** Slot im Workout ändern, verschieben, entfernen, anhängen – eigene Workouts bekommen die Fokuszeile neu */
type Slots = Workout['slots']
const reslot = (ix: Index, w: Workout, slots: Slots): Workout => ({ ...w, slots, ...(w.custom ? { focus: focusOf(ix, slots) } : {}) })
export const withSlotSets = (ix: Index, w: Workout, pid: ProgressionId, sets: number): Workout =>
  reslot(ix, w, w.slots.map(sl => (sl.progression === pid ? { ...sl, sets: Math.min(10, Math.max(1, sets)) } : sl)))
export function movedSlot(ix: Index, w: Workout, pid: ProgressionId, by: -1 | 1): Workout {
  const i = w.slots.findIndex(sl => sl.progression === pid), j = i + by
  if (i < 0 || j < 0 || j >= w.slots.length) return w
  const slots = [...w.slots];[slots[i], slots[j]] = [slots[j], slots[i]]
  return reslot(ix, w, slots)
}
export const withoutSlot = (ix: Index, w: Workout, pid: ProgressionId): Workout => reslot(ix, w, w.slots.filter(sl => sl.progression !== pid))
export const withSlot = (ix: Index, w: Workout, pid: ProgressionId): Workout =>
  w.slots.some(sl => sl.progression === pid) ? w : reslot(ix, w, [...w.slots, { block: 'strength', progression: pid }])

/** Wochentag belegen (oder mit undefined freigeben) */
export function withDay(plan: Plan, day: Weekday, id: WorkoutId | undefined): Plan {
  const weekplan = { ...plan.weekplan }
  if (id) weekplan[day] = id; else delete weekplan[day]
  return { ...plan, weekplan }
}
/** Leitern zur Auswahl (Übung hinzufügen), nach Körperregion gruppiert, mit aktueller Stufe */
export function ladderChoices(ix: Index, user: UserState, exclude: Iterable<ProgressionId> = []) {
  const skip = new Set(exclude)
  const all = [...ix.progressions.values()].filter(p => !skip.has(p.id) && p.steps.length)
  return [...REGIONS.map(r => ({ id: r.id as string, label: regionLabel(r.id) })), { id: 'other', label: regionLabel('other') }].map(g => ({
    ...g,
    items: all.filter(p => (p.region ?? 'other') === g.id).map(p => {
      const step = currentStep(ix, user, p.id)
      return { pid: p.id, name: step.exercise.name, sub: t('logic.stageTarget', { i: step.index + 1, n: step.total, target: step.target.label }), exercise: step.exercise }
    }),
  })).filter(g => g.items.length)
}

export function indexCatalog(catalog: Catalog): Index {
  return {
    catalog,
    exercises: new Map(catalog.exercises.map(e => [e.id, e])),
    progressions: new Map(catalog.progressions.map(p => [p.id, p])),
    workouts: new Map(catalog.workouts.map(w => [w.id, w])),
  }
}

export interface Step { index: number; total: number; exercise: Exercise; target: Target; next?: Exercise; prev?: Exercise
  /** Ziel der nächsten Stufe – Sätze mit Zusatzgewicht zählen ab deren Mindestwert als geschafft */
  nextTarget?: Target }
/** Aktuelle Stufe einer Progression. Ohne Eintrag (oder wenn die Übung nicht mehr
    in der Progression steht) gilt die erste Stufe. */
/** Stufe eines Slots: die feste Übung, wenn eine gesetzt ist (und noch in der Leiter steht),
    sonst die aktuelle Stufe */
export function slotStep(ix: Index, state: UserState, sl: { progression: ProgressionId; exercise?: ExerciseId }): Step & { fixed?: boolean } {
  const p = ix.progressions.get(sl.progression)!
  const at = sl.exercise ? p.steps.findIndex(s => s.exercise === sl.exercise) : -1
  if (at < 0) return currentStep(ix, state, sl.progression)
  return { ...currentStep(ix, { ...state, current: { ...state.current, [sl.progression]: sl.exercise! } }, sl.progression), fixed: true }
}
/** feste Stufe setzen (oder mit undefined wieder mitwachsen lassen); legt den Slot bei Bedarf an */
export function withSlotExercise(ix: Index, w: Workout, pid: ProgressionId, exercise: ExerciseId | undefined): Workout {
  const base = withSlot(ix, w, pid)
  return reslot(ix, base, base.slots.map(sl => {
    if (sl.progression !== pid) return sl
    const { exercise: _old, ...rest } = sl
    return exercise ? { ...rest, exercise } : rest
  }))
}

export function currentStep(ix: Index, state: UserState, pid: ProgressionId): Step {
  const p = ix.progressions.get(pid)!
  const found = p.steps.findIndex(s => s.exercise === state.current[pid])
  const index = found < 0 ? 0 : found
  const ex = (i: number) => (p.steps[i] ? ix.exercises.get(p.steps[i].exercise) : undefined)
  return { index, total: p.steps.length, exercise: ex(index)!, target: p.steps[index].target, next: ex(index + 1), prev: ex(index - 1), nextTarget: p.steps[index + 1]?.target }
}

/** Wochentage, an denen ein Workout laut Plan dran ist (Montag zuerst) */
export const plannedDays = (ix: Index, workout: WorkoutId) =>
  WEEK_ORDER.filter(d => ix.catalog.weekplan[d] === workout)

/** Workouts in Wochenreihenfolge ihres ersten Plantags (gelöschte nicht) */
export function workoutsInWeekOrder(ix: Index): Workout[] {
  const first = (w: Workout) => { const d = plannedDays(ix, w.id)[0]; return d ? WEEK_ORDER.indexOf(d) : 99 }
  return [...ix.workouts.values()].filter(w => !w.archived).sort((a, b) => first(a) - first(b))
}

const trained = (s: Session) => s.sets.length > 0 || s.durationSec !== undefined || !!s.circuits?.length

/** Workouts für die Schnellauswahl: das heutige zuerst, dann nach letzter Einheit (neueste zuerst),
    nie trainierte in Wochenreihenfolge – höchstens n */
export function recentWorkouts(ix: Index, sessions: Session[], today: WorkoutId, n = 5): Workout[] {
  const last = new Map<WorkoutId, string>()
  for (const s of sessions) if (!s.deleted && trained(s) && (last.get(s.workout) ?? '') < s.date) last.set(s.workout, s.date)
  const order = workoutsInWeekOrder(ix)
  return [...order].sort((a, b) =>
    Number(b.id === today) - Number(a.id === today)
    || (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '')
    || order.indexOf(a) - order.indexOf(b)).slice(0, n)
}

/** Empfehlung: laut Wochenplan; an freien Tagen das Workout mit der längsten Pause */
export function recommendWorkout(ix: Index, sessions: Session[], date: string): WorkoutId {
  const planned = ix.catalog.weekplan[weekdayOf(date)]
  if (planned) return planned
  const last = (w: WorkoutId) => sessions.filter(s => s.workout === w && s.date < date && trained(s))
    .reduce((m, s) => (s.date > m ? s.date : m), '')
  return workoutsInWeekOrder(ix).map(w => w.id).sort((a, b) => (last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0))[0]
}

/* ── Historie ────────────────────────────────────────────────────────────── */

export const setsOf = (s: Session | undefined, exercise: ExerciseId): SetLog[] =>
  (s?.sets ?? []).filter(x => x.exercise === exercise).sort((a, b) => a.set - b.set)

/** Letzte Einheit vor `before`, in der die Übung trainiert wurde – egal über welchen Slot */
export function lastPerformance(sessions: Session[], exercise: ExerciseId, before: string) {
  const s = sessions.filter(x => x.date < before && x.sets.some(y => y.exercise === exercise))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  return s ? { date: s.date, sets: setsOf(s, exercise) } : null
}

/* Zusatzgewicht: 8 Klimmzüge mit +10 kg sind schwerer als 10 ohne. Verglichen wird deshalb nicht die
   Zahl, sondern der Gegenwert ohne Gewicht: dieselbe geschätzte Maximalkraft nach Epley
   (Last × (1 + Wdh./30)), zurückgerechnet auf Körpergewicht. Halteübungen: Zeit × Last. */
/** Anteil des Körpergewichts, den das Bewegungsmuster bewegt (Schätzwerte) */
const BODY_SHARE: Record<Pattern, number> = {
  'vertical-pull': 1, 'vertical-push': 0.95, 'horizontal-push': 0.65, 'horizontal-pull': 0.6,
  squat: 0.85, hinge: 0.7, core: 0.5, isolation: 0.4, conditioning: 0.8,
}
/** Grundlast einer Übung in kg: Körpergewicht aus dem Profil × Anteil des Musters */
export const baseLoad = (ix: Index, user: UserState | undefined, exercise: ExerciseId): number =>
  (user?.profile?.bodyweightKg ?? BODYWEIGHT.fallback) * (BODY_SHARE[ix.catalog.meta?.[exercise]?.pattern as Pattern] ?? 0.9)
/** Gegenwert eines Satzes ohne Zusatzgewicht (Wdh. bzw. Sekunden); ohne Gewicht der Wert selbst */
export function setScore(x: SetLog, unit: Exercise['unit'], base: number): number {
  if (!x.weightKg || base <= 0) return x.value
  const ratio = (base + x.weightKg) / base
  return unit === 'seconds' ? x.value * ratio : 30 * (ratio * (1 + x.value / 30) - 1)
}
/** Gegenwert mehrerer Sätze, gerundet */
export const setsScore = (sets: SetLog[], unit: Exercise['unit'], base: number) => Math.round(sets.reduce((n, x) => n + setScore(x, unit, base), 0))
const weighted = (...lists: SetLog[][]) => lists.some(l => l.some(x => !!x.weightKg))

/** Satz erfüllt die Freischalt-Schwelle: Wert ≥ unlockAt – oder mit Zusatzgewicht mindestens der
    Mindestwert der nächsten Stufe (8 Dips mit +10 kg sind härter als 12 ohne; vorher schaltete das nie frei) */
export function meetsUnlock(x: SetLog, target: Target, next?: Target): boolean {
  if (target.unlockAt == null) return false
  return x.value >= target.unlockAt || (!!x.weightKg && next?.min != null && x.value >= next.min)
}

/** Freischaltung: die letzten zwei vollständigen Einheiten dieser Übung mit jedem
    Satz erfüllt (meetsUnlock). Vollständig = mindestens so viele Sätze wie vorgegeben. */
export function readyToProgress(sessions: Session[], exercise: ExerciseId, target: Target, next?: Target): boolean {
  if (target.unlockAt == null) return false
  const complete = [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(s => setsOf(s, exercise)).filter(sets => sets.length >= target.sets)
  return complete.length >= 2 && complete.slice(-2).every(sets => sets.every(x => meetsUnlock(x, target, next)))
}

/* ── Heutige Einheit ─────────────────────────────────────────────────────── */

/** Satzzahl heute: Abweichung des Tages → Vorgabe im eigenen Workout → Ziel der Stufe */
export const plannedSets = (s: Session | undefined, pid: ProgressionId, target: Target, slotSets?: number) =>
  s?.setPlan?.[pid] ?? slotSets ?? target.sets

export type DaySlot = Workout['slots'][number] & { added?: boolean }
/** Slots der heutigen Einheit: das Workout ohne weggelassene, plus für heute hinzugefügte Leitern */
export function daySlots(ix: Index, workout: WorkoutId, s: Session | undefined): DaySlot[] {
  const base = (ix.workouts.get(workout)?.slots ?? []).filter(sl => !s?.removed?.includes(sl.progression))
  const have = new Set(base.map(sl => sl.progression))
  const extra = (s?.added ?? []).filter(pid => ix.progressions.has(pid) && !have.has(pid))
    .map((pid): DaySlot => ({ block: 'extra', progression: pid, added: true }))
  return [...base, ...extra]
}

export type SlotState = 'open' | 'done' | 'skipped' | 'paused'
export function slotState(s: Session | undefined, exercise: ExerciseId, planned: number, paused: boolean): SlotState {
  if (paused) return 'paused'
  if (s?.skipped.includes(exercise)) return 'skipped'
  return setsOf(s, exercise).length >= planned ? 'done' : 'open'
}

export function emptySession(date: string, workout: WorkoutId): Session {
  return { id: sessionId(date, workout), date, workout, sets: [], skipped: [], routineDone: [] }
}
const touch = (s: Session): Session => ({ ...s, updatedAt: Date.now() })
/** Einheit löschen: Inhalt weg, Markierung bleibt (wird wie jede Änderung synchronisiert) */
/** (ID der Einheit behalten – zweite Einheit am Tag hat „-2“, sonst träfe die Markierung die erste) */
export const deletedSession = (s: Session): Session => touch({ ...emptySession(s.date, s.workout), id: s.id, deleted: true })
/** Training abbrechen: Stand vor dem Start wiederherstellen (frühere Sätze desselben Tages bleiben),
    gab es keinen, die Einheit löschen. Ohne Einheit nichts zu tun. */
export function discardedSession(current: Session | undefined, before: Session | undefined): Session | undefined {
  if (!current || current.deleted) return undefined
  return before ? touch({ ...before, deleted: undefined }) : deletedSession(current)
}
/** gelöschte Einheiten zählen nirgends – wer sie wieder anfängt, beginnt leer */
export const live = (s: Session | undefined): Session | undefined => (s && !s.deleted ? s : undefined)

export function withSet(s: Session, set: SetLog): Session {
  const rest = s.sets.filter(x => !(x.exercise === set.exercise && x.set === set.set))
  return touch({ ...s, sets: [...rest, set], skipped: s.skipped.filter(e => e !== set.exercise) })
}
export const withoutSet = (s: Session, exercise: ExerciseId, set: number): Session =>
  touch({ ...s, sets: s.sets.filter(x => !(x.exercise === exercise && x.set === set)) })
export const withSkip = (s: Session, exercise: ExerciseId, on: boolean): Session =>
  touch({ ...s, skipped: on ? [...new Set([...s.skipped, exercise])] : s.skipped.filter(e => e !== exercise) })
export const withPlan = (s: Session, pid: ProgressionId, n: number): Session =>
  touch({ ...s, setPlan: { ...s.setPlan, [pid]: Math.max(1, n) } })
/** Tagesanpassung: Leiter nur heute dazunehmen (hebt ein Weglassen auf) */
export const withAdded = (s: Session, pid: ProgressionId): Session => touch(tidyAdjust({
  ...s, added: [...new Set([...(s.added ?? []), pid])], removed: (s.removed ?? []).filter(x => x !== pid),
}))
/** Tagesanpassung: Leiter heute weglassen (eine nur heute hinzugefügte fällt einfach wieder raus) bzw. zurückholen */
export const withRemoved = (s: Session, pid: ProgressionId, on: boolean): Session => touch(tidyAdjust(on
  ? (s.added ?? []).includes(pid)
    ? { ...s, added: s.added!.filter(x => x !== pid) }
    : { ...s, removed: [...new Set([...(s.removed ?? []), pid])] }
  : { ...s, removed: (s.removed ?? []).filter(x => x !== pid) }))
const tidyAdjust = (s: Session): Session => {
  const { added, removed, ...rest } = s
  return { ...rest, ...(added?.length ? { added } : {}), ...(removed?.length ? { removed } : {}) }
}
/** heute vom Workout abgewichen? */
export const isAdjusted = (s: Session | undefined) => !!(s?.added?.length || s?.removed?.length)
export const withRoutine = (s: Session, item: string, on: boolean): Session =>
  touch({ ...s, routineDone: on ? [...new Set([...s.routineDone, item])] : s.routineDone.filter(i => i !== item) })
export const withDuration = (s: Session, seconds: number): Session =>
  touch({ ...s, durationSec: Math.round((s.durationSec ?? 0) + seconds) })

/** Notizen: getrimmt, höchstens NOTE_MAX Zeichen (wie der Server prüft), leer = keine */
export const cleanNote = (v: string | undefined) => v?.trim().slice(0, NOTE_MAX) || undefined
export function withNote(s: Session, note: string): Session {
  const { note: _old, ...rest } = s
  const n = cleanNote(note)
  return touch(n ? { ...rest, note: n } : rest)
}
/** Satz-Notizen einer Satzliste, in Satzreihenfolge */
export const notesOf = (sets: SetLog[]) =>
  sets.filter(x => x.note).sort((a, b) => a.set - b.set).map(x => ({ set: x.set, note: x.note! }))

export interface PastNote { date: string; set?: number; note: string }
/** Was du dir zur Übung gemerkt hast: Satz-Notizen der letzten Einheiten (auch wenn die letzte ohne
    Notiz war), dazu die Notiz der letzten Einheit im Ganzen. Neueste zuerst, gleiche Texte einmal. */
export function pastNotes(sessions: Session[], exercise: ExerciseId, before: string, n = 3, days = 120): PastNote[] {
  const mine = sessions.filter(s => !s.deleted && s.date < before && s.date >= addDays(before, -days) && setsOf(s, exercise).length)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  const all = mine.flatMap((s, i): PastNote[] => [
    ...notesOf(setsOf(s, exercise)).map(x => ({ date: s.date, set: x.set, note: x.note })),
    ...(i === 0 && s.note ? [{ date: s.date, note: s.note }] : []),
  ])
  const seen = new Set<string>()
  return all.filter(x => { const k = x.note.trim().toLowerCase(); return !seen.has(k) && !!seen.add(k) }).slice(0, n)
}

/** Vorbelegung des Satz-Editors: heutiger Wert → Vorgabe des Coachs (nur bis zum ersten eigenen Satz
    heute, danach zählt die Tagesform) → gleicher Satz der letzten Einheit
    → vorheriger Satz heute → oberes Ziel bzw. Freischalt-Schwelle */
export function prefill(today: SetLog[], last: SetLog[], setNo: number, target: Target, ex: Exercise, goal?: SlotGoal) {
  const own = today.find(x => x.set === setNo)
  if (!own && goal) {
    const prev = today.filter(x => x.set < setNo).sort((a, b) => b.set - a.set)[0]
    return prev ? { value: prev.value, weightKg: prev.weightKg ?? 0 } : { value: goal.value, weightKg: goal.weightKg ?? 0 }
  }
  const pick = own ?? last.find(x => x.set === setNo) ?? today.find(x => x.set === setNo - 1)
  if (pick) return { value: pick.value, weightKg: pick.weightKg ?? 0 }
  return { value: target.max ?? target.unlockAt ?? (ex.unit === 'seconds' ? 10 : 8), weightKg: 0 }
}

/** Erste offene Übung in Trainingsreihenfolge – die „aktive“ */
export function firstOpen(states: { pid: ProgressionId; state: SlotState }[]): ProgressionId | undefined {
  return states.find(x => x.state === 'open')?.pid
}

export const hasActivity = (activities: Activity[], date: string) => activities.some(a => a.date === date && a.kind !== 'challenge')
/** Cardio-Einheiten (Lauf, Rad, Workout) – ohne Challenges */
export const cardioOnly = (activities: Activity[]) => activities.filter(a => a.kind !== 'challenge')

/* ── Formatierung ────────────────────────────────────────────────────────── */

export const fmtClock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec) % 60).padStart(2, '0')}`
export function fmtDuration(sec: number) {
  sec = Math.round(sec)
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
export const fmtDate = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString(intl(), { weekday: 'short', day: '2-digit', month: '2-digit' })
export const fmtSet = (x: SetLog, ex: Exercise) =>
  `${x.value}${ex.unit === 'seconds' ? ' s' : ''}${x.weightKg ? ` +${fmtNum(x.weightKg)} kg` : ''}`
export const fmtRest = (sec: number) => (sec >= 60 ? `${fmtClock(sec)} min` : `${sec} s`)
/** Abgeschlossene Dauer als Text, nie Sekunden: „36 min“, „1 h 27 min“, „2 h“ (laufende Uhren: fmtClock/fmtDuration) */
export function fmtSpan(sec: number): string {
  const total = Math.max(0, Math.round(sec / 60)), h = Math.floor(total / 60), m = total % 60
  return h && m ? t('logic.span.hm', { h, m }) : h ? t('logic.span.h', { h }) : t('logic.span.m', { m: sec > 0 ? Math.max(1, m) : 0 })
}
export type AmountUnit = 'reps' | 'seconds' | 'kg' | 'km' | 'hm' | 'min'
/** Zahl immer mit Einheit: „5 Wdh.“, „55 s“, „7,5 kg“; signed = Differenz mit Vorzeichen („+10 s“, „−2 Wdh.“) */
export function fmtAmount(n: number, unit: AmountUnit, opts: { signed?: boolean } = {}): string {
  const v = fmtNum(Math.abs(n))
  const sign = opts.signed ? (n > 0 ? '+' : n < 0 ? '−' : '±') : n < 0 ? '−' : ''
  return t(`logic.amount.${unit}` as Key, { n: `${sign}${v}` })
}
/** Antworten des Kurztests (Bereichs-Pillen „0 / 1–3 / 4–7 / 8–12 / 13+“): id, Anzeige, Spanne (max null = offen) */
export const REP_RANGES: readonly { id: string; title: string; min: number; max: number | null }[] = [
  { id: '0', title: '0', min: 0, max: 0 }, { id: '1-3', title: '1–3', min: 1, max: 3 }, { id: '4-7', title: '4–7', min: 4, max: 7 },
  { id: '8-12', title: '8–12', min: 8, max: 12 }, { id: '13+', title: '13+', min: 13, max: null },
]
/** Bereich zu einem Wert (z. B. aus einer früheren Einstufung) – für die Vorbelegung ohne stille Auswahl nur bei echten Werten */
export const repRangeOf = (n: number) => REP_RANGES.find(r => n >= r.min && (r.max == null || n <= r.max))!.id
/** Datum als Eyebrow auf Detailseiten: „Montag, 21. Dezember“ */
export const fmtLongDate = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString(intl(), { weekday: 'long', day: 'numeric', month: 'long' })
/** Datum als feste linke Spalte in Listen: { weekday: „Mi“, day: „16“ } */
export const fmtDayColumn = (date: string) => ({ weekday: WEEKDAY_SHORT[weekdayOf(date)], day: String(Number(date.slice(8, 10))) })

/* ── Ansicht eines Workouts ──────────────────────────────────────────────── */

export const BLOCK_LABEL: Record<string, string> = labels(['skill', 'strength', 'core', 'accessory', 'extra'] as const, b => `logic.block.${b}`)

export interface SlotView {
  pid: ProgressionId
  block: string
  step: Step
  planned: number
  sets: SetLog[]
  state: SlotState
  last: { date: string; sets: SetLog[] } | null
  ready: boolean
  /** nur heute hinzugefügt (Tagesanpassung) */
  added?: boolean
  /** ruht wegen einer Phase (Verletzung, fehlendes Gerät) */
  blockedBy?: string
  /** Ersatz für die ruhende Übung dieses Namens */
  substituteFor?: string
  /** feste Stufe im Workout (wächst nicht mit) */
  fixed?: boolean
  /** Coach: Vorgabe je Satz und Begründung */
  goal?: SlotGoal
  reason?: string
}

/** Alles, was die Ansicht pro Slot braucht – in Trainingsreihenfolge */
export function workoutSlots(ix: Index, workout: WorkoutId, user: UserState, today: Session | undefined, sessions: Session[], date: string,
  opts: { meta?: Record<ExerciseId, ExerciseMeta> } = {}): SlotView[] {
  const phases = activePhases(user, date)
  const lighter = reentry(user, date)
  const view = (sl: DaySlot, substituteFor?: string): SlotView => {
    const step = slotStep(ix, user, sl)
    const blockedBy = opts.meta ? phaseBlock(phases, opts.meta[step.exercise.id], step.exercise.id) ?? undefined : undefined
    const paused = user.paused.includes(sl.progression) || !!blockedBy
    const base = plannedSets(undefined, sl.progression, step.target, sl.sets)
    const planned = today?.setPlan?.[sl.progression] ?? (lighter ? Math.max(2, base - 1) : base)
    return {
      pid: sl.progression, block: sl.block, step, planned, added: sl.added, blockedBy, substituteFor,
      sets: setsOf(today, step.exercise.id),
      state: slotState(today, step.exercise.id, planned, paused),
      last: lastPerformance(sessions, step.exercise.id, date),
      // feste Stufe: kein Freischalten (die Leiter läuft woanders weiter)
      ready: !paused && !step.fixed && !!step.next && readyToProgress(sessions, step.exercise.id, step.target, step.nextTarget),
      ...(step.fixed ? { fixed: true } : {}),
      ...(sl.goal && sl.goal.exercise === step.exercise.id && !lighter ? { goal: sl.goal } : {}),
      ...(sl.reason ? { reason: sl.reason } : {}),
    }
  }
  const slots = daySlots(ix, workout, today)
  const taken = new Set(slots.map(sl => sl.progression))
  // ruhende Übung (Phase) → Ersatz mit gleichem Muster direkt dahinter
  return slots.flatMap(sl => {
    const v = view(sl)
    if (!v.blockedBy || !opts.meta) return [v]
    const sub = substituteFor(ix, user, phases, opts.meta, sl.progression, taken)
    if (!sub) return [v]
    taken.add(sub)
    return [v, view({ block: sl.block, progression: sub }, v.step.exercise.name)]
  })
}

/** Ersatz für eine ruhende Übung: Leiter mit gleichem Bewegungsmuster, die heute nicht ruht und
    nicht schon dran ist – gleiche Körperregion und ähnliche Schwierigkeit zuerst */
export function substituteFor(ix: Index, user: UserState, phases: Phase[], meta: Record<ExerciseId, ExerciseMeta>,
  pid: ProgressionId, exclude: Set<ProgressionId>): ProgressionId | null {
  const m = meta[currentStep(ix, user, pid).exercise.id]
  if (!m) return null
  const region = ix.progressions.get(pid)?.region
  return [...ix.progressions.values()]
    .filter(p => p.id !== pid && !exclude.has(p.id) && !user.paused.includes(p.id))
    .map(p => ({ p, id: currentStep(ix, user, p.id).exercise.id }))
    .map(x => ({ ...x, m: meta[x.id] }))
    .filter(x => x.m && x.m.pattern === m.pattern && (x.p.region === region || m.pattern !== 'isolation') && !phaseBlock(phases, x.m, x.id))
    .sort((a, b) => Number(b.p.region === region) - Number(a.p.region === region) || Math.abs(a.m.difficulty - m.difficulty) - Math.abs(b.m.difficulty - m.difficulty))[0]?.p.id ?? null
}

/* ── Verlauf: Kalender ───────────────────────────────────────────────────── */

/** Einheit zählt als trainiert, sobald ein Satz oder eine Dauer drinsteht */
export const isTrained = (s: Session) => s.sets.length > 0 || (s.durationSec ?? 0) > 0 || !!s.circuits?.length

/** Tage mit Einheit bzw. Aktivität, für die Markierungen im Kalender */
export function calendarMarks(sessions: Session[], activities: Activity[]) {
  return {
    trained: new Set(sessions.filter(isTrained).map(s => s.date)),
    cardio: new Set(cardioOnly(activities).map(a => a.date)),
    challenge: new Set(activities.filter(a => a.kind === 'challenge').map(a => a.date)),
  }
}

/** Monatsraster mit Wochenstart Montag: `lead` leere Zellen, dann alle Tage als YYYY-MM-DD */
export function monthGrid(month: string): { lead: number; days: string[] } {
  const [y, m] = month.split('-').map(Number)
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const count = new Date(y, m, 0).getDate()
  return { lead, days: Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`) }
}
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const fmtMonth = (month: string) =>
  new Date(`${month}-15T12:00`).toLocaleDateString(intl(), { month: 'long', year: 'numeric' })
export const fmtShortDate = (date: string) => (intl() === 'de-DE' ? `${date.slice(8, 10)}.${date.slice(5, 7)}.`
  : new Date(`${date}T12:00`).toLocaleDateString(intl(), { day: 'numeric', month: 'short' }))

/** Sätze einer Einheit gruppiert nach Übung, in Trainingsreihenfolge des Workouts
    (Übungen, die nicht mehr im Plan stehen, hinten dran) */
export function sessionExercises(ix: Index, s: Session): { exercise: Exercise; sets: SetLog[] }[] {
  const order = new Map<ExerciseId, number>()
  ix.workouts.get(s.workout)?.slots.forEach((sl, i) =>
    ix.progressions.get(sl.progression)?.steps.forEach(st => order.set(st.exercise, i)))
  const ids = [...new Set(s.sets.map(x => x.exercise))]
    .sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
  return ids.flatMap(id => {
    const exercise = ix.exercises.get(id)
    return exercise ? [{ exercise, sets: setsOf(s, id) }] : []
  })
}

const ACTIVITY_LABEL = labels(ACTIVITY_KINDS, k => `logic.activity.${k}`)
export const activityKindLabel = (k: Activity['kind']) => ACTIVITY_LABEL[k]
export const activityTitle = (a: Activity) => a.name || ACTIVITY_LABEL[a.kind]
export const fmtActivity = (a: Activity) => a.kind === 'challenge' ? fmtChallengeActivity(a) : [
  a.durationMin ? `${a.durationMin} min` : null,
  a.distanceKm ? `${fmtNum(a.distanceKm)} km` : null,
  a.elevationM ? t('logic.elevation', { n: a.elevationM }) : null,
  a.rounds ? t('logic.rounds', { n: a.rounds }) : null,
].filter(Boolean).join(' · ')

/* ── Challenges ──────────────────────────────────────────────────────────── */

/** Vorlagen plus eigene Challenges (eigene zuerst) */
export const allChallenges = (templates: Challenge[], user: UserState): Challenge[] => [...(user.challenges ?? []), ...templates]
/** eigene Challenge anlegen/ersetzen (ID aus dem Namen + Zeitstempel, stabil nach dem Anlegen) */
export function withChallenge(user: UserState, c: Omit<Challenge, 'id' | 'custom'> & { id?: ChallengeId }): UserState {
  const id = c.id ?? `my-${c.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'challenge'}-${Date.now().toString(36)}`
  const clean: Challenge = {
    id, name: c.name.trim().slice(0, 80), kind: c.kind, unit: c.kind === 'max' ? c.unit : 'reps', custom: true,
    ...(c.exercise ? { exercise: c.exercise } : {}),
    ...(c.kind === 'amrap' ? { seconds: Math.round(c.seconds ?? 60) } : {}),
    ...(c.kind === 'fortime' ? { target: Math.round(c.target ?? 50) } : {}),
  }
  const rest = (user.challenges ?? []).filter(x => x.id !== id)
  return { ...user, challenges: [clean, ...rest] }
}
export const withoutChallenge = (user: UserState, id: ChallengeId): UserState =>
  ({ ...user, challenges: (user.challenges ?? []).filter(x => x.id !== id) })

/** Was ein Versuch misst: Wiederholungen (so viele wie möglich, Maximum) oder Zeit (auf Zeit, Halten) */
export const challengeMeasuresTime = (c: Challenge) => c.kind === 'fortime' || c.unit === 'seconds'
/** Ergebnis als Text: „42 Wdh.“ oder „3:05“ */
export const fmtChallengeValue = (c: Challenge, value: number) =>
  challengeMeasuresTime(c) ? fmtClock(Math.round(value)) : t('logic.challenge.reps', { n: value })
/** Versuch im Verlauf: durationSec gesetzt ⇔ das Ergebnis ist eine Zeit (auf Zeit, Halten) */
const fmtChallengeActivity = (a: Activity) =>
  a.value === undefined ? '' : a.durationSec !== undefined ? fmtClock(Math.round(a.value)) : t('logic.challenge.reps', { n: a.value })
/** Vorgabe als Text: „2 min“, „100 Wdh. auf Zeit“, „so lange wie möglich“ */
export function fmtChallengeRule(c: Challenge): string {
  if (c.kind === 'amrap') return t('logic.challenge.amrap', { time: c.seconds! >= 60 && c.seconds! % 60 === 0 ? `${c.seconds! / 60} min` : `${c.seconds} s` })
  if (c.kind === 'fortime') return t('logic.challenge.fortime', { n: c.target ?? 0 })
  return c.unit === 'seconds' ? t('logic.challenge.maxHold') : t('logic.challenge.maxReps')
}
/** besser = mehr Wiederholungen bzw. länger gehalten; auf Zeit = schneller */
export const challengeBetter = (c: Challenge, a: number, b: number) => (c.kind === 'fortime' ? a < b : a > b)
/** Versuche einer Challenge, neueste zuerst */
export const challengeAttempts = (activities: Activity[], id: ChallengeId) =>
  activities.filter(a => a.kind === 'challenge' && a.challenge === id && a.value !== undefined)
    .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.updatedAt ?? 0) - (x.updatedAt ?? 0)))
/** Bestwert (oder undefined) */
export function challengeBest(c: Challenge, activities: Activity[]): Activity | undefined {
  return challengeAttempts(activities, c.id).reduce<Activity | undefined>((best, a) => (!best || challengeBetter(c, a.value!, best.value!) ? a : best), undefined)
}
/** neuer Versuch als Aktivität (Sync wie Cardio); bei „auf Zeit“ ist value die Zeit in Sekunden */
export function challengeAttempt(c: Challenge, date: string, value: number, extra: { parts?: number[]; note?: string } = {}): Activity {
  const note = cleanNote(extra.note ?? '')
  const v = challengeMeasuresTime(c) ? Math.round(value) : value
  return {
    id: `${date}-${c.id}-${Date.now().toString(36)}`.slice(0, 80), date, kind: 'challenge', name: c.name, challenge: c.id, value: v,
    ...(challengeMeasuresTime(c) ? { durationSec: v } : {}),
    ...(extra.parts?.length ? { parts: extra.parts } : {}),
    ...(note ? { note } : {}),
    updatedAt: Date.now(),
  }
}

/* ── Verlauf: Fortschritt ────────────────────────────────────────────────── */

export interface HistoryPoint {
  date: string
  exercise: ExerciseId
  step: number          // Stufe innerhalb der Progression (0-basiert)
  sets: SetLog[]
  sum: number           // so denkt man selbst: „in Summe mehr geworden“
  best: number
  weightKg: number
  /** Summe als Gegenwert ohne Zusatzgewicht (setScore) – Grundlage für Vergleich und Kurve */
  score: number
}

/** Verlauf einer Progression über alle Stufen: je Einheit Summe, bester Satz, höchstes Zusatzgewicht.
    Die Historie folgt der Übungs-ID – egal, über welches Workout sie trainiert wurde. */
export function progressionHistory(ix: Index, sessions: Session[], pid: ProgressionId, user?: UserState): HistoryPoint[] {
  const steps = ix.progressions.get(pid)?.steps ?? []
  const out: HistoryPoint[] = []
  for (const s of sessions) {
    steps.forEach((st, step) => {
      const sets = setsOf(s, st.exercise)
      if (!sets.length) return
      out.push({
        date: s.date, exercise: st.exercise, step, sets,
        sum: sets.reduce((n, x) => n + x.value, 0),
        best: Math.max(...sets.map(x => x.value)),
        weightKg: Math.max(0, ...sets.map(x => x.weightKg ?? 0)),
        score: setsScore(sets, ix.exercises.get(st.exercise)?.unit ?? 'reps', baseLoad(ix, user, st.exercise)),
      })
    })
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.step - b.step))
}

export interface ProgressSummary {
  pid: ProgressionId
  step: Step
  history: HistoryPoint[]
  current: HistoryPoint[]          // nur Einheiten der aktuellen Stufe
  last?: HistoryPoint
  prev?: HistoryPoint
  delta: number | null             // letzte minus vorletzte Einheit derselben Stufe (Gegenwert ohne Zusatzgewicht)
  /** im Vergleich steckt Zusatzgewicht – die Anzeige sagt das dazu */
  weighted: boolean
  best: number | null
  weightKg: number
  paused: boolean
  ready: boolean
}

export function progressSummary(ix: Index, user: UserState, sessions: Session[], pid: ProgressionId): ProgressSummary {
  const step = currentStep(ix, user, pid)
  const history = progressionHistory(ix, sessions, pid, user)
  const current = history.filter(h => h.exercise === step.exercise.id)
  const last = current.at(-1), prev = current.at(-2)
  const paused = user.paused.includes(pid)
  return {
    pid, step, history, current, last, prev,
    delta: last && prev ? last.score - prev.score : null,
    weighted: !!last && !!prev && weighted(last.sets, prev.sets),
    best: current.length ? Math.max(...current.map(h => h.best)) : null,
    weightKg: Math.max(0, ...current.map(h => h.weightKg)),
    paused,
    ready: !paused && !!step.next && readyToProgress(sessions, step.exercise.id, step.target, step.nextTarget),
  }
}

/** Fortschritt aller Workouts in Wochenreihenfolge; Progressionen ohne Historie fallen weg */
export function progressOverview(ix: Index, user: UserState, sessions: Session[]) {
  return workoutsInWeekOrder(ix).map(w => ({
    workout: w,
    tiles: w.slots.map(sl => progressSummary(ix, user, sessions, sl.progression)).filter(p => p.history.length > 0),
  })).filter(g => g.tiles.length > 0)
}

/* ── Fokus-Modus ─────────────────────────────────────────────────────────── */

/** nächste noch nicht erfasste Satznummer (1 … planned), sonst null */
export function nextSetNo(s: { sets: SetLog[]; planned: number }): number | null {
  for (let n = 1; n <= s.planned; n++) if (!s.sets.some(x => x.set === n)) return n
  return null
}

/** Was nach der Pause dran ist: weiterer Satz derselben Übung, sonst die erste offene Übung */
export function upNext(slots: SlotView[], current: ProgressionId | undefined): { slot: SlotView; setNo: number } | null {
  const cur = slots.find(s => s.pid === current)
  const n = cur && cur.state === 'open' ? nextSetNo(cur) : null
  if (cur && n) return { slot: cur, setNo: n }
  const next = slots.find(s => s.state === 'open' && nextSetNo(s))
  return next ? { slot: next, setNo: nextSetNo(next)! } : null
}

/* ── Startseite „Heute“ ──────────────────────────────────────────────────── */

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00`); d.setDate(d.getDate() + n); return localDate(d)
}
/** Montag der Woche, in der `date` liegt */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T12:00`).getDay() + 6) % 7))

/** Zustand eines Kalendertags in der gemeinsamen Tages-Sprache (Woche auf Heute, Plan-Woche, Log-Kalender):
    trainiert · geplant (heute oder später) · verpasst (geplant, vorbei, nichts trainiert) · leer (Ruhetag/frei).
    „heute“ und „Cardio“ kommen als eigene Merkmale dazu. */
export type DayState = 'trained' | 'planned' | 'missed' | 'empty'
export interface DayInfo { date: string; state: DayState; today: boolean; cardio: boolean }
/** Tageszustände für beliebige Tage. Verpasst zählt erst ab der ersten Einheit überhaupt (vorher gab es
    keinen Plan, den man verpassen konnte) und nie in einer Pause/im Urlaub. `running` = Einheit des
    laufenden Trainings: Sie füllt den Tag erst mit „Fertig“. */
export function dayStates(ix: Index, sessions: Session[], activities: Activity[], dates: string[], today: string,
  opts: { running?: string; phases?: Phase[] } = {}): DayInfo[] {
  const done = sessions.filter(s => s.id !== opts.running && !s.deleted)
  const marks = calendarMarks(done, activities)
  const first = done.filter(isTrained).map(s => s.date).sort()[0]
  const resting = (d: string) => (opts.phases ?? []).some(p => (p.kind === 'pause' || p.kind === 'vacation') && p.from <= d && (!p.to || p.to >= d))
  return dates.map(date => {
    const planned = !!ix.catalog.weekplan[weekdayOf(date)]
    const state: DayState = marks.trained.has(date) ? 'trained'
      : planned && date >= today ? 'planned'
      : planned && !!first && date >= first && !resting(date) ? 'missed'
      : 'empty'
    return { date, state, today: date === today, cardio: marks.cardio.has(date) }
  })
}

export interface WeekDay extends DayInfo { label: string; trained: boolean; planned: boolean }
/** die laufende Woche Mo–So: trainiert, Cardio, heute, laut Wochenplan vorgesehen, Tageszustand */
export function weekStrip(ix: Index, sessions: Session[], activities: Activity[], today: string,
  opts: { running?: string; phases?: Phase[] } = {}): WeekDay[] {
  const mon = weekStart(today)
  const dates = WEEK_ORDER.map((_, i) => addDays(mon, i))
  return dayStates(ix, sessions, activities, dates, today, opts).map((d, i) => ({
    ...d, label: WEEKDAY_SHORT[WEEK_ORDER[i]], trained: d.state === 'trained', planned: !!ix.catalog.weekplan[WEEK_ORDER[i]],
  }))
}

/** Wochen in Serie mit mindestens einer Einheit; die laufende Woche zählt mit, bricht die Serie aber nicht */
export function streakWeeks(sessions: Session[], today: string, phases: Phase[] = []): number {
  const weeks = new Set(sessions.filter(isTrained).map(s => weekStart(s.date)))
  // Wochen in einer Pause oder im Urlaub unterbrechen die Serie nicht (zählen aber nicht mit)
  const resting = (w: string) => phases.some(p => (p.kind === 'pause' || p.kind === 'vacation') && p.from <= addDays(w, 6) && (!p.to || p.to >= w))
  let w = weekStart(today), n = 0
  if (!weeks.has(w)) w = addDays(w, -7)
  for (let guard = 0; guard < 520 && (weeks.has(w) || resting(w)); guard++) { if (weeks.has(w)) n++; w = addDays(w, -7) }
  return n
}

/** typische Dauer eines Workouts in Minuten (Median der letzten fünf mit Dauer), sonst null */
export function estimateMinutes(sessions: Session[], workout: WorkoutId): number | null {
  const d = sessions.filter(s => s.workout === workout && (s.durationSec ?? 0) > 600)
    .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5).map(s => s.durationSec!).sort((a, b) => a - b)
  return d.length ? Math.round(d[Math.floor(d.length / 2)] / 60 / 5) * 5 : null
}

/** Wie nah die nächste Stufe ist (0–1): Anteil der Freischalt-Schwelle über die letzten zwei vollständigen
    Einheiten, fehlende Einheiten zählen als 0. null = Stufe schaltet nie automatisch frei. */
export function unlockReadiness(sessions: Session[], exercise: ExerciseId, target: Target, next?: Target): number | null {
  if (target.unlockAt == null) return null
  const complete = [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(s => setsOf(s, exercise)).filter(sets => sets.length >= target.sets).slice(-2)
  const share = (sets: SetLog[]) => sets.slice(0, target.sets).reduce((n, x) => n + (meetsUnlock(x, target, next) ? 1 : Math.min(1, x.value / target.unlockAt!)), 0) / target.sets
  return (complete.reduce((n, sets) => n + share(sets), 0)) / 2
}

/** Skills mit dem kürzesten Weg zur nächsten Stufe – Skill-Block zuerst */
export function nextSkills(ix: Index, user: UserState, sessions: Session[], n = 2) {
  const seen = new Set<ProgressionId>()
  return ix.catalog.workouts.flatMap(w => w.slots).filter(sl => !seen.has(sl.progression) && seen.add(sl.progression))
    .filter(sl => !user.paused.includes(sl.progression))
    .map(sl => {
      const step = currentStep(ix, user, sl.progression)
      return { pid: sl.progression, skill: sl.block === 'skill', step, readiness: step.next ? unlockReadiness(sessions, step.exercise.id, step.target, step.nextTarget) : null }
    })
    .filter((p): p is typeof p & { readiness: number } => p.readiness !== null)
    .sort((a, b) => Number(b.skill) - Number(a.skill) || b.readiness - a.readiness).slice(0, n)
}

/* ── Abschluss ───────────────────────────────────────────────────────────── */

export interface SessionSummary {
  durationSec: number
  sets: number
  reps: number                      // Summe der Wiederholungen (Halteübungen nicht mitgezählt)
  repsDelta: number | null          // zur letzten Einheit desselben Workouts
  records: { exercise: Exercise; kind: 'reps' | 'weight'; value: number; before: number }[]
  /** Summe je Übung, Zusatzgewicht als Gegenwert eingerechnet (`weighted`) */
  compare: { exercise: Exercise; before: number; now: number; weighted: boolean }[]
}

/** Zusammenfassung einer Einheit: Kennzahlen, neue Bestwerte gegenüber allen früheren Einheiten,
    Vergleich je Übung mit deren letzter Einheit */
export function sessionSummary(ix: Index, sessions: Session[], s: Session, user?: UserState): SessionSummary {
  const earlier = sessions.filter(x => x.date < s.date)
  // Wiederholungen aus Sätzen plus aus Runden-Blöcken (volle Runden × Zahl je Runde + angefangene Runde)
  const circuitReps = (x: Session) => (x.circuits ?? []).reduce((n, r) => {
    const c = circuitsOf(ix.workouts.get(x.workout)).find(y => y.id === r.id)
    return n + (c ? circuitVolume(c, r).reduce((m, v) => m + (ix.exercises.get(v.exercise)?.unit === 'reps' ? v.reps : 0), 0) : 0)
  }, 0)
  const repsOf = (x: Session) => x.sets.reduce((n, set) => n + (ix.exercises.get(set.exercise)?.unit === 'reps' ? set.value : 0), 0) + circuitReps(x)
  const prev = earlier.filter(x => x.workout === s.workout && (x.sets.length || x.circuits?.length)).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  const rows = sessionExercises(ix, s)
  const records: SessionSummary['records'] = []
  const compare: SessionSummary['compare'] = []
  for (const { exercise, sets } of rows) {
    const before = earlier.flatMap(x => setsOf(x, exercise.id))
    if (before.length) {
      const best = Math.max(...sets.map(x => x.value)), bestBefore = Math.max(...before.map(x => x.value))
      if (best > bestBefore) records.push({ exercise, kind: 'reps', value: best, before: bestBefore })
      const kg = Math.max(0, ...sets.map(x => x.weightKg ?? 0)), kgBefore = Math.max(0, ...before.map(x => x.weightKg ?? 0))
      if (kg > kgBefore) records.push({ exercise, kind: 'weight', value: kg, before: kgBefore })
    }
    const last = lastPerformance(sessions, exercise.id, s.date)
    if (last) {
      const base = baseLoad(ix, user, exercise.id)
      compare.push({ exercise, before: setsScore(last.sets, exercise.unit, base), now: setsScore(sets, exercise.unit, base), weighted: weighted(last.sets, sets) })
    }
  }
  return { durationSec: s.durationSec ?? 0, sets: s.sets.length, reps: repsOf(s), repsDelta: prev ? repsOf(s) - repsOf(prev) : null, records, compare }
}

/* ── Skill-Tree ──────────────────────────────────────────────────────────── */

/** Stand zur Freischaltung: wie viele der nötigen 2 Einheiten am Stück geschafft sind
    und wie viele Sätze in der letzten vollständigen Einheit noch unter der Schwelle lagen */
export function unlockProgress(sessions: Session[], exercise: ExerciseId, target: Target, next?: Target) {
  if (target.unlockAt == null) return null
  const complete = [...sessions].sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(s => setsOf(s, exercise)).filter(sets => sets.length >= target.sets)
  const ok = (sets: SetLog[]) => sets.slice(0, target.sets).every(x => meetsUnlock(x, target, next))
  const last = complete.at(-1), prev = complete.at(-2)
  const done = last && ok(last) ? (prev && ok(prev) ? 2 : 1) : 0
  const missing = last ? last.slice(0, target.sets).filter(x => !meetsUnlock(x, target, next)).length : target.sets
  return { done, needed: 2, missing, sessions: complete.length }
}

/** Stand einer Leiter für die Stufen-Segmente (ersetzt den Prozent-Ring): Stufe i von n, wie viele der
    2 nötigen Einheiten am Stück geschafft sind und der passende Satz darunter –
    „0 von 2 Einheiten“, „Noch 1× bis Stufe 3“ (letzte Einheit hat alle Sätze erfüllt), „Stufe 3 frei“.
    `accent` = Satz in Volt (es geht gerade voran). Letzte Stufe oder manuelle Freischaltung: kein Satz. */
export interface StageStatus {
  /** 1-basiert, wie angezeigt */
  stage: number; total: number
  /** qualifizierende Einheiten am Stück (0–2) von `needed` */
  done: number; needed: number
  /** letzte vollständige Einheit hat alle Sätze erfüllt, eine fehlt noch */
  oneMore: boolean
  /** Freischalt-Regel erfüllt: nächste Stufe frei */
  ready: boolean
  /** „Stufe 2/3“ */
  label: string
  /** „0 von 2 Einheiten“ · „Noch 1× bis Stufe 3“ · „Stufe 3 frei“ · null */
  detail: string | null
  accent: boolean
}
export function stageStatus(sessions: Session[], step: Pick<Step, 'index' | 'total' | 'exercise' | 'target' | 'next' | 'nextTarget'>): StageStatus {
  const p = step.next ? unlockProgress(sessions, step.exercise.id, step.target, step.nextTarget) : null
  const done = p?.done ?? 0, needed = p?.needed ?? 2
  const ready = !!p && done >= needed, oneMore = !!p && !ready && done === needed - 1
  const nextStage = step.index + 2
  const detail = !p ? null : ready ? t('logic.stageReady', { i: nextStage })
    : oneMore ? t('logic.stageOneMore', { i: nextStage }) : t('logic.stageSessions', { done, n: needed })
  return { stage: step.index + 1, total: step.total, done, needed, oneMore, ready,
    label: t('logic.stage', { i: step.index + 1, n: step.total }), detail, accent: ready || oneMore }
}
/** Die Freischalt-Regel im Wortlaut („Schaffe in 2 Einheiten hintereinander alle Sätze mit mindestens 5 Wdh.“) */
export function unlockRule(exercise: Exercise, target: Target): string | null {
  if (target.unlockAt == null) return null
  const s = t('logic.unlockRule', { n: 2, value: fmtAmount(target.unlockAt, exercise.unit === 'seconds' ? 'seconds' : 'reps') })
  return s.endsWith('.') ? s : `${s}.`
}

/** Für die aktuelle Stufe: beste Einheit (größte Summe, Zusatzgewicht eingerechnet) und in Worten, was zum Freischalten fehlt */
export function stepStanding(sessions: Session[], exercise: Exercise, target: Target, next?: Target, base: number = BODYWEIGHT.fallback): { best: string | null; missing: string | null } {
  const unit = exercise.unit === 'seconds' ? ' s' : t('logic.unitReps')
  const all = sessions.map(s => setsOf(s, exercise.id)).filter(x => x.length)
  const score = (sets: SetLog[]) => setsScore(sets, exercise.unit, base)
  const best = all.length ? all.reduce((a, b) => (score(b) > score(a) ? b : a)) : null
  const p = unlockProgress(sessions, exercise.id, target, next)
  let missing: string | null = null
  if (p && target.unlockAt != null && p.done < 2) {
    missing = p.sessions === 0 ? t('logic.standingNone')
      : p.missing > 0 ? tn('logic.standingSets', p.missing, { target: `${target.unlockAt}${unit}` })
      : t('logic.standingOneMore')
  }
  return { best: best ? best.map(x => `${x.value}${x.weightKg ? `+${fmtNum(x.weightKg)}` : ''}`).join('·') : null, missing }
}

export interface SkillNode { exercise: Exercise; target: Target; state: 'done' | 'current' | 'locked'; sessions: number }
export interface SkillPath { pid: ProgressionId
  /** Workout im Plan, in dem die Progression vorkommt – fehlt, wenn sie (noch) in keinem steht */
  workout?: Workout; region?: Region; block: string; step: Step; nodes: SkillNode[]; paused: boolean
  progress: ReturnType<typeof unlockProgress>; readiness: number | null }

/** alle Progressionen: erst die aus dem Plan (Wochen- und Trainingsreihenfolge), dann die übrigen aus dem Katalog */
export function skillTree(ix: Index, user: UserState, sessions: Session[]): SkillPath[] {
  const count = (id: ExerciseId) => sessions.filter(s => s.sets.some(x => x.exercise === id)).length
  const seen = new Set<ProgressionId>()
  const inPlan = workoutsInWeekOrder(ix).flatMap(w => w.slots.filter(sl => !seen.has(sl.progression) && seen.add(sl.progression))
    .map(sl => ({ pid: sl.progression, block: sl.block as string, workout: w as Workout | undefined })))
  const rest = [...ix.progressions.keys()].filter(pid => !seen.has(pid)).map(pid => ({ pid, block: 'skill', workout: undefined }))
  return [...inPlan, ...rest].filter(x => ix.progressions.get(x.pid)?.steps.length).map(({ pid, block, workout }) => {
    const step = currentStep(ix, user, pid)
    const p = ix.progressions.get(pid)!
    return {
      pid, workout, region: p.region, block, step, paused: user.paused.includes(pid),
      nodes: p.steps.map((st, i) => ({
        exercise: ix.exercises.get(st.exercise)!, target: st.target, sessions: count(st.exercise),
        state: i < step.index ? 'done' as const : i === step.index ? 'current' as const : 'locked' as const,
      })),
      progress: step.next ? unlockProgress(sessions, step.exercise.id, step.target, step.nextTarget) : null,
      readiness: step.next ? unlockReadiness(sessions, step.exercise.id, step.target, step.nextTarget) : null,
    }
  })
}

/** Monatsbilanz für den Kalender: Einheiten, Trainingszeit, Sätze, Cardio-Einheiten */
export function monthStats(sessions: Session[], activities: Activity[], month: string) {
  const s = sessions.filter(x => x.date.startsWith(month) && isTrained(x))
  return {
    sessions: s.length,
    durationSec: s.reduce((n, x) => n + (x.durationSec ?? 0), 0),
    sets: s.reduce((n, x) => n + x.sets.length, 0),
    cardio: cardioOnly(activities).filter(a => a.date.startsWith(month)).length,
  }
}

/* ── Profil, Ziele, Skill-Vorschläge ─────────────────────────────────────── */

export const EQUIPMENT_LABEL: Record<Exclude<Equipment, 'floor' | 'wall'>, string> =
  labels(['bar', 'rings', 'parallettes', 'dip-bars', 'band', 'box', 'weight', 'pole', 'ab-wheel'] as const, k => `logic.equipment.${k}`)
/** Profil, solange keins gespeichert ist: keine Ziele, alle Geräte, Tage aus dem Wochenplan */
export function profileOf(ix: Index, user: UserState): Profile {
  return user.profile ?? {
    goals: [], equipment: Object.keys(EQUIPMENT_LABEL) as Equipment[],
    days: WEEK_ORDER.filter(d => ix.catalog.weekplan[d]), minutes: 75,
  }
}
/** aktuelle Stufe als Index je Leiter (Eingabe für Vorschläge und Generator) */
export const stepIndexes = (ix: Index, user: UserState): Record<ProgressionId, number> =>
  Object.fromEntries([...ix.progressions.keys()].map(pid => [pid, currentStep(ix, user, pid).index]))

/** Skills, deren Leitern der Katalog kennt – mit Bewertung „realistisch als Nächstes“ */
export function skillChoices(ix: Index, user: UserState, skills: Skill[], meta?: Record<string, ExerciseMeta>): SkillSuggestion[] {
  const known = skills.filter(s => [...s.targets, ...s.prerequisites.map(p => p.progression)].every(pid => ix.progressions.has(pid)))
  return suggestSkills(known, ix.catalog, stepIndexes(ix, user), meta ?? ix.catalog.meta)
}
/** Fortschritt zu einem Ziel: Stufen der Ziel-Leitern (plus Bereitschaft zur nächsten), 0–1 */
export function goalProgress(ix: Index, user: UserState, sessions: Session[], skill: Skill) {
  const parts = skill.targets.filter(pid => ix.progressions.has(pid)).map(pid => {
    const step = currentStep(ix, user, pid)
    const ready = step.next ? unlockReadiness(sessions, step.exercise.id, step.target, step.nextTarget) ?? 0 : 0
    return { pid, step, share: step.total > 1 ? Math.min(1, (step.index + ready) / (step.total - 1)) : 1 }
  })
  const share = parts.length ? parts.reduce((n, p) => n + p.share, 0) / parts.length : 0
  const lead = parts.reduce((a, b) => (b.share < a.share ? b : a), parts[0])
  return { share, pid: lead?.pid, current: lead?.step.exercise.name ?? '', stage: lead ? t('logic.stage', { i: lead.step.index + 1, n: lead.step.total }) : '' }
}
export { MAX_GOALS }

/** Konkrete Begründung zu einem Skill-Vorschlag: was fehlt, wo man steht oder womit man anfängt –
    statt nur einer Einstufung („realistisch“) */
export function goalReason(ix: Index, user: UserState, skills: Skill[], c: SkillSuggestion): string {
  if (c.reached) return t('skills.reached')
  if (c.missing.length) return t('skills.reason.missing', { list: c.missing.join(', ') })
  const after = c.after && skills.find(s => s.id === c.after)?.name
  if (after) return t('skills.reason.after', { name: after })
  const skill = skills.find(s => s.id === c.skill)
  const steps = (skill?.targets ?? []).filter(pid => ix.progressions.has(pid)).map(pid => currentStep(ix, user, pid))
  const started = steps.find(s => s.index > 0)
  if (started) return t('skills.reason.started', { name: started.exercise.name, stage: t('logic.stage', { i: started.index + 1, n: started.total }) })
  return steps[0] ? t('skills.reason.start', { name: steps[0].exercise.name }) : t(`profile.goals.tier.${c.tier}`)
}

export interface GoalIdea { skill: SkillId; name: string; tier: SkillSuggestion['tier']; reason: string }
/** Zielvorschläge: die realistischsten Skills, ohne gewählte Ziele, Erreichtes und Skills, die ein
    Ziel ohnehin mittrainiert (Klimmzüge mit Gewicht stecken im Muscle-up) */
export function goalIdeas(ix: Index, user: UserState, skills: Skill[], meta?: Record<string, ExerciseMeta>, n = 3): GoalIdea[] {
  const goals = profileOf(ix, user).goals
  const order = { next: 0, work: 1, long: 2 }
  return skillChoices(ix, user, skills, meta)
    .filter(c => !c.reached && !goals.includes(c.skill) && !c.partOf.some(g => goals.includes(g)))
    .sort((a, b) => order[a.tier] - order[b.tier] || b.score - a.score)
    .slice(0, n)
    .map(c => ({ skill: c.skill, name: c.name, tier: c.tier, reason: goalReason(ix, user, skills, c) }))
}
/** Ziel an/aus (höchstens MAX_GOALS, das älteste fällt raus) */
export function withGoal(p: Profile, skill: SkillId, on: boolean): Profile {
  const goals = on ? [...new Set([...p.goals, skill])].slice(-MAX_GOALS) : p.goals.filter(g => g !== skill)
  return { ...p, goals }
}

/* ── Planvorschläge (Generator → Diff → Bestätigung) ─────────────────────── */

/** Eingabe für den Generator aus Profil und Stand; ohne Ziele kein Vorschlag */
export function generatorInput(ix: Index, user: UserState, skills: Skill[], splits: SplitTemplate[]): GeneratorInput | null {
  const p = profileOf(ix, user)
  if (!p.goals.length || !p.days.length) return null
  const regions = [...new Set(p.goals.flatMap(g => skills.find(s => s.id === g)?.targets ?? [])
    .map(pid => ix.progressions.get(pid)?.region).filter((r): r is Region => !!r))]
  return {
    skills: p.goals, equipment: [...new Set([...p.equipment, 'floor', 'wall'])] as Equipment[], days: p.days, minutes: p.minutes,
    current: stepIndexes(ix, user),
    // Leitern des aktuellen Plans (Wochenplan) – der Generator behält sie nach Möglichkeit
    keep: [...new Set(Object.values(ix.catalog.weekplan).flatMap(id => (id ? ix.workouts.get(id)?.slots.map(s => s.progression) ?? [] : [])))],
    ...(user.paused?.length ? { paused: [...user.paused] } : {}),
    // gewählte Vorlage, solange sie zur Zahl der Tage passt – sonst die naheliegendste
    split: splits.find(t => t.id === p.split && t.themes.length === p.days.length)?.id ?? suggestSplits(splits, p.days.length, regions)[0]?.id,
  }
}

/** Wochenvorschau einer Split-Vorlage: welcher Trainingstag (Mo zuerst) welches Thema bekommt –
    dieselbe Zuordnung wie der Generator (assignThemes, Gewicht = Schwierigkeit der aktuellen Stufe
    der Ziel-Leitern). Passt die Vorlage nicht zur Zahl der Tage: leer. */
export function splitWeek(ix: Index, user: UserState, skills: Skill[], split: SplitTemplate, meta?: Record<string, ExerciseMeta>):
  { day: Weekday; theme: SplitTemplate['themes'][number] }[] {
  const p = profileOf(ix, user)
  const rest = restDays(p.days)
  const days = [...rest.keys()]
  if (!days.length || split.themes.length !== days.length) return []
  const m = meta ?? ix.catalog.meta ?? {}
  const weights = [...new Set(p.goals.flatMap(g => skills.find(s => s.id === g)?.targets ?? []))].flatMap(pid => {
    const prog = ix.progressions.get(pid)
    if (!prog) return []
    const step = currentStep(ix, user, pid)
    return [{ region: (prog.region ?? 'core') as Region, weight: m[step.exercise.id]?.difficulty ?? 3 }]
  })
  const themeOf = assignThemes(split.themes, days, rest, weights)
  return days.map(day => ({ day, theme: themeOf.get(day)! }))
}

/** Warm-up/Cool-down-Vorlage je erzeugtem Tag: das Katalog-Workout, dessen Hauptregion die meisten
    Übungen des Tages trifft – bei Gleichstand (Ganzkörper-Tage) das bisher seltener vergebene, damit
    die Tage sich unterscheiden. Früher zählte nur die Zahl gemeinsamer Regionen: „Lower“ (Beine,
    Rumpf, Zug) gewann damit fast jeden Tag, auch Pull. */
export function routineSources(ix: Index, days: { progression: ProgressionId }[][]): (Workout | undefined)[] {
  const regionOf = (pid: ProgressionId) => ix.progressions.get(pid)?.region
  const main = (w: Workout) => {
    const n = new Map<string, number>()
    for (const s of w.slots) { const r = regionOf(s.progression); if (r) n.set(r, (n.get(r) ?? 0) + 1) }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  // nur Katalog-Workouts – erzeugte (`auto-…`) aus einem früheren Vorschlag nicht als Vorlage nehmen
  const pool = [...ix.workouts.values()].filter(w => !w.custom && !/^(auto|coach)-/.test(w.id) && w.warmup.length)
    .map((w, i) => ({ w, i, region: main(w) }))
  const used = new Map<WorkoutId, number>()
  return days.map(slots => {
    const mine = slots.map(s => regionOf(s.progression))
    const like = pool.map(p => ({ ...p, n: mine.filter(r => r === p.region).length - (used.get(p.w.id) ?? 0) }))
      .sort((a, b) => b.n - a.n || a.i - b.i)[0]?.w
    if (like) used.set(like.id, (used.get(like.id) ?? 0) + 1)
    return like
  })
}
export const routineOf = (like: Workout | undefined) =>
  ({ warmup: like ? structuredClone(like.warmup) : [], cooldown: like ? structuredClone(like.cooldown) : [] })

/** Einmalige Korrektur erzeugter Pläne aus der Zeit vor `routineSources`: Warm-up/Cool-down der
    aktiven `auto-…`-Workouts neu zuordnen. Übungen, Sätze und Wochenplan bleiben unverändert.
    Gibt denselben Plan zurück, wenn sich nichts ändert. */
export function withMatchedRoutines(ix: Index, plan: Plan): Plan {
  if (plan.source !== 'generated') return plan
  const autos = plan.workouts.filter(w => w.id.startsWith('auto-') && !w.archived)
  const src = routineSources(ix, autos.map(w => w.slots))
  const fixed = new Map(autos.map((w, i) => [w.id, routineOf(src[i])]))
  const changed = autos.some(w => JSON.stringify([w.warmup, w.cooldown]) !== JSON.stringify([fixed.get(w.id)!.warmup, fixed.get(w.id)!.cooldown]))
  return changed ? { ...plan, workouts: plan.workouts.map(w => (fixed.has(w.id) ? { ...w, ...fixed.get(w.id)! } : w)) } : plan
}

/** Erzeugten Plan in einen Nutzerplan übersetzen. Keys `auto-<tag>` bleiben über Vorschläge hinweg
    stabil; Warm-up/Cool-down über `routineSources`. 
    Bisherige Workouts bleiben erhalten (eigene aktiv, andere als gelöscht markiert – Verlauf). */
export function planFromGenerated(ix: Index, base: Plan, g: GeneratedPlan, input: GeneratorInput): Plan {
  const days = g.days.map(d => d.slots.map(s => ({ block: s.block, progression: s.progression, sets: s.sets, reason: s.reason })))
  const src = routineSources(ix, days)
  const workouts: Workout[] = g.days.map((d, i) => {
    const slots = days[i]
    // schlicht „Upper“, „Lower“, „Ganzkörper“ – auch wenn es zwei davon gibt; unterschieden werden sie
    // über den Wochentag, nicht über angehängte Buchstaben
    return {
      id: `auto-${d.day}`, name: d.theme ?? t('logic.fullBody'),
      focus: focusOf(ix, slots), slots, ...routineOf(src[i]),
    }
  })
  const fresh = new Set(workouts.map(w => w.id))
  const kept = base.workouts.filter(w => !fresh.has(w.id)).map(w => (w.custom ? w : { ...w, archived: true }))
  return {
    ...base, source: 'generated', workouts: [...workouts, ...kept],
    weekplan: Object.fromEntries(g.days.map(d => [d.day, `auto-${d.day}`])),
    inputs: { skills: input.skills, equipment: input.equipment, days: input.days, minutes: input.minutes, split: input.split },
  }
}

/** Gleicher Plan? (Wochentage → Leitern in Reihenfolge, Satzzahlen) – dann kein Vorschlag */
export function samePlan(ix: Index, next: Plan): boolean {
  const sig = (wp: Partial<Record<Weekday, WorkoutId>>, get: (id: WorkoutId) => Workout | undefined) =>
    WEEK_ORDER.map(d => (wp[d] ? (get(wp[d]!)?.slots ?? []).map(s => `${s.progression}:${s.sets ?? ''}`).join(',') : '-')).join('|')
  return sig(ix.catalog.weekplan, id => ix.workouts.get(id)) === sig(next.weekplan, id => next.workouts.find(w => w.id === id))
}

export interface DayDiff {
  day: Weekday; before?: string; after?: string
  changes: { name: string; kind: 'neu' | 'raus' | 'sätze' | 'bleibt'; detail?: string }[]
}
/** Unterschied je Wochentag: welche Leitern kommen dazu, fallen weg, ändern die Satzzahl */
export function planDiff(ix: Index, user: UserState, next: Plan): DayDiff[] {
  const name = (pid: ProgressionId) => (ix.progressions.has(pid) ? currentStep(ix, user, pid).exercise.name : pid)
  return WEEK_ORDER.flatMap(day => {
    const a = ix.catalog.weekplan[day] ? ix.workouts.get(ix.catalog.weekplan[day]!) : undefined
    const b = next.weekplan[day] ? next.workouts.find(w => w.id === next.weekplan[day]) : undefined
    if (!a && !b) return []
    const setsOf = (w: Workout | undefined, pid: ProgressionId) => {
      const sl = w?.slots.find(s => s.progression === pid)
      return sl ? sl.sets ?? (ix.progressions.has(pid) ? slotStep(ix, user, sl).target.sets : 0) : 0
    }
    const changes: DayDiff['changes'] = []
    for (const sl of b?.slots ?? []) {
      const before = setsOf(a, sl.progression), after = setsOf(b, sl.progression)
      changes.push(!before ? { name: name(sl.progression), kind: 'neu', detail: sl.reason }
        : before !== after ? { name: name(sl.progression), kind: 'sätze', detail: t('logic.setsChange', { before, after }) }
        : { name: name(sl.progression), kind: 'bleibt' })
    }
    for (const sl of a?.slots ?? []) if (!b?.slots.some(x => x.progression === sl.progression)) changes.push({ name: name(sl.progression), kind: 'raus' })
    return [{ day, before: a?.name, after: b?.name, changes }]
  })
}

/* ── Phasen: Pause/krank, Urlaub, Verletzung, Equipment ──────────────────── */

export const PHASE_LABEL: Record<PhaseKind, string> = labels(['pause', 'vacation', 'injury', 'equipment'] as const, k => `logic.phase.${k}`)
export const TENDON_LABEL: Record<Tendon, string> = labels(TENDONS, k => `logic.tendon.${k}`)
export const MUSCLE_LABEL: Record<MuscleArea, string> = labels(MUSCLE_AREAS, k => `logic.muscle.${k}`)
export const AREA_LABEL: Record<BodyArea, string> = { ...TENDON_LABEL, ...MUSCLE_LABEL }
const isTendon = (a: BodyArea): a is Tendon => (TENDONS as string[]).includes(a)

/** Muskelbereiche einer Übung – abgeleitet aus Bewegungsmuster und Übung (fachlich grob, reicht zum
    Sperren bei einer Zerrung): Zug = oberer Rücken + Oberarm, Druck = Oberarm (+ Brust bei Dips und
    Liegestütz-Mustern), Rumpf = Bauch, Kniebeuge/Hüftstreckung = Oberschenkel. */
export function musclesOf(exercise: ExerciseId, meta: ExerciseMeta): MuscleArea[] {
  const has = (...xs: string[]) => xs.some(x => exercise.includes(x))
  const out = new Set<MuscleArea>()
  switch (meta.pattern) {
    case 'vertical-pull': out.add('upperBack').add('arms'); if (has('muscle-up', 'ring-transition')) out.add('chest'); break
    case 'horizontal-pull': out.add('upperBack').add('arms'); if (has('lever')) out.add('abs'); break
    case 'vertical-push': out.add('arms'); if (has('dip')) out.add('chest'); break
    case 'horizontal-push': out.add('chest').add('arms'); if (has('planche')) out.add('abs'); break
    case 'squat': out.add('thigh'); if (has('pistol', 'shrimp')) out.add('calf'); break
    case 'hinge': out.add('thigh'); break
    case 'core':
      out.add('abs')
      if (has('l-sit', 'v-sit', 'manna', 'elbow-lever', 'crow')) out.add('arms')
      if (has('flag', 'side-lever') && !has('dragon')) out.add('upperBack').add('arms')
      break
    case 'conditioning':
      out.add('thigh').add('abs')
      if (has('burpee', 'squat-thrust', 'bear-crawl', 'mountain', 'inchworm')) out.add('arms').add('chest')
      break
    case 'isolation':
      if (has('curl', 'triceps')) out.add('arms')
      if (has('fly')) out.add('chest')
      if (has('calf', 'tibialis')) out.add('calf')
      if (has('hang', 'skin-the-cat', 'scapula', 'dislocate', 'external-rotation', 'face-pull')) out.add('upperBack')
      if (has('wrist')) out.add('arms')
      break
  }
  return [...out]
}
/** ab dieser Sehnenbelastung (0–3) ruht eine Übung bei Verletzung – jede Belastung des Gelenks */
const INJURY_STRESS = 1

export const activePhases = (user: UserState, date: string) => (user.phases ?? []).filter(p => p.from <= date && (!p.to || p.to >= date))
/** Pause oder Urlaub heute? – dann ist nichts fällig */
export const restingPhase = (user: UserState, date: string) => activePhases(user, date).find(p => p.kind === 'pause' || p.kind === 'vacation')

/** Warum eine Übung heute ruht (Verletzung, fehlendes Gerät) – sonst null */
export function phaseBlock(phases: Phase[], meta: ExerciseMeta | undefined, exercise?: ExerciseId): string | null {
  if (!meta) return null
  for (const p of phases) {
    if (p.kind === 'injury') {
      const muscles = exercise ? musclesOf(exercise, meta) : []
      const hit = (p.tendons ?? []).filter(a => (isTendon(a) ? (meta.stress[a] ?? 0) >= INJURY_STRESS : muscles.includes(a)))
      if (hit.length) return t('logic.injuredBy', { joints: hit.map(x => AREA_LABEL[x]).join(', ') })
    }
    if (p.kind === 'equipment' && !usable(meta, p.equipment ?? [])) return t('logic.noEquipment')
  }
  return null
}

/** Wiedereinstieg: in der Woche nach einer Pause je Übung ein Satz weniger (mindestens zwei) */
export function reentry(user: UserState, date: string): boolean {
  return (user.phases ?? []).some(p => (p.kind === 'pause' || p.kind === 'vacation') && p.to && p.to < date && date <= addDays(p.to, 7))
}

/** neue Phase ab `from`; days = Länge in Tagen, null = bis auf Weiteres */
export function newPhase(kind: PhaseKind, from: string, days: number | null, extra: Pick<Phase, 'tendons' | 'equipment'> = {}): Phase {
  return { id: `${from}-${kind}`, kind, from, ...(days ? { to: addDays(from, days - 1) } : {}), ...extra }
}
/** Phase einfügen (gleiche id ersetzt) */
export const withPhase = (user: UserState, p: Phase): UserState =>
  ({ ...user, phases: [...(user.phases ?? []).filter(x => x.id !== p.id), p] })
/** Phase beenden: endet gestern; hat sie heute erst begonnen, fällt sie weg */
export function withPhaseEnded(user: UserState, id: string, today: string): UserState {
  const phases = (user.phases ?? []).flatMap(p => p.id !== id ? [p] : p.from >= today ? [] : [{ ...p, to: addDays(today, -1) }])
  return { ...user, phases }
}
export const fmtPhase = (p: Phase) => `${PHASE_LABEL[p.kind]}${p.kind === 'injury' && p.tendons?.length ? ` · ${p.tendons.map(t => AREA_LABEL[t]).join(', ')}` : ''}`
  + (p.to ? t('logic.phaseUntil', { date: fmtShortDate(p.to) }) : t('logic.phaseOpen'))

/* ── Einstufung (Kurztest) ───────────────────────────────────────────────── */

export interface PlacementChange { pid: ProgressionId; ladder: string; from: number; to: number; total: number; fromName: string; toName: string }
/** Was der Kurztest höher einstufen würde – nie zurück (Freischaltungen bleiben verdient) */
export function placementChanges(ix: Index, user: UserState, placed: Record<ProgressionId, number>): PlacementChange[] {
  return Object.entries(placed).flatMap(([pid, to]) => {
    const p = ix.progressions.get(pid)
    if (!p) return []
    const step = currentStep(ix, user, pid)
    if (to <= step.index) return []
    const name = (i: number) => ix.exercises.get(p.steps[i].exercise)?.name ?? ''
    return [{ pid, ladder: progressionName(ix, pid), from: step.index, to, total: p.steps.length, fromName: step.exercise.name, toName: name(to) }]
  })
}
/** „Kann ich schon“: alle Ziel-Leitern eines Skills auf ihre letzte Stufe setzen (rückgängig über
    die Leiter, eine Stufe zurück) – erspart das Freischalten Stufe für Stufe */
export function withSkillReached(ix: Index, user: UserState, skill: Skill): UserState {
  const current = { ...user.current }
  for (const pid of skill.targets) {
    const steps = ix.progressions.get(pid)?.steps
    if (steps?.length) current[pid] = steps[steps.length - 1].exercise
  }
  return { ...user, current }
}
/** Stufen, die vorne in bestehende Leitern eingefügt wurden (Katalog-Ausbau 14.10.2026): wer schon
    trainiert und dort keine Stufe gewählt hat, stand bisher auf der alten ersten Stufe – dabei bleibt es */
export const STEP_PINS: Record<ProgressionId, ExerciseId> = {
  'l-sit': 'l-sit-floor', handstand: 'handstand-wall', 'muscle-up-transition': 'muscle-up-band',
  'planche-advanced': 'adv-tuck-planche', scapula: 'scapula-shrug',
  'pull-up': 'pull-up', dip: 'dip', 'horizontal-push': 'decline-push-up', 'split-squat': 'bulgarian-split-squat',
  'one-arm-pull-up': 'one-arm-negative', row: 'body-row',
  'hip-hinge': 'single-leg-glute-bridge', calf: 'calf-raise-single-leg',
}
export const needsStepPins = (user: UserState) => Object.keys(STEP_PINS).some(pid => !user.current[pid])
export function withStepPins(user: UserState): UserState {
  const add = Object.fromEntries(Object.entries(STEP_PINS).filter(([pid]) => !user.current[pid]))
  return Object.keys(add).length ? { ...user, current: { ...add, ...user.current } } : user
}
/** Einstufung übernehmen: aktuelle Stufe je Leiter setzen */
export function withPlacement(ix: Index, user: UserState, changes: PlacementChange[]): UserState {
  const current = { ...user.current }
  for (const c of changes) { const ex = ix.progressions.get(c.pid)?.steps[c.to]?.exercise; if (ex) current[c.pid] = ex }
  return { ...user, current }
}

/* ── Vorlagen (Bibliothek) ───────────────────────────────────────────────── */

/** Plan-Vorlage → Nutzerplan. Workouts bekommen Keys `<vorlage>-<workout>`; passt die Zahl der
    Profil-Trainingstage, liegen die Workouts auf deinen Tagen (in Wochenreihenfolge), sonst auf
    denen der Vorlage. Bisherige Workouts bleiben (eigene aktiv, andere als gelöscht – Verlauf). */
export function planFromTemplate(ix: Index, base: Plan, tpl: Template, days: Weekday[] = []): Plan {
  const key = (id: WorkoutId) => `${tpl.id}-${id}`.slice(0, 80)
  const known = new Set(ix.progressions.keys())
  const workouts = tpl.workouts.map(w => ({ ...structuredClone(w), id: key(w.id), slots: w.slots.filter(s => known.has(s.progression)) }))
  const tplDays = WEEK_ORDER.filter(d => tpl.weekplan?.[d])
  const mine = WEEK_ORDER.filter(d => days.includes(d))
  const target = mine.length === tplDays.length ? mine : tplDays
  const weekplan = Object.fromEntries(tplDays.map((d, i) => [target[i], key(tpl.weekplan![d]!)])) as Plan['weekplan']
  const fresh = new Set(workouts.map(w => w.id))
  const kept = base.workouts.filter(w => !fresh.has(w.id)).map(w => (w.custom ? w : { ...w, archived: true }))
  return { ...base, source: 'catalog', name: tpl.name, workouts: [...workouts, ...kept], weekplan }
}
/** Workout-Vorlage → eigenes Workout (eigener Key, ohne Wochentag) */
export function workoutFromTemplate(ix: Index, tpl: Template): Workout {
  const w = tpl.workouts[0]
  const known = new Set(ix.progressions.keys())
  return { ...structuredClone(w), id: workoutKey(tpl.name, ix.workouts.keys()), name: tpl.name, slots: w.slots.filter(s => known.has(s.progression)), custom: true }
}
export const LEVEL_LABEL: Record<Template['level'], string> = labels(['beginner', 'intermediate', 'advanced'] as const, k => `logic.level.${k}`)

/* ── Skills-Übersicht ────────────────────────────────────────────────────── */

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Übung, die den Skill selbst zeigt (Bild oben auf der Skill-Seite, Ziel-Kachel): gleiche ID wie der
    Skill, sonst die schwerste Stufe der Ziel-Leitern, die so heißt wie er (auch mit Zusatz in Klammern:
    „L-Sit (Parallettes)“, nicht „Handstand Kick-ups“), sonst
    die letzte Stufe der ersten Ziel-Leiter. `has` filtert z. B. auf Übungen mit 3D-Bewegung. */
export function skillShowcase(ix: Index, skill: Skill, has: (id: ExerciseId) => boolean = () => true): Exercise | undefined {
  const own = ix.exercises.get(skill.id)
  if (own && has(own.id)) return own
  const ladders = skill.targets.map(pid => ix.progressions.get(pid)?.steps.map(s => s.exercise) ?? [])
  const steps = ladders.flat().filter(id => ix.exercises.has(id))
  const name = plain(skill.name)
  const named = [...steps].reverse().find(id => has(id) && plain(ix.exercises.get(id)!.name.replace(/\s*\(.*\)\s*$/, '')) === name)
  const last = [...(ladders.find(l => l.length) ?? [])].reverse().find(id => ix.exercises.has(id) && has(id))
  const id = named ?? last ?? [...steps].reverse().find(has) ?? steps[steps.length - 1]
  return id ? ix.exercises.get(id) : undefined
}

export interface SkillCard {
  skill: Skill; share: number; stage: string; current: string; lead?: ProgressionId
  region?: Region; goal: boolean; started: boolean; reached: boolean; missing: string[]; score: number
}
/** Alle Skills mit Fortschritt – Ziele zuerst, dann begonnene (nach Fortschritt), dann die
    realistischsten, erreichte am Ende */
export function skillOverview(ix: Index, user: UserState, sessions: Session[], skills: Skill[], meta?: Record<string, ExerciseMeta>): SkillCard[] {
  const goals = profileOf(ix, user).goals
  const choice = new Map(skillChoices(ix, user, skills, meta).map(c => [c.skill, c]))
  const cards = skills.filter(s => choice.has(s.id)).map((skill): SkillCard => {
    const p = goalProgress(ix, user, sessions, skill)
    const c = choice.get(skill.id)!
    const touched = skill.targets.some(pid => ix.progressions.has(pid) && (currentStep(ix, user, pid).index > 0
      || sessions.some(s => s.sets.some(x => ix.progressions.get(pid)!.steps.some(st => st.exercise === x.exercise)))))
    return { skill, share: p.share, stage: p.stage, current: p.current, lead: p.pid, region: ix.progressions.get(skill.targets[0])?.region,
      goal: goals.includes(skill.id), started: touched, reached: c.reached, missing: c.missing, score: c.score }
  })
  const rank = (c: SkillCard) => (c.goal ? 0 : c.reached ? 3 : c.started ? 1 : 2)
  return cards.sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? b.share - a.share : b.score - a.score))
}

/* ── Runden-Blöcke (z. B. Cindy) ─────────────────────────────────────────── */

export const circuitsOf = (w: Workout | undefined): Circuit[] => w?.circuits ?? []
/** neue ID aus dem Namen + Zeitstempel (stabil nach dem Anlegen) */
export const newCircuitId = (name: string): CircuitId =>
  `c-${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'runden'}-${Date.now().toString(36)}`
/** Block anlegen oder ersetzen (Reihenfolge bleibt), Werte in sinnvolle Grenzen */
export function withCircuit(w: Workout, c: Circuit): Workout {
  const clean: Circuit = {
    id: c.id, name: c.name.trim().slice(0, 80) || t('logic.circuit.defaultName'), mode: c.mode,
    ...(c.mode === 'amrap' ? { minutes: Math.min(120, Math.max(1, Math.round(c.minutes ?? 10))) } : { rounds: Math.min(100, Math.max(1, Math.round(c.rounds ?? 3))) }),
    items: c.items.slice(0, 12).map(x => ({ exercise: x.exercise, reps: Math.min(1000, Math.max(1, Math.round(x.reps))) })),
  }
  const list = circuitsOf(w)
  return { ...w, circuits: list.some(x => x.id === c.id) ? list.map(x => (x.id === c.id ? clean : x)) : [...list, clean] }
}
export const withoutCircuit = (w: Workout, id: CircuitId): Workout => ({ ...w, circuits: circuitsOf(w).filter(x => x.id !== id) })
/** „AMRAP 20 min“ bzw. „5 Runden auf Zeit“ */
export const fmtCircuitRule = (c: Circuit) => c.mode === 'amrap' ? t('logic.circuit.amrap', { min: c.minutes ?? 0 }) : t('logic.circuit.forTime', { n: c.rounds ?? 0 })
/** „5 Klimmzüge · 10 Liegestütze · 15 Kniebeugen“ (Halteübungen in Sekunden) */
export const fmtCircuitItems = (ix: Index, c: Circuit) => c.items.map(x => {
  const e = ix.exercises.get(x.exercise)
  return e?.unit === 'seconds' ? `${x.reps} s ${e.name}` : `${x.reps} ${e?.name ?? x.exercise}`
}).join(' · ')
export const circuitResultOf = (s: Session | undefined, id: CircuitId): CircuitResult | undefined => s?.circuits?.find(r => r.id === id)
export const withCircuitResult = (s: Session, r: CircuitResult): Session =>
  ({ ...s, circuits: [...(s.circuits ?? []).filter(x => x.id !== r.id), r] })
export const withoutCircuitResult = (s: Session, id: CircuitId): Session => ({ ...s, circuits: (s.circuits ?? []).filter(x => x.id !== id) })
/** „14 Runden + 7“ bzw. Zeit „12:30“ */
export const fmtCircuitResult = (c: Pick<Circuit, 'mode'>, r: CircuitResult) => c.mode === 'rounds'
  ? fmtClock(Math.round(r.durationSec ?? 0))
  : r.reps ? t('logic.circuit.roundsPlus', { n: r.rounds, reps: r.reps }) : tn('logic.circuit.roundsN', r.rounds)
/** besser als vorher? AMRAP: mehr Runden/Wdh.; feste Runden: schneller */
export function circuitBetter(c: Pick<Circuit, 'mode'>, a: CircuitResult, b: CircuitResult): boolean {
  if (c.mode === 'rounds') return (a.durationSec ?? Infinity) < (b.durationSec ?? Infinity)
  return a.rounds > b.rounds || (a.rounds === b.rounds && (a.reps ?? 0) > (b.reps ?? 0))
}
/** letztes Ergebnis desselben Blocks vor `before` (für „Zuletzt“) */
export function lastCircuitResult(sessions: Session[], id: CircuitId, before: string): { date: string; r: CircuitResult } | null {
  const hit = sessions.filter(s => s.date < before && !s.deleted).map(s => ({ date: s.date, r: circuitResultOf(s, id) }))
    .filter((x): x is { date: string; r: CircuitResult } => !!x.r).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  return hit ?? null
}
/** gesamte Wiederholungen je Übung eines Ergebnisses (AMRAP: volle Runden + angefangene Runde) */
export function circuitVolume(c: Circuit, r: CircuitResult): { exercise: ExerciseId; reps: number }[] {
  let rest = r.reps ?? 0
  return c.items.map(x => {
    const partial = Math.min(rest, x.reps); rest -= partial
    return { exercise: x.exercise, reps: x.reps * r.rounds + (c.mode === 'amrap' ? partial : 0) }
  })
}
/** Runden-Ergebnisse einer Einheit zum Anzeigen (Name, Ergebnis, Übungen) – auch wenn der Block
    inzwischen gelöscht ist (dann Standardname, Art aus dem Ergebnis) */
export function sessionCircuits(ix: Index, s: Session) {
  const defs = circuitsOf(ix.workouts.get(s.workout))
  return (s.circuits ?? []).map(r => {
    const c = defs.find(x => x.id === r.id)
    const mode = c?.mode ?? (r.durationSec !== undefined ? 'rounds' : 'amrap')
    // angezeigt wird die Regel („AMRAP 20 min“) – Runden-Blöcke haben keinen eigenen Namen
    return { id: r.id, name: c ? fmtCircuitRule(c) : t('logic.circuit.defaultName'), result: fmtCircuitResult({ mode }, r), items: c ? fmtCircuitItems(ix, c) : '' }
  })
}

/** Fokuszeile eines Workouts für die Anzeige: bei reinen Runden-Workouts aus den Übungen der
    Runden (Region ihrer Leiter), sonst der gespeicherte Fokus */
export function workoutFocus(ix: Index, w: Workout): string {
  if (w.slots.length || !circuitsOf(w).length) return w.focus
  const ex = new Set(circuitsOf(w).flatMap(c => c.items.map(x => x.exercise)))
  const pids = [...ix.progressions.values()].filter(p => p.steps.some(s => ex.has(s.exercise))).map(p => ({ progression: p.id }))
  return pids.length ? focusOf(ix, pids) : w.name
}

/** Suche über alle Leitern: Treffer je Stufe (Übungsname) bzw. Leitername – ohne Groß/Klein und
    Umlaute; aktuelle Stufe zuerst, höchstens 30 */
export function searchLadders(ix: Index, user: UserState, query: string): { pid: ProgressionId; exercise: Exercise; index: number; total: number; current: boolean }[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
  const q = norm(query.trim())
  if (!q) return []
  const out: { pid: ProgressionId; exercise: Exercise; index: number; total: number; current: boolean; score: number }[] = []
  for (const p of ix.progressions.values()) {
    const cur = currentStep(ix, user, p.id).exercise.id
    const ladderHit = norm(progressionName(ix, p.id)).includes(q)
    p.steps.forEach((st, index) => {
      const ex = ix.exercises.get(st.exercise)
      if (!ex) return
      const hit = norm(ex.name).includes(q)
      if (!hit && !(ladderHit && ex.id === cur)) return
      out.push({ pid: p.id, exercise: ex, index, total: p.steps.length, current: ex.id === cur, score: (norm(ex.name).startsWith(q) ? 0 : 1) + (ex.id === cur ? 0 : 0.5) })
    })
  }
  return out.sort((a, b) => a.score - b.score || a.exercise.name.localeCompare(b.exercise.name)).slice(0, 30)
    .map(({ score: _s, ...r }) => r)
}

/* ── Training-Screens: Ziel, Pause, Übungsliste, Zusammenfassung, Tauschen, Verletzung ─────────── */

/** Ziel einer Stufe in Teilen für die Anzeige: „3 × 4–6“ groß, „Wdh.“/„s“ als Einheit, „je Seite“
    darunter; `perSet` = Ziel je Satz („4–6 Wdh.“). `sets` = heute geplante Satzzahl (Abweichung vom Ziel). */
export interface TargetParts { sets: number; range: string; unit: string; perSide: boolean; main: string; perSet: string; full: string }
export function targetParts(target: Target, ex: Pick<Exercise, 'unit' | 'perSide'>, sets = target.sets): TargetParts {
  const perSide = ex.perSide || /\/\s*Seite/i.test(target.label)
  const body = target.label.replace(/\s*\/\s*Seite/i, '').trim()
  const at = body.indexOf('×')
  const rest = (at >= 0 ? body.slice(at + 1) : body).trim().replace(/\s+s$/, '')
  const range = rest || (target.min != null ? (target.max != null && target.max !== target.min ? `${target.min}–${target.max}` : String(target.min)) : 'max')
  const unit = ex.unit === 'seconds' ? 's' : t('training.unitReps')
  const main = `${sets} × ${range}`
  return { sets, range, unit, perSide, main, perSet: `${range} ${unit}`, full: `${main} ${unit}${perSide ? ` ${t('training.perSide')}` : ''}` }
}

/** Werte mehrerer Sätze mit Einheit einmal am Ende: „5 · 6 · 5 Wdh.“, „55 · 50 · 50 s“; mit Zusatzgewicht je Satz („8 +10 kg · 8 +10 kg“) */
export function fmtSetValues(sets: SetLog[], ex: Pick<Exercise, 'unit'>): string {
  if (!sets.length) return ''
  if (sets.some(x => x.weightKg)) return sets.map(x => `${x.value}${ex.unit === 'seconds' ? ' s' : ''}${x.weightKg ? ` +${fmtNum(x.weightKg)} kg` : ''}`).join(' · ')
  return `${sets.map(x => x.value).join(' · ')} ${ex.unit === 'seconds' ? 's' : t('training.unitReps')}`
}

/** Ein Satz mit Einheit: „6 Wdh.“, „45 s“, „8 Wdh. +10 kg“ */
export const fmtSetAmount = (x: Pick<SetLog, 'value' | 'weightKg'>, ex: Pick<Exercise, 'unit'>) =>
  `${fmtAmount(x.value, ex.unit === 'seconds' ? 'seconds' : 'reps')}${x.weightKg ? ` +${fmtNum(x.weightKg)} kg` : ''}`

/** Wie weit ein Wert das Ziel erreicht: 'top' = Schwelle für die nächste Stufe bzw. obere Grenze, 'in' = im Ziel, 'below' = darunter */
export function setReach(value: number, target: Target): 'top' | 'in' | 'below' | null {
  const top = target.unlockAt ?? target.max
  if (top != null && value >= top) return 'top'
  if (target.min != null) return value >= target.min ? 'in' : 'below'
  return null
}

/** Abstand in Worten: „heute“, „gestern“, „vor 5 Tagen“, „vor 2 Wochen“, „vor 3 Monaten“ */
export function fmtAgo(date: string, today: string): string {
  const days = Math.round((new Date(`${today}T12:00`).getTime() - new Date(`${date}T12:00`).getTime()) / 86_400_000)
  if (days <= 0) return t('training.ago.today')
  if (days === 1) return t('training.ago.yesterday')
  if (days < 14) return t('training.ago.days', { n: days })
  if (days < 60) return t('training.ago.weeks', { n: Math.floor(days / 7) })
  return t('training.ago.months', { n: Math.round(days / 30) })
}

/** Notiz der letzten Einheit dieses Workouts vor `before` – gehört in der Übungsliste nach oben */
export function lastWorkoutNote(sessions: Session[], workout: WorkoutId, before: string): { date: string; note: string } | null {
  const s = sessions.filter(x => !x.deleted && x.workout === workout && x.date < before && isTrained(x))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  return s?.note ? { date: s.date, note: s.note } : null
}

/** Nächster Plantag nach `date` (bis eine Woche voraus) mit seinem Workout */
export function nextPlanned(ix: Index, date: string): { date: string; workout: Workout } | null {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i)
    const w = ix.workouts.get(ix.catalog.weekplan[weekdayOf(d)] ?? '')
    if (w && !w.archived) return { date: d, workout: w }
  }
  return null
}

/** Zeilen für „Workout tauschen“: Schwerpunkt, Übungszahl, Dauer, letzte Einheit, nächster Plantag
    und das Label „Heute geplant“ bzw. „Längste Pause“ (freier Tag: Empfehlung nach Pause) */
export interface SwapOption { workout: Workout; focus: string; exercises: number; minutes: number | null; last: string | null; planned: string | null; tag: 'today' | 'longest' | null }
export function swapOptions(ix: Index, sessions: Session[], today: string): SwapOption[] {
  const todays = ix.catalog.weekplan[weekdayOf(today)]
  const recommended = recommendWorkout(ix, sessions, today)
  return workoutsInWeekOrder(ix).map(w => {
    const last = sessions.filter(s => !s.deleted && s.workout === w.id && s.date <= today && isTrained(s)).reduce<string | null>((m, s) => (!m || s.date > m ? s.date : m), null)
    let planned: string | null = null
    for (let i = 1; i <= 7 && !planned; i++) { const d = addDays(today, i); if (ix.catalog.weekplan[weekdayOf(d)] === w.id) planned = d }
    return {
      workout: w, focus: workoutFocus(ix, w),
      exercises: w.slots.filter(sl => ix.progressions.has(sl.progression)).length,
      minutes: estimateMinutes(sessions, w.id), last, planned,
      tag: todays === w.id ? 'today' : !todays && w.id === recommended ? 'longest' : null,
    }
  })
}

/** Verletzung: Bereiche nach Körperregion (nicht nach Gelenk/Muskel – das verlangte eine Diagnose) */
export const AREA_GROUPS: { id: 'arms' | 'trunk' | 'legs'; areas: BodyArea[] }[] = [
  { id: 'arms', areas: ['shoulder', 'arms', 'elbow', 'wrist'] },
  { id: 'trunk', areas: ['chest', 'upperBack', 'abs', 'back'] },
  { id: 'legs', areas: ['hip', 'thigh', 'knee', 'calf', 'ankle'] },
]

/** Live-Vorschau einer Phase: wie viele Übungen des Plans (aktuelle Stufen, ohne Doppelte) ruhen würden */
export function phaseImpact(ix: Index, user: UserState, meta: Record<ExerciseId, ExerciseMeta>, phase: Phase): { resting: number; total: number } {
  const seen = new Set<ExerciseId>()
  for (const w of ix.workouts.values()) {
    if (w.archived) continue
    for (const sl of w.slots) if (ix.progressions.has(sl.progression)) seen.add(slotStep(ix, user, sl).exercise.id)
  }
  const resting = [...seen].filter(id => !!phaseBlock([phase], meta[id], id)).length
  return { resting, total: seen.size }
}

/** Übungen des Tages in Blöcken: Skill zuerst, dann nach Körperregion der Leiter in Trainingsreihenfolge;
    `n` zählt über alle Blöcke (1 … N) */
export function slotGroups(ix: Index, slots: SlotView[]): { id: string; label: string; items: { slot: SlotView; n: number }[] }[] {
  const groups: { id: string; label: string; items: { slot: SlotView; n: number }[] }[] = []
  const keyOf = (s: SlotView) => (s.block === 'skill' ? 'skill' : ix.progressions.get(s.pid)?.region ?? 'other')
  const ordered = [...slots.filter(s => s.block === 'skill'), ...slots.filter(s => s.block !== 'skill')]
  for (const slot of ordered) {
    const id = keyOf(slot)
    let g = groups.find(x => x.id === id)
    if (!g) { g = { id, label: id === 'skill' ? BLOCK_LABEL.skill : regionLabel(id as Region | 'other'), items: [] }; groups.push(g) }
    g.items.push({ slot, n: 0 })
  }
  // Nummern in Anzeige-Reihenfolge (Block für Block)
  let n = 0
  for (const g of groups) for (const it of g.items) it.n = ++n
  return groups
}

/** Bewegung auf den Stufen durch eine Einheit: Stand vorher/nachher je trainierter Leiter, nur wo sich
    etwas getan hat; neu freigeschaltete Stufen zuerst */
export interface StageMove { pid: ProgressionId; step: Step; before: StageStatus; after: StageStatus; unlocked: boolean }
export function sessionStages(ix: Index, sessions: Session[], s: Session): StageMove[] {
  const upTo = sessions.filter(x => !x.deleted && x.date <= s.date)
  const before = upTo.filter(x => x.id !== s.id)
  if (!upTo.some(x => x.id === s.id)) upTo.push(s)
  const moves: StageMove[] = []
  const seen = new Set<ExerciseId>()
  for (const set of s.sets) {
    if (seen.has(set.exercise)) continue
    seen.add(set.exercise)
    const own = ix.progressions.get(set.progression)
    const p = own?.steps.some(x => x.exercise === set.exercise) ? own : [...ix.progressions.values()].find(x => x.steps.some(y => y.exercise === set.exercise))
    if (!p) continue
    const step = currentStep(ix, { current: { [p.id]: set.exercise }, paused: [] }, p.id)
    if (!step.next) continue
    const a = stageStatus(before, step), b = stageStatus(upTo, step)
    if (b.done > a.done || (b.ready && !a.ready)) moves.push({ pid: p.id, step, before: a, after: b, unlocked: b.ready && !a.ready })
  }
  return moves.sort((x, y) => Number(y.unlocked) - Number(x.unlocked) || Number(y.after.oneMore) - Number(x.after.oneMore))
}

/** Haltezeit einer Einheit (Sekunden-Übungen) und Differenz zur letzten Einheit desselben Workouts */
export function holdTotals(ix: Index, sessions: Session[], s: Session): { sec: number; delta: number | null } {
  const held = (x: Session) => x.sets.reduce((n, y) => n + (ix.exercises.get(y.exercise)?.unit === 'seconds' ? y.value : 0), 0)
  const prev = sessions.filter(x => !x.deleted && x.id !== s.id && x.workout === s.workout && x.date < s.date && x.sets.length)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  return { sec: held(s), delta: prev ? held(s) - held(prev) : null }
}

/** Technik-Texte für die Nachschlage-Seite: Fehler als Liste (im Katalog mit „ · “ getrennt),
    „Leichter: … Schwerer: …“ in zwei Teile; ohne dieses Schema bleibt `scaling` als Ganzes */
export function techniqueParts(tq: Pick<Exercise['technique'], 'faults' | 'scaling'>) {
  const faults = (tq.faults ?? '').split(/\s+·\s+/).map(x => x.trim()).filter(Boolean)
  const text = tq.scaling?.trim() ?? ''
  const easier = /(?:Leichter|Easier):\s*([^]*?)(?=\s*(?:Schwerer|Harder):|$)/i.exec(text)?.[1]?.trim() || null
  const harder = /(?:Schwerer|Harder):\s*([^]*)$/i.exec(text)?.[1]?.trim() || null
  return { faults, easier, harder, scaling: !easier && !harder && text ? text : null }
}

/** Fazit der Zusammenfassung: gesteigerte Übungen (Top 3 nach relativem Zuwachs), der Rest, Titel und Satz.
    „Stark.“ nur, wenn es etwas zu loben gibt – sonst ehrlich „Erledigt.“ */
export function summaryVerdict(sum: SessionSummary, stages: StageMove[] = []) {
  const up = sum.compare.filter(c => c.now > c.before)
    .sort((a, b) => (b.now - b.before) / Math.max(1, b.before) - (a.now - a.before) / Math.max(1, a.before))
  const rest = sum.compare.filter(c => c.now <= c.before)
  const parts = [
    ...(sum.records.length ? [tn('training.sum.recordsN', sum.records.length)] : []),
    ...(sum.compare.length ? [t('training.sum.improvedOf', { n: up.length, total: sum.compare.length })] : []),
  ]
  const strong = sum.records.length > 0 || stages.some(x => x.unlocked) || (up.length > 0 && up.length * 2 >= sum.compare.length)
  return { strong, up, top: up.slice(0, 3), others: [...up.slice(3), ...rest], line: parts.length ? `${parts.join(', ')}.` : null }
}

/* ── Skills & Log (Umbau nach den Entwürfen, Gruppe C) ───────────────────── */

/** Reihenfolge der Liste „Alle Skills“: Ziele stehen an ihrem normalen Platz (markiert), nicht vorangestellt –
    begonnene nach Fortschritt, dann die realistischsten, erreichte am Ende */
export function skillListOrder(cards: SkillCard[]): SkillCard[] {
  const rank = (c: SkillCard) => (c.reached ? 2 : c.started ? 0 : 1)
  return [...cards].sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? b.share - a.share : b.score - a.score))
}

/** Grund zu einem Zielvorschlag, der den Stand nicht wiederholt (der steht darüber): was noch fehlt,
    worauf er aufbaut, welche Körperregion er zu den Zielen ergänzt – sonst null (die Oberfläche
    nimmt dann den Kurztext des Skills) */
export function ideaReason(ix: Index, user: UserState, skills: Skill[], skill: SkillId, meta?: Record<string, ExerciseMeta>): string | null {
  const c = skillChoices(ix, user, skills, meta).find(x => x.skill === skill)
  if (!c) return null
  if (c.missing.length) return t('skills.reason.missing', { list: c.missing.join(', ') })
  const after = c.after && skills.find(s => s.id === c.after)?.name
  if (after) return t('skills.reason.after', { name: after })
  const goals = profileOf(ix, user).goals
  const regionOf = (id: SkillId) => ix.progressions.get(skills.find(s => s.id === id)?.targets[0] ?? '')?.region
  const own = regionOf(skill)
  if (!goals.length || !own || goals.some(g => regionOf(g) === own)) return null
  return t(`skills.reason.complements.${own}` as Key)
}

/** Wochentage, an denen eine Leiter laut Wochenplan trainiert wird (Montag zuerst) */
export function progressionDays(ix: Index, pid: ProgressionId): Weekday[] {
  return WEEK_ORDER.filter(d => {
    const w = ix.catalog.weekplan[d]
    return !!w && !!ix.workouts.get(w)?.slots.some(sl => sl.progression === pid)
  })
}
/** nächster Plantag einer Leiter ab heute (heute eingeschlossen); null, wenn sie in keinem geplanten Workout steht */
export function nextProgressionDay(ix: Index, pid: ProgressionId, today: string): { date: string; weekday: Weekday; today: boolean } | null {
  const days = new Set(progressionDays(ix, pid))
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i), weekday = weekdayOf(date)
    if (days.has(weekday)) return { date, weekday, today: i === 0 }
  }
  return null
}

/** Beste Einheit einer Stufe (größter Gegenwert, Zusatzgewicht eingerechnet) mit dem Abstand jedes Satzes
    zur Freischalt-Schwelle – „Beste Einheit: noch 3 Wdh. bis zum Ziel“, Sätze „5 5 4+1 5 3+2“.
    `gap` zählt nur die vorgegebenen Sätze; ohne Schwelle (manuelle Freischaltung) ist jeder Abstand 0. */
export function bestSessionGap(sessions: Session[], exercise: Exercise, target: Target, next?: Target, base: number = BODYWEIGHT.fallback):
  { date: string; sets: { value: number; weightKg?: number; gap: number }[]; gap: number } | null {
  const all = sessions.filter(s => !s.deleted).map(s => ({ date: s.date, sets: setsOf(s, exercise.id) })).filter(x => x.sets.length)
  if (!all.length) return null
  const score = (sets: SetLog[]) => setsScore(sets, exercise.unit, base)
  const best = all.reduce((a, b) => (score(b.sets) > score(a.sets) ? b : a))
  const sets = best.sets.map((x, i) => ({
    value: x.value, ...(x.weightKg ? { weightKg: x.weightKg } : {}),
    gap: i >= target.sets || target.unlockAt == null || meetsUnlock(x, target, next) ? 0 : target.unlockAt - x.value,
  }))
  return { date: best.date, sets, gap: sets.reduce((n, x) => n + x.gap, 0) }
}

/** Stufen, die eine Einheit freigeschaltet hat: mit ihr ist die Freischalt-Regel erfüllt, ohne sie nicht
    („Stufe 3 frei“ im Log) */
export function sessionUnlocks(ix: Index, sessions: Session[], s: Session): { pid: ProgressionId; next: Exercise; stage: number }[] {
  const before = sessions.filter(x => !x.deleted && x.date <= s.date && x.id !== s.id)
  const upTo = [...before, s]
  const out: { pid: ProgressionId; next: Exercise; stage: number }[] = []
  for (const id of new Set(s.sets.map(x => x.exercise))) {
    for (const p of ix.progressions.values()) {
      const i = p.steps.findIndex(st => st.exercise === id)
      if (i < 0) continue
      const st = p.steps[i], nx = p.steps[i + 1]
      const next = nx && ix.exercises.get(nx.exercise)
      if (next && readyToProgress(upTo, id, st.target, nx.target) && !readyToProgress(before, id, st.target, nx.target)) out.push({ pid: p.id, next, stage: i + 2 })
      break
    }
  }
  return out
}

/** Rückblick eines Monats für die Zeile unter dem Kalender: neue Bestwerte und freigeschaltete Stufen
    (`skip` = laufende Einheit, sie zählt erst mit „Fertig“) */
export function monthHighlights(ix: Index, sessions: Session[], month: string, user?: UserState, skip?: string): { records: number; unlocks: number } {
  return sessions.filter(s => !s.deleted && s.id !== skip && s.date.startsWith(month) && isTrained(s)).reduce((acc, s) => ({
    records: acc.records + sessionSummary(ix, sessions, s, user).records.length,
    unlocks: acc.unlocks + sessionUnlocks(ix, sessions, s).length,
  }), { records: 0, unlocks: 0 })
}

/** Kopf einer Woche im Log: „14.–20. Dez.“ bzw. „30. Nov. – 6. Dez.“ (Montag übergeben) */
export function fmtWeekRange(monday: string): string {
  const sun = addDays(monday, 6)
  const day = (d: string) => String(Number(d.slice(8, 10)))
  const full = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(intl(), { day: 'numeric', month: 'short' })
  if (monday.slice(5, 7) !== sun.slice(5, 7)) return `${full(monday)} – ${full(sun)}`
  return intl().startsWith('de') ? `${day(monday)}.–${full(sun)}` : `${full(monday)}–${day(sun)}`
}

/** Sätze einer (laufenden) Einheit: eingetragen und geplant, ruhende Übungen nicht mitgezählt –
    „Läuft · 1 von 33 Sätzen“ */
export function sessionSetProgress(ix: Index, user: UserState, sessions: Session[], s: Session, meta?: Record<ExerciseId, ExerciseMeta>): { done: number; planned: number } {
  const slots = workoutSlots(ix, s.workout, user, s, sessions, s.date, { meta }).filter(v => v.state !== 'paused')
  return { done: s.sets.length, planned: Math.max(s.sets.length, slots.reduce((n, v) => n + Math.max(v.planned, v.sets.length), 0)) }
}

/** Geräte einer Übung als kurze Zeile („Stange“, „Barren“) – erste Alternative, Boden und Wand zählen nicht */
export function exerciseEquipment(meta: Record<string, ExerciseMeta> | undefined, exercise: ExerciseId | undefined): string {
  const alt = exercise ? meta?.[exercise]?.equipment?.[0] ?? [] : []
  return alt.filter((e): e is keyof typeof EQUIPMENT_LABEL => e in EQUIPMENT_LABEL).map(e => EQUIPMENT_LABEL[e]).join(', ')
}

/** Challenges nach Testart: Wiederholungen (am Stück oder in einer Zeit), Halten, auf Zeit – eigene als eigene Gruppe */
export type ChallengeGroup = 'reps' | 'hold' | 'fortime' | 'custom'
export function challengeGroups(list: Challenge[]): { id: ChallengeGroup; items: Challenge[] }[] {
  const of = (c: Challenge): ChallengeGroup => (c.custom ? 'custom' : c.kind === 'fortime' ? 'fortime' : c.unit === 'seconds' ? 'hold' : 'reps')
  return (['reps', 'hold', 'fortime', 'custom'] as const).map(id => ({ id, items: list.filter(c => of(c) === id) })).filter(g => g.items.length)
}
/** Wert einer Challenge als Zahl und Einheit (Einheit klein daneben): „12“ „Wdh.“ · „22“ „s“ · „1:45“ „min“ */
export function challengeValueParts(c: Challenge, value: number): { n: string; unit: string } {
  if (!challengeMeasuresTime(c)) return { n: fmtNum(value), unit: t('logic.unitReps').trim() }
  const sec = Math.round(value)
  return sec < 60 ? { n: String(sec), unit: 's' } : { n: fmtClock(sec), unit: 'min' }
}

/** Übungen einer vergangenen Einheit für die Einheiten-Ansicht, nach Block gruppiert (Reihenfolge
    der Einheit): Stufe damals mit Vorgabe („Stufe 2/5“, „3 × 8–15 s“), Stand zur Freischaltung mit
    den Einheiten bis zu diesem Tag („Noch 1× bis Stufe 3“), Vergleich zum letzten Mal (Summe,
    Zusatzgewicht eingerechnet) und der Satz mit neuem Bestwert (Index, sonst -1). */
export interface SessionExerciseRow {
  exercise: Exercise; sets: SetLog[]; block: Block
  stage: string | null; goal: string; status: StageStatus | null
  delta: number | null; weighted: boolean; recordSet: number
}
export function sessionExerciseRows(ix: Index, sessions: Session[], s: Session, user?: UserState): { block: Block; rows: SessionExerciseRow[] }[] {
  const w = ix.workouts.get(s.workout)
  const sum = sessionSummary(ix, sessions, s, user)
  const upTo = sessions.filter(x => !x.deleted && x.date <= s.date)
  const groups: { block: Block; rows: SessionExerciseRow[] }[] = []
  for (const { exercise, sets } of sessionExercises(ix, s)) {
    // Leiter des Satzes; fehlt sie (ältere Daten), die Leiter mit der Übung – bevorzugt aus dem Workout
    const has = (id?: ProgressionId) => !!id && !!ix.progressions.get(id)?.steps.some(st => st.exercise === exercise.id)
    const pid = [sets[0]?.progression, ...(w?.slots.map(sl => sl.progression) ?? []), ...ix.progressions.keys()].find(has)
    const p = pid ? ix.progressions.get(pid) : undefined
    const i = p ? p.steps.findIndex(st => st.exercise === exercise.id) : -1
    const block: Block = w?.slots.find(sl => sl.progression === pid)?.block ?? 'extra'
    const target = i >= 0 ? p!.steps[i].target : undefined
    // Einheit nur, wenn die Vorgabe keine eigene hat („4 × 6–8“ → „4 × 6–8 Wdh.“, „3 × 8–15 s“ bleibt)
    const goal = !target ? '' : /\d$/.test(target.label) ? `${target.label}${exercise.unit === 'seconds' ? ' s' : t('logic.unitReps')}` : target.label
    const step = p && i >= 0 && p.steps.length > 1 ? {
      index: i, total: p.steps.length, exercise, target: target!,
      next: p.steps[i + 1] ? ix.exercises.get(p.steps[i + 1].exercise) : undefined, nextTarget: p.steps[i + 1]?.target,
    } : null
    const c = sum.compare.find(x => x.exercise.id === exercise.id)
    const rec = sum.records.find(r => r.exercise.id === exercise.id && r.kind === 'reps')
    const row: SessionExerciseRow = {
      exercise, sets, block, stage: step ? t('logic.stage', { i: i + 1, n: step.total }) : null, goal,
      status: step?.next ? stageStatus(upTo, step) : null,
      delta: c ? Math.round((c.now - c.before) * 10) / 10 : null, weighted: !!c?.weighted,
      recordSet: rec ? sets.findIndex(x => x.value === rec.value) : -1,
    }
    const g = groups.find(x => x.block === block)
    if (g) g.rows.push(row); else groups.push({ block, rows: [row] })
  }
  return groups
}

/* ── Heute & Plan: Skill vorn, Blöcke, Woche, Vorlagen ──────────────────── */

/** Liste mit „und“ vor dem letzten Glied: „Lower, Push und Pull“ */
export function fmtAnd(items: string[]): string {
  if (items.length < 2) return items[0] ?? ''
  return t('plan.listAnd', { rest: items.slice(0, -1).join(', '), last: items[items.length - 1] })
}

/** Skill, den ein Workout trainiert: zuerst ein Ziel-Skill, dessen Leiter im Workout steht (Skill-Slots
    zuerst), sonst der Skill des ersten Skill-Slots. Ohne Treffer undefined. */
export function workoutSkill(w: Pick<Workout, 'slots'>, skills: Skill[], goals: SkillId[] = []): Skill | undefined {
  const slots = [...w.slots.filter(sl => sl.block === 'skill'), ...w.slots.filter(sl => sl.block !== 'skill')]
  const goal = slots.map(sl => skills.find(s => goals.includes(s.id) && s.targets.includes(sl.progression))).find(Boolean)
  return goal ?? w.slots.filter(sl => sl.block === 'skill').map(sl => skills.find(s => s.targets.includes(sl.progression))).find(Boolean)
}

/** Reihenfolge bei Gleichstand: Rumpf ergänzt meist, steht deshalb hinter Ziehen, Drücken und Beinen */
const REGION_RANK: (Region | 'other')[] = ['pull', 'push', 'legs', 'core', 'other']
/** Körperregionen eines Workouts, Hauptgruppe zuerst (meiste Übungen), höchstens zwei – „Weitere“ nur,
    wenn sonst nichts da ist */
export function workoutRegions(ix: Index, w: Pick<Workout, 'slots'>): string[] {
  const count = new Map<Region | 'other', number>()
  for (const sl of w.slots) {
    const r = ix.progressions.get(sl.progression)?.region ?? 'other'
    count.set(r, (count.get(r) ?? 0) + 1)
  }
  const ids = [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || REGION_RANK.indexOf(a) - REGION_RANK.indexOf(b))
  return (ids.length > 1 ? ids.filter(r => r !== 'other') : ids).slice(0, 2).map(r => regionLabel(r))
}

/** Unterzeile eines Workouts überall gleich: Skill vorn, dann der Schwerpunkt („L-Sit · Beine · Rumpf“).
    Reine Runden-Workouts: Schwerpunkt aus den Übungen der Runden. */
export function workoutLine(ix: Index, w: Workout, skills: Skill[], goals: SkillId[] = []): string {
  if (!w.slots.length) return workoutFocus(ix, w)
  const skill = workoutSkill(w, skills, goals)
  return [skill?.name, ...workoutRegions(ix, w)].filter(Boolean).join(' · ') || w.focus
}

export interface WorkoutBlock {
  /** „skill“ oder Körperregion */
  id: Region | 'skill' | 'other'
  label: string
  /** Sätze im Block */
  sets: number
  /** Slots in Anzeige-Reihenfolge, n = laufende Nummer über alle Blöcke (1-basiert) */
  slots: { slot: Workout['slots'][number]; step: Step & { fixed?: boolean }; sets: number; n: number }[]
}
/** Übungen eines Workouts in Blöcken für die Anzeige: Skill zuerst (Skill-Slots eines Skills und Leitern
    deiner Ziel-Skills), dann je Körperregion, Hauptgruppe zuerst. Innerhalb eines Blocks bleibt die
    Reihenfolge des Workouts. Nummern laufen durch. */
export function workoutBlocks(ix: Index, user: UserState, w: Pick<Workout, 'slots'>, skills: Skill[], goals: SkillId[] = []): WorkoutBlock[] {
  type Sl = Workout['slots'][number]
  const slots = w.slots.filter(sl => ix.progressions.has(sl.progression))
  const goalTargets = new Set(skills.filter(s => goals.includes(s.id)).flatMap(s => s.targets))
  const anyTarget = new Set(skills.flatMap(s => s.targets))
  const isSkill = (sl: Sl) => goalTargets.has(sl.progression) || (sl.block === 'skill' && anyTarget.has(sl.progression))
  const region = (sl: Sl): Region | 'other' => ix.progressions.get(sl.progression)?.region ?? 'other'
  const rest = slots.filter(sl => !isSkill(sl))
  const size = (id: Region | 'other') => rest.filter(sl => region(sl) === id).length
  const ids = [...new Set(rest.map(region))].sort((a, b) => size(b) - size(a) || REGION_RANK.indexOf(a) - REGION_RANK.indexOf(b))
  const groups: { id: WorkoutBlock['id']; items: Sl[] }[] = [{ id: 'skill' as const, items: slots.filter(isSkill) }, ...ids.map(id => ({ id, items: rest.filter(sl => region(sl) === id) }))]
  let n = 0
  return groups.filter(g => g.items.length).map(g => {
    const items = g.items.map(slot => {
      const step = slotStep(ix, user, slot)
      return { slot, step, sets: slot.sets ?? step.target.sets, n: ++n }
    })
    return { id: g.id, label: g.id === 'skill' ? BLOCK_LABEL.skill : regionLabel(g.id), sets: items.reduce((s, x) => s + x.sets, 0), slots: items }
  })
}


/** Nächster Plantag ab heute, an dem eine Leiter dran ist (für „Heute dran“ / „Wieder am Mi“), sonst null */
export function nextPlannedDay(ix: Index, pid: ProgressionId, today: string): { today: boolean; day: Weekday } | null {
  for (let i = 0; i < 7; i++) {
    const day = weekdayOf(addDays(today, i))
    const w = ix.workouts.get(ix.catalog.weekplan[day] ?? '')
    if (w && !w.archived && w.slots.some(sl => sl.progression === pid)) return { today: i === 0, day }
  }
  return null
}

/** Plan in Zahlen: Trainingstage pro Woche und typische Dauer je Einheit (Mittel der geschätzten, auf 5 min) */
export function planSummary(ix: Index, sessions: Session[]): { days: number; minutes: number | null } {
  const ids = WEEK_ORDER.map(d => ix.catalog.weekplan[d]).filter((id): id is WorkoutId => !!id && ix.workouts.has(id))
  const m = ids.map(id => estimateMinutes(sessions, id)).filter((x): x is number => !!x)
  return { days: ids.length, minutes: m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length / 5) * 5 : null }
}

export interface PlanDay extends WeekDay { day: Weekday; workout?: Workout }
/** Die laufende Woche des Plans (Mo–So) mit Tageszustand und Workout; done/total für „1 von 3“
    (trainierte Tage dieser Woche, höchstens so viele wie geplant) */
export function planWeek(ix: Index, sessions: Session[], activities: Activity[], today: string,
  opts: { running?: string; phases?: Phase[] } = {}): { days: PlanDay[]; done: number; total: number } {
  const days: PlanDay[] = weekStrip(ix, sessions, activities, today, opts).map((d, i) => {
    const w = ix.workouts.get(ix.catalog.weekplan[WEEK_ORDER[i]] ?? '')
    return { ...d, day: WEEK_ORDER[i], ...(w && !w.archived ? { workout: w } : {}) }
  })
  const total = days.filter(d => d.workout).length
  return { days, total, done: Math.min(total, days.filter(d => d.state === 'trained').length) }
}

/** Trainingstage ohne Ruhetag dazwischen (auch So → Mo), z. B. für „So und Mo ohne Pause dazwischen“ */
export function backToBackDays(weekplan: Partial<Record<Weekday, WorkoutId>>): [Weekday, Weekday][] {
  const on = (d: Weekday) => !!weekplan[d]
  return WEEK_ORDER.flatMap((d, i) => {
    const next = WEEK_ORDER[(i + 1) % 7]
    return on(d) && on(next) ? [[d, next] as [Weekday, Weekday]] : []
  })
}

/* Vorlagen */

const plainName = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')
/** Titel ohne die Tageszahl am Ende („Muscle-up-Programm 3×“ → „Muscle-up-Programm“) – die steht in der Metazeile */
export const templateTitle = (name: string) => name.replace(/\s*\d+\s*×\s*$/, '').trim()
/** Skill, um den eine Vorlage gebaut ist: der längste Skill-Name, der im Namen der Vorlage steckt */
export function templateSkill(tpl: Pick<Template, 'name'>, skills: Skill[]): Skill | undefined {
  const name = plainName(tpl.name)
  return skills.filter(s => plainName(s.name).length > 2 && name.includes(plainName(s.name)))
    .sort((a, b) => b.name.length - a.name.length)[0]
}
export type TemplateGroup = 'body' | 'skill' | 'short'
export const TEMPLATE_GROUPS: TemplateGroup[] = ['body', 'skill', 'short']
/** Gruppe in der Vorlagen-Liste: Skill-Programme (um einen Skill gebaut), wenig Zeit oder Geräte
    (höchstens 2 Tage, höchstens 45 min oder ohne Stange, Barren, Ringe), sonst ganzer Körper */
export function templateGroup(tpl: Template, skills: Skill[]): TemplateGroup {
  if (templateSkill(tpl, skills)) return 'skill'
  const big: Equipment[] = ['bar', 'rings', 'dip-bars', 'parallettes', 'pole']
  if ((tpl.days ?? 0) <= 2 || tpl.minutes <= 45 || !tpl.equipment.some(e => big.includes(e))) return 'short'
  return 'body'
}
/** Geräte der Vorlage, die in deiner Ausrüstung fehlen (Boden und Wand gelten als vorhanden) */
export const missingEquipment = (tpl: Pick<Template, 'equipment'>, have: Equipment[]) =>
  tpl.equipment.filter(e => e !== 'floor' && e !== 'wall' && !have.includes(e))
/** Voraussetzung einer Vorlage aus ihrem Skill: Übungen (Stufe, die du mindestens brauchst) und was davon fehlt */
export function templatePrereq(ix: Index, user: UserState, tpl: Pick<Template, 'name'>, skills: Skill[]): { names: string[]; missing: string[] } | null {
  const skill = templateSkill(tpl, skills)
  const pre = (skill?.prerequisites ?? []).filter(p => ix.progressions.get(p.progression)?.steps[p.minStep])
  if (!pre.length) return null
  const name = (p: { progression: ProgressionId; minStep: number }) =>
    ix.exercises.get(ix.progressions.get(p.progression)!.steps[p.minStep].exercise)?.name ?? progressionName(ix, p.progression)
  return {
    names: pre.map(name),
    missing: pre.filter(p => currentStep(ix, user, p.progression).index < p.minStep).map(name),
  }
}
/** Sehnen, die eine Vorlage stark belastet: auf deiner Stufe in mindestens einem Drittel der Übungen
    (und mindestens dreimal) mit voller Last (2) – für den Hinweis über „Plan übernehmen“ */
export function templateStress(ix: Index, user: UserState, tpl: Pick<Template, 'workouts'>, meta: Record<ExerciseId, ExerciseMeta>): Tendon[] {
  const ex = tpl.workouts.flatMap(w => w.slots).filter(sl => ix.progressions.has(sl.progression))
    .map(sl => currentStep(ix, user, sl.progression).exercise.id)
  if (!ex.length) return []
  return TENDONS.map(td => ({ td, n: ex.filter(id => (meta[id]?.stress[td] ?? 0) >= 2).length }))
    .filter(x => x.n >= 3 && x.n / ex.length >= 1 / 3)
    .sort((a, b) => b.n - a.n).slice(0, 2).map(x => x.td)
}
/** Was „Plan übernehmen“ ersetzt: die Workouts deiner Woche (Wochenreihenfolge, ohne Doppelte) und die
    Tage, auf denen der neue Plan liegt */
export function planReplaces(ix: Index, next: Pick<Plan, 'weekplan'>): { names: string[]; days: Weekday[] } {
  const names = [...new Set(WEEK_ORDER.map(d => ix.workouts.get(ix.catalog.weekplan[d] ?? '')?.name).filter((x): x is string => !!x))]
  return { names, days: WEEK_ORDER.filter(d => next.weekplan[d]) }
}

/* ── Profil & Onboarding: Ziele, Ausrüstung, Kurztest, Tage, Planwoche ───── */

/** „Beliebter Einstieg“ oben in der Zielwahl (Onboarding) – bekannte Skills, mit denen viele anfangen */
export const POPULAR_SKILLS: SkillId[] = ['muscle-up', 'handstand', 'l-sit', 'front-lever']

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced'
/** Schwierigkeit eines Skills unabhängig vom eigenen Stand (Zielwahl, bevor es Stufen gibt): Mittel
    der Schwierigkeit aller Stufen seiner Ziel-Leitern – Einsteiger < 3,25 ≤ Fortgeschritten < 4,25 ≤ Profi */
export function skillLevel(ix: Index, skill: Skill, meta: Record<string, ExerciseMeta> = ix.catalog.meta ?? {}): SkillLevel {
  const d = skill.targets.flatMap(pid => ix.progressions.get(pid)?.steps.map(s => meta[s.exercise]?.difficulty ?? 3) ?? [])
  const avg = d.length ? d.reduce((a, b) => a + b, 0) / d.length : 3
  return avg < 3.25 ? 'beginner' : avg < 4.25 ? 'intermediate' : 'advanced'
}
/** Geräte, die ein Skill selbst braucht (an der Übung, die ihn zeigt): die genügsamste Alternative,
    Boden und Wand zählen nicht – leer = ohne Gerät */
export function skillGear(ix: Index, skill: Skill, meta: Record<string, ExerciseMeta> = ix.catalog.meta ?? {}): Equipment[] {
  const ex = skillShowcase(ix, skill)
  const alts = (ex ? meta[ex.id]?.equipment : undefined) ?? []
  const clean = alts.map(a => a.filter(e => e !== 'floor' && e !== 'wall'))
  return clean.length ? clean.reduce((a, b) => (b.length < a.length ? b : a)) : []
}

/** Geräte ohne Boden und Wand (die gelten immer) */
export type GearId = Exclude<Equipment, 'floor' | 'wall'>
/** Geräte-Gruppen der Ausrüstung: Grundausstattung zuerst, dann Extras */
export const GEAR_GROUPS: { id: 'basic' | 'extra'; items: GearId[] }[] = [
  { id: 'basic', items: ['bar', 'dip-bars', 'rings', 'parallettes', 'box'] },
  { id: 'extra', items: ['band', 'weight', 'ab-wheel', 'pole'] },
]
/** „Typische Geräte anhaken für“ – Zuhause, Park, Studio */
export const GEAR_PRESETS: Record<'home' | 'park' | 'gym', GearId[]> = {
  home: ['bar', 'band', 'parallettes'],
  park: ['bar', 'dip-bars', 'box', 'pole'],
  gym: ['bar', 'dip-bars', 'rings', 'parallettes', 'box', 'band', 'weight', 'ab-wheel'],
}
/** Geräte an- oder abwählen (Reihenfolge wie in GEAR_GROUPS) */
export function withGear(p: Profile, ids: Equipment[], on: boolean): Profile {
  const set = new Set(p.equipment)
  for (const id of ids) { if (on) set.add(id); else set.delete(id) }
  const order = GEAR_GROUPS.flatMap(g => g.items) as Equipment[]
  return { ...p, equipment: [...order.filter(e => set.has(e)), ...[...set].filter(e => !order.includes(e))] }
}

/* Kurztest im Onboarding: Schätzung in Bereichen statt genauer Zahl. Jede Antwort steht für einen
   Wert, mit dem die vorhandene Einstufung (domain/assessment.ts placement) rechnet – immer die
   untere Grenze des Bereichs, damit niemand zu hoch einsteigt. Die genaue Einstufung im Profil
   bleibt mit Zahlen. */
export type QuickKind = 'reps' | 'seconds' | 'hold' | 'level'
export interface QuickOption { id: string; title: string; value: number }
export interface QuickTest { id: string; name: string; kind: QuickKind; options: QuickOption[]; progressions: ProgressionId[] }
type TestDef = { id: string; name: string; unit: 'reps' | 'seconds' | 'level'; levels?: string[] }
/** Halteübungen als Varianten (je etwa 10 s): Noch nicht / Knie angezogen / Ein Bein gestreckt /
    Beide gestreckt → Sekunden in der vollen Variante (L-Sit-Schwellen 5/10 s: Ein Bein → Stufe 2,
    Beide → Stufe 3) */
const HOLD_VALUES: Record<string, number[]> = { 'l-sit': [0, 0, 5, 10], hollow: [0, 0, 0, 10] }
const HOLD_IDS = ['none', 'tuck', 'oneLeg', 'both'] as const
/** Sekunden-Bereiche (Handstand an der Wand) */
const SECOND_RANGES: QuickOption[] = [
  { id: '0', title: '0', value: 0 }, { id: '1-14', title: '1–14', value: 1 }, { id: '15-29', title: '15–29', value: 15 },
  { id: '30-59', title: '30–59', value: 30 }, { id: '60+', title: '60+', value: 60 },
]
/** Antwortmöglichkeiten eines Tests mit dem Wert, für den jede steht (untere Grenze) */
export function quickOptions(test: TestDef): { kind: QuickKind; options: QuickOption[] } {
  if (test.unit === 'reps') return { kind: 'reps', options: REP_RANGES.map(r => ({ id: r.id, title: r.title, value: r.min })) }
  if (test.unit === 'level') return {
    kind: 'level', options: (test.levels ?? []).map((l, i) => {
      const key = `onboarding.test.level.${test.id}.${i}` as Key
      const title = t(key)
      return { id: String(i), title: title === key ? l.charAt(0).toUpperCase() + l.slice(1) : title, value: i }
    }),
  }
  const hold = HOLD_VALUES[test.id]
  if (hold) return { kind: 'hold', options: HOLD_IDS.map((id, i) => ({ id, title: t(`onboarding.test.hold.${id}`), value: hold[i] })) }
  return { kind: 'seconds', options: SECOND_RANGES }
}
/** Antwort zu einem gespeicherten Wert (Rückweg im Onboarding): die höchste Option, die er erreicht */
export function quickAnswerOf(test: QuickTest, value: number | undefined): string | null {
  if (value == null) return null
  return [...test.options].reverse().find(o => value >= o.value)?.id ?? null
}
/** Tests für den Kurztest: `main` passt zu den Zielen (Ziel-, Hilfs- und Voraussetzungs-Leitern) und
    zur Ausrüstung, `more` nur zur Ausrüstung („Weitere Übungen“). Ohne Ziele steht alles Machbare oben. */
export function quickTests(ix: Index, user: UserState, tests: TestDef[], rules: { progression: ProgressionId; test: string }[],
  skills: Skill[], meta: Record<string, ExerciseMeta> = ix.catalog.meta ?? {}): { main: QuickTest[]; more: QuickTest[] } {
  const p = profileOf(ix, user)
  const have = [...new Set([...p.equipment, 'floor', 'wall'])] as Equipment[]
  const goals = p.goals.map(g => skills.find(s => s.id === g)).filter((s): s is Skill => !!s)
  const wanted = new Set(goals.flatMap(s => [...s.targets, ...s.support, ...s.prerequisites.map(x => x.progression)]))
  const all = tests.flatMap((test): { q: QuickTest; fits: boolean; relevant: boolean }[] => {
    const progressions = rules.filter(r => r.test === test.id).map(r => r.progression).filter(pid => ix.progressions.has(pid))
    if (!progressions.length) return []
    // machbar, wenn die erste Stufe der Hauptleiter (erste Regel) mit den Geräten geht – Rudern unterm
    // Tisch macht den Klimmzug-Test nicht machbar
    const ex = ix.progressions.get(progressions[0])!.steps[0]?.exercise
    const fits = !ex || !meta[ex] || usable(meta[ex], have)
    const key = `onboarding.test.name.${test.id}` as Key
    const name = t(key) === key ? test.name : t(key)
    return [{ q: { id: test.id, name, ...quickOptions(test), progressions }, fits, relevant: !goals.length || progressions.some(pid => wanted.has(pid)) }]
  })
  return { main: all.filter(x => x.fits && x.relevant).map(x => x.q), more: all.filter(x => x.fits && !x.relevant).map(x => x.q) }
}

/** Aufzählung im Satz: „Muscle-up, Handstand und L-Sit“ */
export const joinList = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${t('onboarding.and')} ${items[items.length - 1]}`

/** Vorauswahl der Trainingstage im Onboarding und Dauer-Pillen */
export const DEFAULT_DAYS: Weekday[] = ['mon', 'wed', 'fri']
export const MINUTE_CHOICES = [30, 45, 60, 90] as const
/** Trainingstage direkt hintereinander (auch So → Mo), je Paar [erster, zweiter] in Wochenreihenfolge */
export function backToBack(days: Weekday[]): [Weekday, Weekday][] {
  const on = WEEK_ORDER.filter(d => days.includes(d))
  if (on.length < 2) return []
  return on.flatMap((d): [Weekday, Weekday][] => {
    const next = WEEK_ORDER[(WEEK_ORDER.indexOf(d) + 1) % 7]
    return days.includes(next) ? [[d, next]] : []
  })
}
/** gleichmäßig verteilte Trainingstage für n Tage (Hinweis „Besser: Mo, Mi, Fr“) */
export function spreadDays(n: number): Weekday[] {
  const m: Record<number, Weekday[]> = {
    1: ['mon'], 2: ['mon', 'thu'], 3: ['mon', 'wed', 'fri'], 4: ['mon', 'tue', 'thu', 'fri'],
    5: ['mon', 'tue', 'wed', 'fri', 'sat'], 6: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  }
  return m[n] ?? [...WEEK_ORDER]
}
/** Schwerpunkt eines Tagesthemas: Ziel-Skills des Themas zuerst, dann die Körperregionen
    („Handstand · Drücken · Rumpf“) */
export function themeFocus(ix: Index, user: UserState, skills: Skill[], theme: { regions: Region[] }): string {
  const goals = profileOf(ix, user).goals.map(g => skills.find(s => s.id === g)).filter((s): s is Skill => !!s)
  // Rumpf läuft an jedem Tag mit – Rumpf-Skills nennen wir darum keinem Tag zu, nur Haupt-Bereiche
  const names = goals.filter(s => { const r = ix.progressions.get(s.targets[0])?.region; return !!r && r !== 'core' && theme.regions.includes(r) }).map(s => s.name)
  return [...names, ...theme.regions.map(r => regionLabel(r))].join(' · ')
}

export interface PlanDayView {
  day: Weekday; workout: WorkoutId; name: string
  /** Skill zuerst, dann Regionen: „Muscle-up · Ziehen · Rumpf“ */
  focus: string
  exercises: string[]
  /** geschätzte Dauer inkl. Aufwärmen, auf 5 min gerundet */
  minutes: number
}
/** Woche eines Plans als kompakte Tageszeilen (Onboarding „Dein Plan“): Workout, Schwerpunkt mit
    trainiertem Skill vorn, Übungen auf der eigenen Stufe, Dauer wie der Generator sie rechnet */
export function planPreviewWeek(ix: Index, user: UserState, plan: Plan, skills: Skill[]): PlanDayView[] {
  const pix = indexCatalog(effectiveCatalog(ix.catalog, plan))
  const goals = profileOf(ix, user).goals
  return WEEK_ORDER.flatMap((day): PlanDayView[] => {
    const w = pix.workouts.get(plan.weekplan[day] ?? '')
    if (!w) return []
    const slots = w.slots.filter(sl => pix.progressions.has(sl.progression) && !user.paused.includes(sl.progression))
    const skillPids = new Set(slots.filter(sl => sl.block === 'skill').map(sl => sl.progression))
    const trained = skills.filter(s => s.targets.some(pid => skillPids.has(pid)))
    const named = (trained.some(s => goals.includes(s.id)) ? trained.filter(s => goals.includes(s.id)) : trained).slice(0, 2).map(s => s.name)
    let min = WARMUP_MIN
    const exercises = slots.map(sl => {
      const step = currentStep(pix, user, sl.progression)
      const ex = (sl.exercise ? pix.exercises.get(sl.exercise) : undefined) ?? step.exercise
      min += slotMinutes(ex, step.target, sl.sets ?? step.target.sets)
      return ex.name
    })
    const focus = [...named, ...(slots.length ? [focusOf(pix, slots)] : [])].join(' · ')
    return [{ day, workout: w.id, name: w.name, focus, exercises, minutes: Math.round(min / 5) * 5 }]
  })
}
