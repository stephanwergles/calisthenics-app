/* Übersetzung zwischen Payload-Dokumenten und dem App-Modell – rein, ohne
   Payload-Import. Genutzt vom Sync-Endpunkt, vom Seed-Skript und von den Tests.

   Payload liefert leere Felder als null, Relationen je nach depth als ID oder
   Objekt und Array-Zeilen mit eigener `id`. Das App-Modell kennt nichts davon. */
import { ACTIVITY_KINDS, BODYWEIGHT, COACH_OBSERVATIONS, MAX_GOALS, MUSCLE_AREAS, NOTE_MAX, TENDONS } from '../domain/model.ts'
import type { Activity, AssessmentData, Catalog, Challenge, CoachReport, Equipment, Exercise, ExerciseMeta, Phase, Plan, Profile, Skill, SplitTemplate, Template, Progression, Session, SetLog, Target, UserState, Workout, Weekday } from '../domain/model.ts'

type Doc = Record<string, any>
const idOf = (v: any): string => (v && typeof v === 'object' ? v.id : v)
const opt = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined || (v as unknown) === '' ? undefined : v)
/** entfernt undefined-Felder, damit Vergleiche und JSON sauber bleiben */
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

/* ── Nutzerdaten ─────────────────────────────────────────────────────────── */

export function docToSession(d: Doc): Session {
  return tidy({
    id: d.key as string,
    date: d.date as string,
    // Plan-Schlüssel; ältere Einheiten kennen nur die Katalog-Verknüpfung
    workout: (d.workoutKey as string) || idOf(d.workout),
    durationSec: opt<number>(d.durationSec),
    sets: (d.sets ?? []).map((s: Doc): SetLog => tidy({
      exercise: idOf(s.exercise), progression: idOf(s.progression), set: s.set, value: s.value,
      weightKg: opt<number>(s.weightKg), attempts: opt<number>(s.attempts), note: opt<string>(s.note),
    })),
    skipped: (d.skipped ?? []).map(idOf),
    routineDone: d.routineDone ?? [],
    setPlan: opt(d.setPlan),
    added: d.adjust?.added?.length ? d.adjust.added as string[] : undefined,
    removed: d.adjust?.removed?.length ? d.adjust.removed as string[] : undefined,
    note: opt<string>(d.note),
    circuits: Array.isArray(d.circuits) && d.circuits.length ? (d.circuits as Session['circuits']) : undefined,
    updatedAt: opt<number>(d.clientUpdatedAt),
    deleted: d.deleted === true ? true : undefined,
  })
}

export const sessionToDoc = (s: Session) => ({
  key: s.id, date: s.date, workoutKey: s.workout, workout: s.workout, durationSec: s.durationSec ?? null,
  sets: s.sets.map(x => ({
    exercise: x.exercise, progression: x.progression, set: x.set, value: x.value,
    weightKg: x.weightKg ?? null, attempts: x.attempts ?? null, note: x.note ?? null,
  })),
  skipped: s.skipped, routineDone: s.routineDone, setPlan: s.setPlan ?? null, note: s.note ?? null,
  circuits: s.circuits?.length ? s.circuits : null,
  adjust: s.added?.length || s.removed?.length ? tidy({ added: s.added?.length ? s.added : undefined, removed: s.removed?.length ? s.removed : undefined }) : null,
  clientUpdatedAt: s.updatedAt ?? 0, deleted: s.deleted === true,
})

export function docToActivity(d: Doc): Activity {
  return tidy({
    id: d.key as string, date: d.date as string, kind: d.kind,
    name: opt<string>(d.name), durationMin: opt<number>(d.durationMin), distanceKm: opt<number>(d.distanceKm),
    elevationM: opt<number>(d.elevationM), rounds: opt<number>(d.rounds), note: opt<string>(d.note),
    challenge: opt<string>(d.challenge), value: opt<number>(d.value), durationSec: opt<number>(d.durationSec),
    parts: Array.isArray(d.parts) && d.parts.length ? (d.parts as number[]) : undefined,
    updatedAt: opt<number>(d.clientUpdatedAt),
  })
}

