/* KI-Coach, der feste Teil: Was das Sprachmodell darf (Schema), wie sein Vorschlag geprüft und
   repariert wird. Rein und deterministisch – ohne Netz, Datenbank oder Oberfläche.

   Das Modell schlägt vor, diese Datei entscheidet, was davon gilt:
   - nur Leitern aus `options` (Geräte, Pausen und Verletzungen sind dort schon herausgefiltert)
   - keine hohe Last auf derselben Sehne an zwei Kalender-Folgetagen
   - Zug und Druck höchstens 1,5 : 1, Zeitbudget je Einheit
   - nächste Stufe nur, wenn sie durch Trainingsdaten verdient ist
   - Vorgaben (Wdh., Gewicht) nur in Reichweite dessen, was zuletzt geschafft wurde */
import { COACH_OBSERVATIONS } from './model.ts'
import type { Block, CoachObservation, CoachReport, Exercise, ExerciseId, Pattern, ProgressionId, Region, SkillId, Target, Tendon, Weekday } from './model.ts'
import { adjacent, BASE_PATTERNS, HIGH, PUSH_PULL_RATIO, slotMinutes, WARMUP_MIN, WEEK } from './generator.ts'

export type Variant = 'easier' | 'current' | 'next'
/** Eine Stufe, die der Coach einplanen kann, mit dem, was dafür zuletzt geschafft wurde */
export interface CoachStep {
  exercise: ExerciseId; name: string
  unit: Exercise['unit']; perSide: boolean; weighted: boolean
  target: Target
  pattern: Pattern; difficulty: number; stress: Partial<Record<Tendon, number>>
  /** nicht die eigene Stufe (Gerät fehlt): im Workout als feste Übung eintragen */
  fixed?: boolean
  /** bester Satz der letzten Einheiten als Gegenwert ohne Zusatzgewicht; fehlt = nie trainiert */
  best?: number
  /** höchstes Zusatzgewicht der letzten Einheiten */
  bestKg?: number
  /** Grundlast in kg (Anteil Körpergewicht) – rechnet Gewicht in Wiederholungen um */
  base: number
}
export interface CoachOption {
  id: ProgressionId; name: string; region: Region
  step: number; total: number
  current: CoachStep
  easier?: CoachStep
  /** nur gesetzt, wenn die Stufe verdient ist (readyToProgress) */
  next?: CoachStep
}
export interface CoachRules {
  /** Tage, die der Coach plant */
  days: Weekday[]
  /** Tage mit eigenem Workout: bleiben, zählen aber bei Sehnen und Ausgleich mit */
  fixed: { day: Weekday; name: string; slots: { progression: ProgressionId; name: string; region: Region; pattern: Pattern; stress: Partial<Record<Tendon, number>>; sets: number }[] }[]
  minutes: number
  options: CoachOption[]
  goals: { id: SkillId; name: string; targets: ProgressionId[] }[]
  skills: { id: SkillId; name: string }[]
}

export interface ProposalSlot { progression: ProgressionId; variant: Variant; sets: number; goal: number; weightKg: number; reason: string }
export interface ProposalDay {
  day: Weekday; name: string; focus: string
  warmup: { name: string; detail: string }[]; cooldown: { name: string; detail: string; cardio?: boolean }[]
  slots: ProposalSlot[]
}
export interface CoachProposal extends Pick<CoachReport, 'summary' | 'observations' | 'tips' | 'skills'> { days: ProposalDay[] }

const LIMITS = { slots: 12, setsMax: 6, routine: 8, observations: 6, tips: 4, skills: 3 }
const MIN_SLOTS = 2
const TOLERANCE_MIN = 5

/* ── Schema: das Modell kann nur bekannte IDs nennen ─────────────────────── */

const obj = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const arr = (items: unknown) => ({ type: 'array', items })
const oneOf = (values: readonly string[]) => ({ type: 'string', enum: [...values] })
const text = { type: 'string' }

