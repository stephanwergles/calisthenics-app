/* KI-Coach, der Teil zwischen Daten und Modell: baut aus Stand, Einheiten und Notizen, was der
   Coach wissen muss (coachInput), und macht aus dem geprüften Vorschlag einen Plan (planFromCoach).
   Rein – läuft auf dem Server (Auswertung) und in der App (Übernehmen). Regeln: domain/coach.ts. */
import type { Activity, CoachReport, Equipment, ExerciseId, ExerciseMeta, GeneratorInput, Plan, ProgressionId, Session, SetLog, Skill, UserState, Workout } from '../domain/model.ts'
import { BODYWEIGHT } from '../domain/model.ts'
import { blockFor, stepFor, type CoachOption, type CoachProposal, type CoachRules, type CoachStep, type ProposalDay } from '../domain/coach.ts'
import { generatePlan, usable } from '../domain/generator.ts'
import * as L from './logic.ts'

/** so weit schaut der Coach zurück */
export const COACH_WEEKS = 8
const MAX_SESSIONS = 32
/** Bestwerte zählen nur aus der jüngsten Zeit – alte Form ist keine Vorgabe */
const BEST_DAYS = 42

export interface CoachUser { ix: L.Index; user: UserState; sessions: Session[]; activities: Activity[]; today: string; meta: Record<ExerciseId, ExerciseMeta>; skills: Skill[] }

const short = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }

/** eigene Workouts, die fest auf einem Wochentag liegen – diese Tage plant der Coach nicht um */
export function fixedDays(ix: L.Index) {
  return L.WEEK_ORDER.flatMap(day => {
    const w = ix.catalog.weekplan[day] ? ix.workouts.get(ix.catalog.weekplan[day]!) : undefined
    return w?.custom && !w.archived ? [{ day, workout: w }] : []
  })
}

/** Fingerabdruck dessen, was die Person einstellt. Ändert er sich, ist der Plan veraltet. */
export function coachBasis(ix: L.Index, user: UserState, today: string): string {
  const p = L.profileOf(ix, user)
  return short(JSON.stringify([
    [...p.goals].sort(), [...p.equipment].sort(), L.WEEK_ORDER.filter(d => p.days.includes(d)), p.minutes, [...user.paused].sort(),
    L.activePhases(user, today).map(x => [x.id, x.tendons ?? [], x.equipment ?? []]),
    fixedDays(ix).map(f => [f.day, f.workout.id, f.workout.slots.map(s => s.progression)]),
  ]))
}

/** Neu auswerten? Noch nie, Einstellungen geändert oder seitdem trainiert bzw. eine Notiz ergänzt */
export function coachStale(report: Pick<CoachReport, 'at' | 'basis'> | null | undefined, basis: string, sessions: Session[]): boolean {
  return !report || report.basis !== basis || sessions.some(s => L.isTrained(s) && (s.updatedAt ?? 0) > report.at)
}

/* ── Eingabe ─────────────────────────────────────────────────────────────── */