export const activityToDoc = (a: Activity) => ({
  key: a.id, date: a.date, kind: a.kind, name: a.name ?? null, durationMin: a.durationMin ?? null,
  distanceKm: a.distanceKm ?? null, elevationM: a.elevationM ?? null, rounds: a.rounds ?? null,
  challenge: a.challenge ?? null, value: a.value ?? null, durationSec: a.durationSec ?? null, parts: a.parts ?? null,
  note: a.note ?? null, clientUpdatedAt: a.updatedAt ?? 0,
})

export function docToPlan(d: Doc): Plan {
  return tidy({
    id: d.key as string, version: d.version ?? 1, name: d.name ?? 'Mein Plan', source: d.source ?? 'custom',
    workouts: (d.workouts ?? []) as Workout[], weekplan: (d.weekplan ?? {}) as Plan['weekplan'],
    inputs: opt(d.inputs) as Plan['inputs'], coach: opt(d.coach) as Plan['coach'], updatedAt: opt<number>(d.clientUpdatedAt),
  })
}

export const planToDoc = (p: Plan) => ({
  key: p.id, version: p.version, name: p.name, source: p.source, workouts: p.workouts, weekplan: p.weekplan,
  inputs: p.inputs ?? null, coach: p.coach ?? null, clientUpdatedAt: p.updatedAt ?? 0,
})

export function docToState(state: Doc | null | undefined): UserState {
  return tidy({
    current: (state?.current ?? {}) as Record<string, string>,
    paused: (state?.paused ?? []).map(idOf),
    profile: opt(state?.profile) as UserState['profile'],
    phases: (state?.phases as UserState['phases'])?.length ? state!.phases : undefined,
    challenges: (state?.challenges as UserState['challenges'])?.length ? state!.challenges : undefined,
    updatedAt: opt<number>(state?.clientUpdatedAt),
  })
}

/* ── Eingaben prüfen (kommen vom Gerät, also nicht vertrauen) ─────────────── */

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isId = (v: unknown) => typeof v === 'string' && /^[a-z0-9-]{1,80}$/.test(v)
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** Notizen: optional, Text, höchstens NOTE_MAX Zeichen */
export { NOTE_MAX }
const isNote = (v: any) => v === undefined || (typeof v === 'string' && v.length <= NOTE_MAX)
export function isSession(s: any): s is Session {
  if (!s || !isId(s.id) || !isDate(s.date) || !isId(s.workout)) return false
  // Datum + Workout, ein weiteres Mal am selben Tag mit „-2“ … „-49“
  const base = `${s.date}-${s.workout}`
  return (s.id === base || (s.id.startsWith(`${base}-`) && /^([2-9]|[1-4]\d)$/.test(s.id.slice(base.length + 1))))
    && Array.isArray(s.sets) && s.sets.length <= 300
    && s.sets.every((x: any) => x && isId(x.exercise) && isId(x.progression) && isNum(x.set) && isNum(x.value) && isNote(x.note))
    && isNote(s.note) && (s.deleted === undefined || typeof s.deleted === 'boolean')
    && Array.isArray(s.skipped) && s.skipped.every(isId)
    && Array.isArray(s.routineDone) && s.routineDone.every(isId)
    && isIds(s.added) && isIds(s.removed)
    && (s.circuits === undefined || (Array.isArray(s.circuits) && s.circuits.length <= 10 && s.circuits.every(isCircuitResult)))
}
const isCircuitResult = (r: any) => !!r && isId(r.id) && Number.isInteger(r.rounds) && r.rounds >= 0 && r.rounds <= 1000
  && (r.reps === undefined || (Number.isInteger(r.reps) && r.reps >= 0 && r.reps <= 10000))
  && (r.durationSec === undefined || (isNum(r.durationSec) && r.durationSec >= 0 && r.durationSec <= 86400))