export function proposalSchema(r: CoachRules) {
  const routine = arr(obj({ name: text, detail: text }))
  return obj({
    summary: text,
    observations: arr(obj({ kind: oneOf(COACH_OBSERVATIONS), text })),
    tips: arr(obj({ title: text, text })),
    skills: r.skills.length ? arr(obj({ skill: oneOf(r.skills.map(s => s.id)), when: oneOf(['now', 'soon', 'later']), reason: text })) : arr(text),
    days: arr(obj({
      day: oneOf(r.days), name: text, focus: text, warmup: routine,
      slots: arr(obj({
        progression: oneOf(r.options.map(o => o.id)), variant: oneOf(['easier', 'current', 'next']),
        sets: { type: 'integer' }, goal: { type: 'integer' }, weightKg: { type: 'number' }, reason: text,
      })),
      cooldown: arr(obj({ name: text, detail: text, cardio: { type: 'boolean' } })),
    })),
  })
}
export const reviewSchema = obj({ issues: arr(obj({ where: text, problem: text, fix: text })) })

/* ── Antwort einlesen: nichts ungeprüft übernehmen ───────────────────────── */

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const list = (v: unknown): any[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [])
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function parseProposal(raw: unknown, r: CoachRules): CoachProposal {
  const d = (raw ?? {}) as Record<string, unknown>
  const known = new Set(r.skills.map(s => s.id))
  const routine = (v: unknown) => list(v).map(x => ({ name: str(x.name, 80), detail: str(x.detail, 160) })).filter(x => x.name).slice(0, LIMITS.routine)
  return {
    summary: str(d.summary, 900),
    observations: list(d.observations).map(o => ({ kind: (COACH_OBSERVATIONS as readonly string[]).includes(o.kind) ? o.kind as CoachObservation : 'note' as const, text: str(o.text, 400) }))
      .filter(o => o.text).slice(0, LIMITS.observations),
    tips: list(d.tips).map(x => ({ title: str(x.title, 80), text: str(x.text, 400) })).filter(x => x.title && x.text).slice(0, LIMITS.tips),
    skills: list(d.skills).filter((x, i, all) => known.has(x.skill) && all.findIndex(y => y.skill === x.skill) === i)
      .map(x => ({ skill: x.skill as string, when: (['now', 'soon', 'later'].includes(x.when) ? x.when : 'later') as 'now' | 'soon' | 'later', reason: str(x.reason, 400) })).slice(0, LIMITS.skills),
    days: list(d.days).map((x): ProposalDay => ({
      day: x.day, name: str(x.name, 40), focus: str(x.focus, 80), warmup: routine(x.warmup),
      cooldown: list(x.cooldown).map(c => ({ name: str(c.name, 80), detail: str(c.detail, 160), ...(c.cardio === true ? { cardio: true } : {}) })).filter(c => c.name).slice(0, LIMITS.routine),
      slots: list(x.slots).map((s): ProposalSlot => ({
        progression: str(s.progression, 80), variant: s.variant === 'easier' || s.variant === 'next' ? s.variant : 'current',
        sets: Math.round(num(s.sets)), goal: Math.round(num(s.goal)), weightKg: num(s.weightKg), reason: str(s.reason, 120),
      })),
    })),
  }
}

/* ── Prüfen ──────────────────────────────────────────────────────────────── */

export interface CoachIssue { code: 'day' | 'unknown' | 'duplicate' | 'variant' | 'sets' | 'goal' | 'few' | 'time' | 'tendon' | 'balance' | 'pattern' | 'target' | 'empty'
  hard: boolean; day?: Weekday; text: string }

export const DAY_DE: Record<Weekday, string> = { mon: 'Montag', tue: 'Dienstag', wed: 'Mittwoch', thu: 'Donnerstag', fri: 'Freitag', sat: 'Samstag', sun: 'Sonntag' }
const TENDON_DE: Record<Tendon, string> = { wrist: 'Handgelenk', elbow: 'Ellbogen', shoulder: 'Schulter', knee: 'Knie', hip: 'Hüfte', back: 'Rücken', ankle: 'Sprunggelenk' }

const optionsOf = (r: CoachRules) => new Map(r.options.map(o => [o.id, o]))
/** Stufe, die ein Slot wirklich trainiert (nicht erlaubte Variante → eigene Stufe) */
export const stepFor = (o: CoachOption, v: Variant): CoachStep => o[v] ?? o.current
const minutesFor = (o: CoachOption, s: ProposalSlot) => { const st = stepFor(o, s.variant); return slotMinutes({ unit: st.unit, perSide: st.perSide } as Exercise, st.target, s.sets) }
export const dayMinutes = (r: CoachRules, d: ProposalDay): number => {
  const m = optionsOf(r)
  return WARMUP_MIN + d.slots.reduce((n, s) => n + (m.has(s.progression) ? minutesFor(m.get(s.progression)!, s) : 0), 0)
}
const highTendons = (stress: Partial<Record<Tendon, number>>) => (Object.entries(stress) as [Tendon, number][]).filter(([, v]) => v >= HIGH).map(([t]) => t)