export function coachRules(c: CoachUser): CoachRules {
  const { ix, user, sessions, today, meta } = c
  const p = L.profileOf(ix, user)
  const phases = L.activePhases(user, today)
  const gear = [...new Set([...p.equipment, 'floor', 'wall'])] as Equipment[]
  const recent = sessions.filter(s => s.date >= L.addDays(today, -BEST_DAYS))
  const can = (id: ExerciseId) => !!meta[id] && usable(meta[id], gear) && !L.phaseBlock(phases, meta[id], id)
  const step = (pid: ProgressionId, i: number): CoachStep | undefined => {
    const st = ix.progressions.get(pid)!.steps[i], ex = st && ix.exercises.get(st.exercise)
    if (!ex || !can(ex.id)) return undefined
    const m = meta[ex.id], base = L.baseLoad(ix, user, ex.id)
    const sets = recent.flatMap(s => L.setsOf(s, ex.id))
    return {
      exercise: ex.id, name: ex.name, unit: ex.unit, perSide: ex.perSide, weighted: ex.weighted && gear.includes('weight'), target: st.target,
      pattern: m.pattern, difficulty: m.difficulty, stress: m.stress, base,
      ...(sets.length ? { best: Math.round(Math.max(...sets.map(x => L.setScore(x, ex.unit, base))) * 10) / 10, bestKg: Math.max(0, ...sets.map(x => x.weightKg ?? 0)) } : {}),
    }
  }
  // Leitern schwerer Skills, für die Voraussetzungen fehlen (z. B. einarmiger Klimmzug), stehen nicht zur
  // Wahl – außer der Skill ist ein Ziel oder die Leiter wird schon trainiert
  const choices = new Map(L.skillChoices(ix, user, c.skills, meta).map(x => [x.skill, x]))
  const open = new Set(c.skills.filter(s => p.goals.includes(s.id) || !choices.get(s.id)?.missing.length).flatMap(s => [...s.targets, ...s.support]))
  const early = new Set(c.skills.filter(s => choices.get(s.id)?.missing.length).flatMap(s => s.targets).filter(pid => !open.has(pid)))
  const planned = new Set(Object.values(ix.catalog.weekplan).flatMap(id => (id ? ix.workouts.get(id)?.slots.map(s => s.progression) ?? [] : [])))
  const done = new Set(sessions.flatMap(s => s.sets.map(x => x.exercise)))
  const options = [...ix.progressions.values()].flatMap((prog): CoachOption[] => {
    if (user.paused.includes(prog.id)) return []
    if (early.has(prog.id) && !planned.has(prog.id) && !prog.steps.some(st => done.has(st.exercise))) return []
    const cur = L.currentStep(ix, user, prog.id)
    const own = step(prog.id, cur.index)
    // eigene Stufe geht gerade nicht (Gerät, Verletzung) → die nächst-leichtere, die geht
    const easierAt = Array.from({ length: cur.index }, (_, k) => cur.index - 1 - k).map(i => step(prog.id, i)).find(Boolean)
    const current = own ?? (easierAt && { ...easierAt, fixed: true })
    if (!current || current.pattern === 'conditioning') return []
    const ready = L.readyToProgress(sessions, cur.exercise.id, cur.target, cur.nextTarget)
    const next = own && ready ? step(prog.id, cur.index + 1) : undefined
    return [{
      id: prog.id, name: L.progressionName(ix, prog.id), region: prog.region ?? 'core', step: cur.index + 1, total: cur.total, current,
      ...(own && easierAt ? { easier: { ...easierAt, fixed: true } } : {}), ...(next ? { next } : {}),
    }]
  })
  const fixed = fixedDays(ix)
  const goals = p.goals.flatMap(id => { const s = c.skills.find(x => x.id === id); return s ? [{ id, name: s.name, targets: s.targets }] : [] })
  return {
    days: L.WEEK_ORDER.filter(d => p.days.includes(d) && !fixed.some(f => f.day === d)), minutes: p.minutes, options, goals,
    fixed: fixed.map(f => ({ day: f.day, name: f.workout.name, slots: f.workout.slots.flatMap(sl => {
      if (!ix.progressions.has(sl.progression)) return []
      const st = L.slotStep(ix, user, sl), m = meta[st.exercise.id]
      return m ? [{ progression: sl.progression, name: st.exercise.name, region: ix.progressions.get(sl.progression)!.region ?? 'core' as const, pattern: m.pattern, stress: m.stress, sets: sl.sets ?? st.target.sets }] : []
    }) })),
    // zur Auswahl: was noch offen und kein Ziel ist; die Einstufung bekommt das Modell mit
    skills: L.skillChoices(ix, user, c.skills, meta).filter(s => !s.reached && !p.goals.includes(s.skill)).map(s => ({ id: s.skill, name: s.name })),
  }
}

const setText = (x: SetLog) => `${x.value}${x.weightKg ? `+${x.weightKg}kg` : ''}`