const isCircuit = (c: any) => !!c && isId(c.id) && typeof c.name === 'string' && c.name.length <= 80
  && (c.mode === 'amrap' ? Number.isInteger(c.minutes) && c.minutes >= 1 && c.minutes <= 120
    : c.mode === 'rounds' && Number.isInteger(c.rounds) && c.rounds >= 1 && c.rounds <= 100)
  && Array.isArray(c.items) && c.items.length >= 1 && c.items.length <= 12
  && c.items.every((x: any) => x && isId(x.exercise) && Number.isInteger(x.reps) && x.reps >= 1 && x.reps <= 1000)
/** optionale Liste von IDs (Tagesanpassung) */
const isIds = (v: any) => v === undefined || (Array.isArray(v) && v.length <= 30 && v.every(isId))
const isFlag = (v: any) => v === undefined || typeof v === 'boolean'
const isSlot = (s: any) => !!s && isId(s.progression) && typeof s.block === 'string'
  && (s.sets === undefined || (Number.isInteger(s.sets) && s.sets >= 1 && s.sets <= 10))
  && (s.reason === undefined || (typeof s.reason === 'string' && s.reason.length <= 120))
  && (s.exercise === undefined || isId(s.exercise))
  && (s.goal === undefined || (!!s.goal && isId(s.goal.exercise) && isNum(s.goal.value) && s.goal.value >= 1 && s.goal.value <= 1000
    && (s.goal.weightKg === undefined || (isNum(s.goal.weightKg) && s.goal.weightKg > 0 && s.goal.weightKg <= 200))))