interface Load { day: Weekday; slot?: ProposalSlot; progression: ProgressionId; name: string; tendons: Tendon[]; region: Region; pattern: Pattern; sets: number; difficulty: number }
/** alle Übungen der Woche mit Belastung – geplante und die der festen Tage */
function weekLoad(r: CoachRules, days: ProposalDay[]): Load[] {
  const m = optionsOf(r)
  return [
    ...days.flatMap(d => d.slots.flatMap((slot): Load[] => {
      const o = m.get(slot.progression)
      if (!o) return []
      const st = stepFor(o, slot.variant)
      return [{ day: d.day, slot, progression: o.id, name: st.name, tendons: highTendons(st.stress), region: o.region, pattern: st.pattern, sets: slot.sets, difficulty: st.difficulty }]
    })),
    ...r.fixed.flatMap(f => f.slots.map((s): Load => ({ day: f.day, progression: s.progression, name: s.name, tendons: highTendons(s.stress), region: s.region, pattern: s.pattern, sets: s.sets, difficulty: 3 }))),
  ]
}
function tendonConflicts(load: Load[]): { a: Load; b: Load; tendon: Tendon }[] {
  const out: { a: Load; b: Load; tendon: Tendon }[] = []
  load.forEach((a, i) => load.slice(i + 1).forEach(b => {
    // zwei feste Tage kann der Coach nicht ändern
    if (a.day === b.day || !adjacent(a.day, b.day) || (!a.slot && !b.slot)) return
    const tendon = a.tendons.find(t => b.tendons.includes(t))
    if (tendon) out.push({ a, b, tendon })
  }))
  return out
}
const setsIn = (load: Load[], region: Region) => load.filter(x => x.region === region).reduce((n, x) => n + x.sets, 0)
function imbalance(load: Load[]): { strong: Region; pull: number; push: number } | null {
  const pull = setsIn(load, 'pull'), push = setsIn(load, 'push')
  if (Math.max(pull, push) <= PUSH_PULL_RATIO * Math.min(pull, push)) return null
  return { strong: pull > push ? 'pull' : 'push', pull, push }
}

/** realistische Vorgabe: Gewicht höchstens 5 kg über dem zuletzt bewegten, Wiederholungen höchstens
    gut 10 % über dem, was die letzten Einheiten bei diesem Gewicht hergeben */
export function clampGoal(st: CoachStep, goal: number, weightKg: number): { goal: number; weightKg: number } {
  const kg = st.weighted ? Math.min(Math.max(0, Math.round(weightKg / 1.25) * 1.25), (st.bestKg ?? 0) + 5) : 0
  const { min, max, unlockAt } = st.target
  const usual = max ?? unlockAt ?? min ?? (st.unit === 'seconds' ? 30 : 10)
  if (goal < 1) return { goal: 0, weightKg: 0 }
  let cap = Math.max(usual, unlockAt ?? 0)
  if (st.best) {
    const ratio = st.base > 0 ? (st.base + kg) / st.base : 1
    const able = st.unit === 'seconds' ? st.best / ratio : 30 * ((1 + st.best / 30) / ratio - 1)
    cap = Math.max(1, Math.ceil(Math.max(able, 1) * 1.1))
  }
  return { goal: Math.min(goal, Math.max(1, Math.round(cap))), weightKg: kg }
}