/** Was das Modell über die Person erfährt – nur Trainingsdaten, weder Name noch E-Mail */
export function coachBrief(c: CoachUser, r: CoachRules) {
  const { ix, user, today } = c
  const p = L.profileOf(ix, user)
  const from = L.addDays(today, -7 * COACH_WEEKS)
  const history = c.sessions.filter(s => L.isTrained(s) && s.date >= from && s.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, MAX_SESSIONS)
  const stepInfo = (s: CoachStep) => ({
    uebung: s.name, einheit: s.unit === 'seconds' ? 'Sekunden' : 'Wdh.', ...(s.perSide ? { proSeite: true } : {}), ...(s.weighted ? { zusatzgewicht: true } : {}),
    ziel: s.target.label, pauseSek: s.target.restSec, freischaltenAb: s.target.unlockAt, muster: s.pattern, schwierigkeit: s.difficulty,
    sehnen: Object.fromEntries(Object.entries(s.stress).filter(([, v]) => v)),
    ...(s.best != null ? { besterSatzUmgerechnet: s.best, hoechstesGewichtKg: s.bestKg ?? 0 } : {}),
  })
  return {
    heute: `${today} (${L.weekdayOf(today)})`,
    person: {
      ziele: r.goals.map(g => ({ skill: g.name, leitern: g.targets })), trainingstage: p.days, planbareTage: r.days, minutenJeEinheit: p.minutes, geraete: p.equipment,
      koerpergewichtKg: p.bodyweightKg ?? `unbekannt (gerechnet mit ${BODYWEIGHT.fallback})`,
    },
    phasen: (user.phases ?? []).filter(x => !x.to || x.to >= L.addDays(today, -21)).map(x => ({ art: x.kind, von: x.from, bis: x.to ?? 'offen', ...(x.tendons ? { bereiche: x.tendons } : {}), ...(x.note ? { notiz: x.note } : {}) })),
    ...(L.reentry(user, today) ? { wiedereinstieg: 'erste Woche nach einer Pause' } : {}),
    festeTage: r.fixed.map(f => ({ tag: f.day, workout: f.name, uebungen: f.slots.map(s => `${s.name} ×${s.sets}`) })),
    aktuellerPlan: L.WEEK_ORDER.flatMap(day => {
      const w = ix.catalog.weekplan[day] ? ix.workouts.get(ix.catalog.weekplan[day]!) : undefined
      return w && !w.custom ? [{ tag: day, name: w.name, uebungen: w.slots.map(s => `${s.progression}${s.exercise ? ' (leichtere Stufe)' : ''} ×${s.sets ?? L.slotStep(ix, user, s).target.sets}`) }] : []
    }),
    leitern: r.options.map(o => ({ id: o.id, name: o.name, region: o.region, stufe: `${o.step}/${o.total}`, current: stepInfo(o.current),
      ...(o.easier ? { easier: o.easier.name } : {}), ...(o.next ? { next: stepInfo(o.next) } : {}) })),
    skills: L.skillChoices(ix, user, c.skills, c.meta).filter(s => r.skills.some(x => x.id === s.skill)).slice(0, 14)
      .map(s => ({ id: s.skill, name: s.name, einstufung: s.tier, ...(s.missing.length ? { fehlt: s.missing } : {}) })),
    einheiten: history.map(s => ({
      datum: s.date, workout: ix.workouts.get(s.workout)?.name ?? s.workout, ...(s.durationSec ? { minuten: Math.round(s.durationSec / 60) } : {}), ...(s.note ? { notiz: s.note } : {}),
      uebungen: L.sessionExercises(ix, s).map(({ exercise, sets }) => ({
        name: exercise.name, saetze: sets.map(setText).join(', '),
        ...(sets.some(x => x.weightKg) ? { leistungUmgerechnet: `wie ${L.setsScore(sets, exercise.unit, L.baseLoad(ix, user, exercise.id))} ${exercise.unit === 'seconds' ? 'Sekunden' : 'Wdh.'} ohne Zusatzgewicht (alle Sätze zusammen)` } : {}),
        ...(sets.some(x => x.note) ? { notizen: L.notesOf(sets).map(n => `Satz ${n.set}: ${n.note}`) } : {}),
      })),
      ...(s.skipped.length ? { ausgelassen: s.skipped.map(id => ix.exercises.get(id)?.name ?? id) } : {}),
    })),
    ausdauer: L.cardioOnly(c.activities).filter(a => a.date >= L.addDays(today, -28)).slice(-20)
      .map(a => ({ datum: a.date, art: a.kind, minuten: a.durationMin, ...(a.note ? { notiz: a.note } : {}) })),
  }
}