const isText = (v: any, max: number) => typeof v === 'string' && v.length <= max
export function isCoachReport(r: any): r is CoachReport {
  return !!r && isNum(r.at) && isText(r.basis, 2000) && isText(r.summary, 1200) && ['ai', 'rules'].includes(r.source) && isNum(r.fixed)
    && Array.isArray(r.observations) && r.observations.length <= 12
    && r.observations.every((o: any) => o && (COACH_OBSERVATIONS as readonly string[]).includes(o.kind) && isText(o.text, 600))
    && Array.isArray(r.tips) && r.tips.length <= 8 && r.tips.every((x: any) => x && isText(x.title, 120) && isText(x.text, 600))
    && Array.isArray(r.skills) && r.skills.length <= 6 && r.skills.every((x: any) => x && isId(x.skill) && ['now', 'soon', 'later'].includes(x.when) && isText(x.reason, 600))
    && Array.isArray(r.warnings) && r.warnings.length <= 20 && r.warnings.every((w: any) => isText(w, 300))
}
const isRoutine = (r: any) => !!r && isId(r.id) && typeof r.name === 'string' && r.name.length <= 200
export function isPlan(p: any): p is Plan {
  return !!p && isId(p.id) && Number.isInteger(p.version) && typeof p.name === 'string' && p.name.length <= 80
    && ['catalog', 'generated', 'custom'].includes(p.source)
    && Array.isArray(p.workouts) && p.workouts.length <= 14
    && p.workouts.every((w: any) => w && isId(w.id) && typeof w.name === 'string' && w.name.length <= 80 && typeof w.focus === 'string'
      && Array.isArray(w.slots) && w.slots.length <= 30 && w.slots.every(isSlot) && isFlag(w.custom) && isFlag(w.archived)
      && (w.circuits === undefined || (Array.isArray(w.circuits) && w.circuits.length <= 5 && w.circuits.every(isCircuit)))
      && Array.isArray(w.warmup) && w.warmup.every(isRoutine) && Array.isArray(w.cooldown) && w.cooldown.every(isRoutine))
    && (p.coach === undefined || isCoachReport(p.coach))
    && !!p.weekplan && typeof p.weekplan === 'object'
    && Object.entries(p.weekplan).every(([d, w]) => WEEKDAYS.includes(d as Weekday) && p.workouts.some((x: any) => x.id === w && !x.archived))
}
export function isActivity(a: any): a is Activity {
  return !!a && isId(a.id) && isDate(a.date) && (ACTIVITY_KINDS as readonly string[]).includes(a.kind)
    && (a.kind !== 'challenge' || (isId(a.challenge) && isNum(a.value) && a.value >= 0 && a.value <= 100000))
    && (a.parts === undefined || (Array.isArray(a.parts) && a.parts.length <= 500 && a.parts.every(isNum)))
    && (a.durationSec === undefined || (isNum(a.durationSec) && a.durationSec >= 0 && a.durationSec <= 86400))
}
export function isState(s: any): s is UserState {
  return !!s && typeof s.current === 'object' && Object.entries(s.current).every(([k, v]) => isId(k) && isId(v))
    && Array.isArray(s.paused) && s.paused.every(isId)
    && (s.profile === undefined || isProfile(s.profile))
    && (s.phases === undefined || (Array.isArray(s.phases) && s.phases.length <= 50 && s.phases.every(isPhase)))
    && (s.challenges === undefined || (Array.isArray(s.challenges) && s.challenges.length <= 50 && s.challenges.every(isChallenge)))
}
/** eigene Challenge: Name, Art, Einheit, je nach Art Zeit oder Zielzahl, optional Übung */
export function isChallenge(c: any): c is Challenge {
  return !!c && isId(c.id) && typeof c.name === 'string' && c.name.trim().length > 0 && c.name.length <= 80
    && ['amrap', 'fortime', 'max'].includes(c.kind) && ['reps', 'seconds'].includes(c.unit)
    && (c.exercise === undefined || isId(c.exercise))
    && (c.kind !== 'amrap' || (Number.isInteger(c.seconds) && c.seconds >= 10 && c.seconds <= 3600))
    && (c.kind !== 'fortime' || (Number.isInteger(c.target) && c.target >= 1 && c.target <= 10000))
}
export function isPhase(p: any): p is Phase {
  return !!p && isId(p.id) && ['pause', 'vacation', 'injury', 'equipment'].includes(p.kind) && isDate(p.from)
    && (p.to === undefined || (isDate(p.to) && p.to >= p.from))
    && (p.tendons === undefined || (Array.isArray(p.tendons) && p.tendons.every((t: any) => ([...TENDONS, ...MUSCLE_AREAS] as string[]).includes(t))))
    && (p.equipment === undefined || (Array.isArray(p.equipment) && p.equipment.every((e: any) => EQUIPMENT.includes(e))))
    && isNote(p.note)
}
const EQUIPMENT = ['bar', 'rings', 'parallettes', 'dip-bars', 'band', 'box', 'weight', 'pole', 'ab-wheel', 'floor', 'wall']
export function isProfile(p: any): p is Profile {
  return !!p && Array.isArray(p.goals) && p.goals.length <= MAX_GOALS && p.goals.every(isId)
    && Array.isArray(p.equipment) && p.equipment.every((e: any) => EQUIPMENT.includes(e))
    && Array.isArray(p.days) && p.days.length <= 7 && p.days.every((d: any) => WEEKDAYS.includes(d))
    && Number.isInteger(p.minutes) && p.minutes >= 15 && p.minutes <= 180
    && (p.split === undefined || isId(p.split))
    && (p.bodyweightKg === undefined || (isNum(p.bodyweightKg) && p.bodyweightKg >= BODYWEIGHT.min && p.bodyweightKg <= BODYWEIGHT.max))
    && isFlag(p.confirmPlans)
    && (p.assessment === undefined || (!!p.assessment && isDate(p.assessment.date) && typeof p.assessment.results === 'object'
      && Object.entries(p.assessment.results).every(([k, v]) => isId(k) && isNum(v) && (v as number) >= 0 && (v as number) <= 1000)))
}

/* ── Katalog ─────────────────────────────────────────────────────────────── */

/** Katalog → Payload-Daten (für das Seed-Skript) */
export function catalogToDocs(c: Catalog) {
  return {
    exercises: c.exercises.map(({ id, ...rest }) => ({ id, data: rest })),
    progressions: c.progressions.map(p => ({ id: p.id, data: { steps: p.steps, region: p.region ?? null, name: p.name ?? null } })),
    workouts: c.workouts.map(w => ({
      id: w.id,
      data: {
        name: w.name, focus: w.focus, slots: w.slots,
        warmup: w.warmup.map(({ id, name, detail, cardio }) => ({ key: id, name, detail, cardio: !!cardio })),
        cooldown: w.cooldown.map(({ id, name, detail, cardio }) => ({ key: id, name, detail, cardio: !!cardio })),
      },
    })),
    weekplan: c.weekplan,
  }
}