/** Verstöße gegen die Trainingsregeln, als Text für die Überarbeitung. hard = so darf der Plan nicht gelten */
export function checkProposal(p: CoachProposal, r: CoachRules): CoachIssue[] {
  const out: CoachIssue[] = []
  const m = optionsOf(r)
  const add = (code: CoachIssue['code'], hard: boolean, txt: string, day?: Weekday) => out.push({ code, hard, text: txt, ...(day ? { day } : {}) })
  for (const d of r.days) if (!p.days.some(x => x.day === d)) add('day', true, `${DAY_DE[d]} fehlt im Plan.`, d)
  const seenDays = new Set<string>()
  for (const d of p.days) {
    const at = DAY_DE[d.day] ?? String(d.day)
    if (!r.days.includes(d.day) || seenDays.has(d.day)) { add('day', true, `${at} ist kein freier Trainingstag oder doppelt.`); continue }
    seenDays.add(d.day)
    const seen = new Set<string>()
    for (const s of d.slots) {
      const o = m.get(s.progression)
      if (!o) { add('unknown', true, `${at}: Leiter „${s.progression}“ steht nicht zur Verfügung.`, d.day); continue }
      if (seen.has(s.progression)) add('duplicate', true, `${at}: ${o.name} steht doppelt.`, d.day)
      seen.add(s.progression)
      const st = stepFor(o, s.variant)
      if (s.variant === 'next' && !o.next) add('variant', true, `${at}: ${o.name}: Die nächste Stufe ist noch nicht verdient – „current“ nehmen.`, d.day)
      if (s.sets < 1 || s.sets > LIMITS.setsMax) add('sets', true, `${at}: ${st.name}: ${s.sets} Sätze sind nicht sinnvoll (1–${LIMITS.setsMax}).`, d.day)
      const c = clampGoal(st, s.goal, s.weightKg)
      if (c.goal !== s.goal || Math.abs(c.weightKg - s.weightKg) > 1.25) add('goal', false, `${at}: ${st.name}: Vorgabe ${s.goal}${s.weightKg ? ` mit +${s.weightKg} kg` : ''} passt nicht zu den letzten Einheiten, realistisch sind höchstens ${c.goal}${c.weightKg ? ` mit +${c.weightKg} kg` : ''}.`, d.day)
    }
    if (d.slots.length < MIN_SLOTS) add('few', true, `${at}: zu wenige Übungen.`, d.day)
    const min = dayMinutes(r, d)
    if (min > r.minutes + TOLERANCE_MIN) add('time', true, `${at}: rechnerisch ${Math.round(min)} min, Budget sind ${r.minutes} min – Sätze kürzen oder Übungen streichen.`, d.day)
    else if (min < r.minutes * 0.6) add('time', false, `${at}: nur ${Math.round(min)} von ${r.minutes} min genutzt.`, d.day)
    if (!d.warmup.length) add('empty', false, `${at}: Warm-up fehlt.`, d.day)
  }
  const load = weekLoad(r, p.days)
  for (const { a, b, tendon } of tendonConflicts(load)) add('tendon', true, `${a.name} (${DAY_DE[a.day]}) und ${b.name} (${DAY_DE[b.day]}) belasten an zwei Folgetagen stark dieselbe Sehne: ${TENDON_DE[tendon]}.`)
  const im = imbalance(load)
  if (im && r.options.some(o => o.region === (im.strong === 'pull' ? 'push' : 'pull'))) add('balance', false, `Zug und Druck sind unausgeglichen: ${im.pull} zu ${im.push} Sätze pro Woche, höchstens 1,5 : 1.`)
  for (const g of r.goals) {
    const can = g.targets.filter(t => m.has(t))
    if (can.length && !load.some(x => can.includes(x.progression))) add('target', false, `Das Ziel ${g.name} wird in dieser Woche nicht trainiert.`)
  }
  for (const pat of BASE_PATTERNS) {
    if (!load.some(x => x.pattern === pat) && r.options.some(o => o.current.pattern === pat)) add('pattern', false, `Das Bewegungsmuster ${pat} fehlt in der ganzen Woche.`)
  }
  return out
}

/* ── Reparieren ──────────────────────────────────────────────────────────── */

const isGoal = (r: CoachRules, pid: ProgressionId) => r.goals.some(g => g.targets.includes(pid))
const BLOCKS: Block[] = ['skill', 'strength', 'core', 'accessory', 'extra']
export const blockFor = (r: CoachRules, s: ProposalSlot): Block => {
  const o = r.options.find(x => x.id === s.progression)
  const pattern = o && stepFor(o, s.variant).pattern
  return isGoal(r, s.progression) ? 'skill' : pattern === 'core' ? 'core' : pattern === 'isolation' ? 'accessory' : 'strength'
}

/** Bringt den Vorschlag in einen erlaubten Zustand. `ok` = false: ein Tag fehlt oder ist zu dünn –
    dafür muss ein anderer Plan her. `fixed` zählt die Eingriffe, die noch nötig waren. */