/** Ersatz, wenn der Vorschlag der KI der Prüfung nicht standhält: der Plan aus dem Regelwerk */
export function rulesDays(c: CoachUser, r: CoachRules): ProposalDay[] {
  const p = L.profileOf(c.ix, c.user)
  const allowed = new Set(r.options.map(o => o.id))
  const input: GeneratorInput = {
    skills: p.goals, equipment: [...new Set([...p.equipment, 'floor', 'wall'])] as Equipment[], days: r.days, minutes: r.minutes, current: L.stepIndexes(c.ix, c.user),
    keep: [...new Set(Object.values(c.ix.catalog.weekplan).flatMap(id => (id ? c.ix.workouts.get(id)?.slots.map(s => s.progression) ?? [] : [])))],
    paused: [...c.ix.progressions.keys()].filter(pid => !allowed.has(pid)),
  }
  return generatePlan({ catalog: c.ix.catalog, meta: c.meta, skills: c.skills }, input).days.map(d => ({
    day: d.day, name: d.theme ?? '', focus: '', warmup: [], cooldown: [],
    slots: d.slots.map(s => ({ progression: s.progression, variant: 'current' as const, sets: s.sets, goal: 0, weightKg: 0, reason: s.reason })),
  }))
}

/* ── Übernehmen ──────────────────────────────────────────────────────────── */

export interface CoachResult { proposal: CoachProposal; report: CoachReport }

/** Geprüften Vorschlag in Plan und Stand übersetzen. Workouts heißen `coach-<tag>` (stabil über
    Auswertungen hinweg); eigene Workouts und ihre Wochentage bleiben, wie sie sind. */
export function applyCoach(ix: L.Index, user: UserState, base: Plan, rules: CoachRules, res: CoachResult): { plan: Plan; user: UserState } {
  const days = res.proposal.days.filter(d => rules.days.includes(d.day))
  const byId = new Map(rules.options.map(o => [o.id, o]))
  const current = { ...user.current }
  const slotsOf = (d: ProposalDay): Workout['slots'] => d.slots.flatMap(s => {
    const o = byId.get(s.progression)
    if (!o) return []
    const st = stepFor(o, s.variant)
    if (s.variant === 'next' && o.next) current[o.id] = o.next.exercise
    return [{ block: blockFor(rules, s), progression: o.id, sets: s.sets, ...(s.reason ? { reason: s.reason } : {}), ...(st.fixed ? { exercise: st.exercise } : {}),
      ...(s.goal ? { goal: { exercise: st.exercise, value: s.goal, ...(s.weightKg ? { weightKg: s.weightKg } : {}) } } : {}) }]
  })
  const slots = days.map(slotsOf)
  const src = L.routineSources(ix, slots)
  const items = (key: 'w' | 'c', d: ProposalDay, list: ProposalDay['cooldown']) => list.map((x, i) => ({ id: `coach-${key}-${d.day}-${i + 1}`, name: x.name, detail: x.detail, ...(x.cardio ? { cardio: true } : {}) }))
  const workouts = days.map((d, i): Workout => {
    const like = L.routineOf(src[i])
    return { id: `coach-${d.day}`, name: d.name || L.focusOf(ix, slots[i]), focus: d.focus || L.focusOf(ix, slots[i]), slots: slots[i],
      warmup: d.warmup.length ? items('w', d, d.warmup) : like.warmup, cooldown: d.cooldown.length ? items('c', d, d.cooldown) : like.cooldown }
  })
  const fresh = new Set(workouts.map(w => w.id))
  const kept = base.workouts.filter(w => !fresh.has(w.id)).map(w => (w.custom ? w : { ...w, archived: true }))
  // höchstens 14 Workouts je Plan (isPlan): eigene und jüngste zuerst behalten
  const room = Math.max(0, 14 - workouts.length)
  const p = L.profileOf(ix, user)
  const plan: Plan = {
    ...base, source: 'generated', workouts: [...workouts, ...[...kept.filter(w => w.custom), ...kept.filter(w => !w.custom)].slice(0, room)],
    weekplan: Object.fromEntries([...fixedDays(ix).map(f => [f.day, f.workout.id]), ...days.map(d => [d.day, `coach-${d.day}`])]),
    inputs: { skills: p.goals, equipment: p.equipment, days: p.days, minutes: p.minutes }, coach: res.report,
  }
  const changed = Object.keys(current).some(k => current[k] !== user.current[k])
  return { plan, user: changed ? { ...user, current } : user }
}