/** Payload-Dokumente → Katalog im App-Format */
export function buildCatalog(exs: Doc[], progs: Doc[], works: Doc[], week: Doc | null,
  extra: { skills?: Doc[]; splits?: Doc[]; assessment?: Doc | null; templates?: Doc[] } = {}): Catalog {
  const target = (t: Doc): Target => tidy({
    label: t.label, sets: t.sets, min: opt<number>(t.min), max: opt<number>(t.max),
    restSec: t.restSec, unlockAt: t.unlockAt ?? null,
  })
  const routine = (rows: Doc[] | null) => (rows ?? []).map(r => tidy({
    id: r.key as string, name: r.name as string, detail: (r.detail ?? '') as string, cardio: r.cardio ? true : undefined,
  }))
  const weekplan: Catalog['weekplan'] = {}
  for (const d of WEEKDAYS) if (week?.[d]) weekplan[d] = idOf(week[d])
  return {
    schema: 1,
    exercises: exs.map((e): Exercise => ({
      id: e.id, name: e.name, unit: e.unit, weighted: !!e.weighted, perSide: !!e.perSide,
      technique: {
        setup: e.technique?.setup ?? '', execution: e.technique?.execution ?? '',
        faults: e.technique?.faults ?? '', scaling: e.technique?.scaling ?? '',
      },
      media: tidy({ sketch: opt<string>(e.media?.sketch), videoQuery: opt<string>(e.media?.videoQuery) }),
      ...(e.cues?.length ? { cues: e.cues as string[] } : {}),
      ...(e.muscles?.length ? { muscles: e.muscles as string[] } : {}),
    })),
    progressions: progs.map((p): Progression => ({
      id: p.id, ...(p.name ? { name: p.name } : {}), ...(p.region ? { region: p.region } : {}), steps: (p.steps ?? []).map((s: Doc) => ({ exercise: idOf(s.exercise), target: target(s.target ?? {}) })),
    })),
    workouts: works.map((w): Workout => ({
      id: w.id, name: w.name, focus: w.focus ?? '',
      slots: (w.slots ?? []).map((s: Doc) => ({ block: s.block, progression: idOf(s.progression) })),
      warmup: routine(w.warmup), cooldown: routine(w.cooldown),
    })),
    weekplan,
    ...v3Catalog(exs, progs, extra),
  }
}