export function repairProposal(p: CoachProposal, r: CoachRules): { proposal: CoachProposal; fixed: number; ok: boolean } {
  const m = optionsOf(r)
  let fixed = 0
  const seenDays = new Set<string>()
  const days = p.days.filter(d => { const ok = r.days.includes(d.day) && !seenDays.has(d.day); seenDays.add(d.day); if (!ok) fixed++; return ok }).map(d => {
    const seen = new Set<string>()
    const slots = d.slots.filter(s => { const ok = m.has(s.progression) && !seen.has(s.progression); seen.add(s.progression); if (!ok) fixed++; return ok })
      .slice(0, LIMITS.slots).map(s => ({ ...s }))
    return { ...d, slots }
  })
  const all = () => days.flatMap(d => d.slots)
  // Eine Stufe steigt für die ganze Leiter: einmal „next“ gilt an jedem Tag; unverdient → eigene Stufe
  for (const s of all()) if (s.variant !== 'current' && !m.get(s.progression)![s.variant]) { s.variant = 'current'; fixed++ }
  const up = new Set(all().filter(s => s.variant === 'next').map(s => s.progression))
  for (const s of all()) {
    if (up.has(s.progression) && s.variant === 'current') s.variant = 'next'
    const sets = Math.min(LIMITS.setsMax, Math.max(1, s.sets))
    if (sets !== s.sets) { s.sets = sets; fixed++ }
    const c = clampGoal(stepFor(m.get(s.progression)!, s.variant), s.goal, s.weightKg)
    if (c.goal !== s.goal) fixed++
    s.goal = c.goal; s.weightKg = c.weightKg
  }
  const drop = (slot: ProposalSlot) => { for (const d of days) d.slots = d.slots.filter(s => s !== slot); fixed++ }

  // Sehnen: von zwei Übungen weicht die, die kein Ziel ist, noch an einem anderen Tag steht oder leichter ist
  for (let guard = 0; guard < 60; guard++) {
    const load = weekLoad(r, days)
    const c = tendonConflicts(load)[0]
    if (!c) break
    const keep = (x: Load) => (!x.slot ? 1000 : 0) + (isGoal(r, x.progression) ? 10 : 0)
      + (load.filter(y => y.progression === x.progression).length > 1 ? -5 : 0) + x.difficulty
    drop((keep(c.a) >= keep(c.b) && c.b.slot ? c.b : c.a.slot ? c.a : c.b).slot!)
  }
  const floor = (s: ProposalSlot) => (isGoal(r, s.progression) ? 3 : 2)
  // Zeit: erst Sätze der Nebenübungen kürzen, dann der Ziele, dann Nebenübungen von hinten streichen
  for (const d of days) {
    for (let guard = 0; guard < 200 && dayMinutes(r, d) > r.minutes + TOLERANCE_MIN; guard++) {
      const cut = [...d.slots].reverse().filter(s => s.sets > floor(s)).sort((a, b) => Number(isGoal(r, a.progression)) - Number(isGoal(r, b.progression)) || b.sets - a.sets)[0]
      if (cut) { cut.sets--; fixed++; continue }
      const out = [...d.slots].reverse().find(s => !isGoal(r, s.progression)) ?? d.slots.at(-1)
      if (!out || d.slots.length <= MIN_SLOTS) break
      drop(out)
    }
  }
  // Zug/Druck: Sätze der stärkeren Seite kürzen
  for (let guard = 0; guard < 60; guard++) {
    const im = imbalance(weekLoad(r, days))
    if (!im) break
    const cut = all().filter(s => m.get(s.progression)!.region === im.strong && s.sets > floor(s))
      .sort((a, b) => Number(isGoal(r, a.progression)) - Number(isGoal(r, b.progression)) || b.sets - a.sets)[0]
    if (!cut) break
    cut.sets--; fixed++
  }
  // Skill zuerst, solange man frisch ist; innerhalb eines Blocks bleibt die Reihenfolge des Coachs
  for (const d of days) d.slots = d.slots.map((s, i) => ({ s, i, b: BLOCKS.indexOf(blockFor(r, s)) })).sort((a, b) => a.b - b.b || a.i - b.i).map(x => x.s)
  days.sort((a, b) => WEEK.indexOf(a.day) - WEEK.indexOf(b.day))
  return { proposal: { ...p, days }, fixed, ok: r.days.every(d => days.some(x => x.day === d && x.slots.length >= MIN_SLOTS)) }
}