/** Metadaten, Skills, Split-Vorlagen und Einstufung aus Payload – nur was gepflegt ist */
function v3Catalog(exs: Doc[], progs: Doc[], extra: { skills?: Doc[]; splits?: Doc[]; assessment?: Doc | null; templates?: Doc[] }): Partial<Catalog> {
  const meta: Record<string, ExerciseMeta> = {}
  for (const e of exs) {
    const m = e.meta
    if (!m?.pattern) continue
    const stress = Object.fromEntries(TENDONS.map(t => [t, m.stress?.[t]]).filter(([, v]) => typeof v === 'number' && v > 0))
    meta[e.id] = tidy({
      equipment: (m.alternatives ?? []).map((a: Doc) => (a.items ?? []) as Equipment[]).filter((a: Equipment[]) => a.length),
      pattern: m.pattern, difficulty: m.difficulty ?? 3, stress, unsure: opt<string>(m.unsure),
    })
  }
  const skills = (extra.skills ?? []).map((d): Skill => ({
    id: d.id, name: d.name, targets: (d.targets ?? []).map(idOf), support: (d.support ?? []).map(idOf),
    prerequisites: (d.prerequisites ?? []).map((p: Doc) => ({ progression: idOf(p.progression), minStep: p.minStep ?? 0 })),
  }))
  const splits = (extra.splits ?? []).map((d): SplitTemplate => ({
    id: d.id, name: d.name, themes: (d.themes ?? []).map((t: Doc) => ({ id: t.key, name: t.name, regions: t.regions ?? [] })),
  }))
  const tests = (extra.assessment?.tests ?? []).map((t: Doc) => tidy({ id: t.key, name: t.name, unit: t.unit, levels: t.levels?.length ? t.levels : undefined }))
  const rules = progs.filter(p => p.assessment?.test && p.assessment?.thresholds?.length)
    .map(p => ({ progression: p.id as string, test: p.assessment.test as string, thresholds: p.assessment.thresholds as number[] }))
  const templates = (extra.templates ?? []).map((d): Template => tidy({
    id: d.id, kind: d.kind, name: d.name, description: d.description ?? '', level: d.level ?? 'beginner', minutes: d.minutes ?? 45,
    equipment: (d.equipment ?? []) as Equipment[], days: opt<number>(d.days),
    workouts: (d.workouts ?? []) as Workout[], weekplan: opt(d.weekplan) as Template['weekplan'],
  }))
  return {
    ...(templates.length ? { templates } : {}),
    ...(Object.keys(meta).length ? { meta } : {}),
    ...(skills.length ? { skills } : {}),
    ...(splits.length ? { splits } : {}),
    ...(tests.length ? { assessment: { tests, rules } as AssessmentData } : {}),
  }
}

/** Seed-Daten → Payload-Felder (für das Seed-Skript) */
export const metaToDoc = (m: ExerciseMeta) => ({
  alternatives: m.equipment.map(items => ({ items })), pattern: m.pattern, difficulty: m.difficulty,
  stress: Object.fromEntries(TENDONS.map(t => [t, m.stress[t] ?? 0])),
  unsure: m.unsure ?? null,
})
export const skillToDoc = (s: Skill) => ({ name: s.name, targets: s.targets, support: s.support, prerequisites: s.prerequisites })
export const templateToDoc = (t: Template) => ({ name: t.name, kind: t.kind, level: t.level, days: t.days ?? null, minutes: t.minutes, description: t.description, equipment: t.equipment, workouts: t.workouts, weekplan: t.weekplan ?? null })
export const splitToDoc = (t: SplitTemplate) => ({ name: t.name, themes: t.themes.map(x => ({ key: x.id, name: x.name, regions: x.regions })) })

/** Mindestprüfung, bevor ein Katalog vom Server den eingebauten ersetzt */
export function catalogUsable(c: Catalog | undefined | null): c is Catalog {
  if (!c || !c.workouts?.length || !c.progressions?.length || !c.exercises?.length) return false
  const ex = new Set(c.exercises.map(e => e.id)), pr = new Set(c.progressions.map(p => p.id))
  return c.progressions.every(p => p.steps.length > 0 && p.steps.every(s => ex.has(s.exercise)))
    && c.workouts.every(w => w.slots.every(s => pr.has(s.progression)))
}

/* ── Protokoll ───────────────────────────────────────────────────────────── */

export interface SyncRequest {
  /** Serverzeit der letzten erfolgreichen Synchronisation; null = erster Sync */
  since: string | null
  catalogVersion: string | null
  sessions: Session[]
  activities: Activity[]
  deletedActivities: string[]
  state: UserState | null
  /** eigener Plan, nur wenn lokal geändert (ältere Apps schicken ihn nie) */
  plan?: Plan | null
}
export interface SyncResponse {
  serverTime: string
  sessions: Session[]
  activities: Activity[]
  state: UserState
  catalogVersion: string
  catalog?: Catalog
  rejected: string[]
  /** Trainingsstand abgelehnt (ungültig) – das Gerät behält dann seinen Stand und schickt ihn erneut,
      statt den älteren Server-Stand zu übernehmen (sonst verschwinden z. B. gewählte Ziele still) */
  stateRejected?: boolean
  /** eigener Plan (null = es gilt der Katalog-Plan) */
  plan?: Plan | null
}
