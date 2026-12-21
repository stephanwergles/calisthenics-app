/* node --test test/coach.test.ts – KI-Coach ohne Netz: Eingabe, Prüfung, Reparatur, Ablauf, Übernehmen.
   Das Modell ist durch feste oder zufällige Antworten ersetzt – auch durch solche, die Unsinn sind. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Catalog, ExerciseMeta, Plan, Session, SetLog, Skill, UserState, Weekday } from '../src/domain/model.ts'
import { checkProposal, clampGoal, parseProposal, proposalSchema, repairProposal, type CoachProposal, type CoachRules } from '../src/domain/coach.ts'
import { applyCoach, coachBasis, coachBrief, coachRules, coachStale, rulesDays, type CoachUser } from '../src/core/coach.ts'
import { CoachPlanError, runCoach, type Ask } from '../src/coach/run.ts'
import { CoachModelError, coachFailure } from '../src/coach/model.ts'
import Anthropic from '@anthropic-ai/sdk'
import * as C from '../src/sync/convert.ts'
import * as L from '../src/core/logic.ts'

const json = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))
const meta: Record<string, ExerciseMeta> = json('exercise-meta.json').exercises
const catalog: Catalog = { ...json('catalog.json'), meta }
const skills: Skill[] = json('skills.json').skills
const ix = L.indexCatalog(catalog)
const TODAY = '2026-12-21'

const sess = (date: string, sets: Partial<SetLog>[], extra: Partial<Session> = {}): Session => ({
  ...L.emptySession(date, 'pull'), updatedAt: 1000, ...extra,
  sets: sets.map((x, i) => ({ exercise: 'pull-up', progression: 'pull-up', set: i + 1, value: 8, ...x })),
})
const state: UserState = {
  current: { 'pull-up': 'pull-up' }, paused: [],
  profile: { goals: ['muscle-up'], equipment: ['bar', 'parallettes', 'dip-bars', 'rings', 'band', 'weight'] as never, days: ['sun', 'mon', 'wed'], minutes: 75, bodyweightKg: 80 },
}
const person = (o: Partial<CoachUser> = {}): CoachUser => ({
  ix, user: state, activities: [], today: TODAY, meta, skills,
  sessions: [
    sess('2026-12-16', [{ value: 8, weightKg: 10, note: 'dünneres Band bei der Transition' }, { value: 7, weightKg: 10 }], { note: 'Schulter hat gezwickt' }),
    sess('2026-12-09', [{ value: 9 }, { value: 9 }]),
  ], ...o,
})
const empty = { summary: 'ok', observations: [], tips: [], skills: [] }
const day = (d: Weekday, slots: CoachProposal['days'][number]['slots']) => ({ day: d, name: 'Tag', focus: '', warmup: [{ name: 'Kreisen', detail: '1 min' }], cooldown: [], slots })
const slot = (progression: string, o: object = {}) => ({ progression, variant: 'current' as const, sets: 3, goal: 0, weightKg: 0, reason: 'weil', ...o })
/** deterministischer Zufall */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }

test('Coach-Eingabe: Notizen und Gegenwerte drin, nichts zur Identität', () => {
  const u = person(), r = coachRules(u), text = JSON.stringify(coachBrief(u, r))
  assert.match(text, /dünneres Band/); assert.match(text, /Schulter hat gezwickt/); assert.match(text, /leistungUmgerechnet/)
  assert.doesNotMatch(text, /@|email|name@/i)
  const pull = r.options.find(o => o.id === 'pull-up')!
  assert.equal(pull.current.bestKg, 10)
  assert.ok(pull.current.best! > 12, 'acht mit 10 kg sind mehr als neun ohne')
  assert.ok(text.length < 200_000, `Eingabe zu groß: ${text.length}`)
})

test('Auswahl: Verletzung, fehlende Geräte und pausierte Übungen stehen nicht zur Wahl', () => {
  const hurt = coachRules(person({ user: { ...state, phases: [{ id: 'x', kind: 'injury', from: '2026-12-20', tendons: ['shoulder'] }] } }))
  assert.ok(hurt.options.length)
  for (const o of hurt.options) assert.ok(!(o.current.stress.shoulder), `${o.id} belastet die Schulter`)
  const bare = coachRules(person({ user: { ...state, profile: { ...state.profile!, equipment: [] } } }))
  assert.ok(!bare.options.some(o => o.id === 'pull-up' && o.current.exercise === 'pull-up'))
  assert.ok(!coachRules(person({ user: { ...state, paused: ['pull-up'] } })).options.some(o => o.id === 'pull-up'))
})

test('Auswahl: schwere Skills ohne Voraussetzungen fehlen, außer sie sind Ziel', () => {
  assert.ok(!coachRules(person()).options.some(o => o.id === 'one-arm-pull-up'))
  assert.ok(coachRules(person({ user: { ...state, profile: { ...state.profile!, goals: ['one-arm-pull-up'] } } })).options.some(o => o.id === 'one-arm-pull-up'))
})

test('Nächste Stufe nur, wenn sie verdient ist', () => {
  assert.ok(coachRules(person()).options.filter(o => o.next).every(o => o.id === 'pull-up' || !o.next))
  const r = coachRules(person({ sessions: [] }))
  assert.equal(r.options.some(o => o.next), false, 'ohne Einheiten ist nichts verdient')
  const p: CoachProposal = { ...empty, days: r.days.map(d => day(d, [slot(r.options[0].id, { variant: 'next' }), slot(r.options[1].id)])) }
  assert.ok(checkProposal(p, r).some(i => i.code === 'variant'))
  assert.ok(repairProposal(p, r).proposal.days.every(d => d.slots.every(s => s.variant !== 'next')))
})

test('Vorgaben bleiben in Reichweite der letzten Einheiten', () => {
  const st = coachRules(person()).options.find(o => o.id === 'pull-up')!.current
  assert.ok(clampGoal(st, 30, 0).goal < 18)
  assert.equal(clampGoal(st, 5, 60).weightKg, 15, 'höchstens 5 kg mehr als zuletzt')
  assert.ok(clampGoal(st, 12, 10).goal <= 9, 'mit Gewicht sind weniger Wiederholungen drin')
  assert.deepEqual(clampGoal(st, 0, 20), { goal: 0, weightKg: 0 })
  assert.equal(clampGoal({ ...st, weighted: false }, 8, 10).weightKg, 0)
})

test('Reparatur: beliebiger Unsinn wird zu einem erlaubten Plan oder abgelehnt', () => {
  let ok = 0
  for (let seed = 1; seed <= 300; seed++) {
    const rand = rng(seed), pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]
    const days = (['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as Weekday[]).filter(() => rand() < 0.6)
    if (!days.length) continue
    const u = person({ user: { ...state, profile: { ...state.profile!, days, minutes: 30 + Math.floor(rand() * 90), goals: [pick(skills).id] } } })
    const r = coachRules(u)
    const raw = { summary: 5, tips: 'x', observations: [{ kind: 'quatsch', text: 'a' }], skills: [{ skill: 'gibt-es-nicht' }], days: [...days, pick(days), 'funday'].map(d => ({
      day: d, name: null, warmup: null, slots: Array.from({ length: Math.floor(rand() * 14) }, () => ({
        progression: rand() < 0.1 ? 'erfunden' : pick(r.options).id, variant: pick(['easier', 'current', 'next', 'egal']), sets: Math.floor(rand() * 12) - 1, goal: Math.floor(rand() * 200), weightKg: rand() * 80, reason: 'x'.repeat(300) })) })) }
    const res = repairProposal(parseProposal(raw, r), r)
    if (!res.ok) continue
    ok++
    const hard = checkProposal(res.proposal, r).filter(i => i.hard)
    assert.deepEqual(hard.map(i => i.text), [], `Seed ${seed}`)
    const next = applyCoach(ix, u.user, L.planFromCatalog(catalog), r, { proposal: res.proposal, report: { at: 1, basis: 'b', ...empty, fixed: res.fixed, warnings: [], source: 'ai' } })
    assert.ok(C.isPlan({ ...next.plan, version: 1 }), `Seed ${seed}: Plan nicht speicherbar`)
  }
  assert.ok(ok > 100, `nur ${ok} brauchbar`)
})

test('Ablauf: Prüfrunde findet etwas → Überarbeitung wird übernommen', async () => {
  const u = person(), r = coachRules(u)
  const base = rulesDays(u, r).map(d => ({ ...d, warmup: [{ name: 'Kreisen', detail: '1 min' }], cooldown: [{ name: 'Auslaufen', detail: '5 min', cardio: true }] }))
  const steps: string[] = []
  const ask: Ask = async o => {
    steps.push(o.step)
    if (o.step === 'review') return { issues: [{ where: 'Sonntag', problem: 'Schulter übersehen', fix: 'weniger Sätze' }] }
    if (o.step === 'revise') { assert.match(o.messages.at(-1)!.content, /Schulter übersehen/); return { ...empty, summary: 'überarbeitet', days: base } }
    return { ...empty, summary: 'erster', days: base }
  }
  const res = await runCoach(ask, u, 'de', () => 5000)
  assert.deepEqual(steps, ['plan', 'review', 'revise'])
  assert.equal(res.report.summary, 'überarbeitet')
  assert.equal(res.report.source, 'ai'); assert.equal(res.report.at, 5000)
  assert.ok(C.isCoachReport(res.report)); assert.equal(res.report.basis, coachBasis(ix, state, TODAY))
})

test('Ablauf: leerer Vorschlag → Plan aus dem Regelwerk; Ausfall der Prüfrunde kippt nichts', async () => {
  const res = await runCoach(async o => { if (o.step === 'review') throw new Error('weg'); return { ...empty, days: [] } }, person(), 'de')
  assert.equal(res.report.source, 'rules')
  assert.deepEqual(res.proposal.days.map(d => d.day).sort(), ['mon', 'sun', 'wed'])
  await assert.rejects(runCoach(async () => { throw new Error('Netz') }, person(), 'de'))
})

test('Übernehmen: eigene Workouts und ihre Tage bleiben, Vorgaben und Stufen kommen an', () => {
  const own = { ...L.newWorkout(ix, 'Mein Sonntag', [{ block: 'strength', progression: 'pull-up' }]), id: 'mein-sonntag' }
  const plan: Plan = { ...L.planFromCatalog(catalog), workouts: [own], weekplan: { sun: own.id } }
  const ix2 = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  const u = person({ ix: ix2 }), r = coachRules(u)
  assert.deepEqual(r.days, ['mon', 'wed']); assert.equal(r.fixed[0].day, 'sun')
  const days = [day('mon', [slot('squat' in ix.progressions ? 'squat' : r.options[0].id), slot('pull-up', { goal: 8, weightKg: 10, reason: 'wie letztes Mal' })]), day('wed', [slot(r.options[0].id), slot(r.options[1].id)])]
  const next = applyCoach(ix2, state, plan, r, { proposal: { ...empty, days }, report: { at: 1, basis: 'b', ...empty, fixed: 0, warnings: [], source: 'ai' } })
  assert.equal(next.plan.weekplan.sun, own.id); assert.ok(next.plan.workouts.some(w => w.id === own.id && !w.archived))
  assert.equal(next.plan.weekplan.mon, 'coach-mon')
  const ix3 = L.indexCatalog(L.effectiveCatalog(catalog, next.plan))
  const view = L.workoutSlots(ix3, 'coach-mon', next.user, undefined, u.sessions, TODAY, { meta }).find(s => s.pid === 'pull-up')!
  assert.equal(view.reason, 'wie letztes Mal')
  assert.deepEqual(L.prefill([], view.last?.sets ?? [], 1, view.step.target, view.step.exercise, view.goal), { value: 8, weightKg: 10 })
})

test('Veraltet: neue Einheit oder andere Einstellungen, sonst nicht', () => {
  const b = coachBasis(ix, state, TODAY)
  assert.ok(coachStale(null, b, []))
  assert.equal(coachStale({ at: 2000, basis: b }, b, person().sessions), false)
  assert.ok(coachStale({ at: 500, basis: b }, b, person().sessions))
  assert.notEqual(b, coachBasis(ix, { ...state, profile: { ...state.profile!, minutes: 60 } }, TODAY))
  assert.equal(b, coachBasis(ix, { ...state, current: { 'pull-up': 'body-row' } }, TODAY), 'Stufen lösen nichts aus – sonst plante der Coach nach sich selbst neu')
})

test('Schema: jedes Objekt ist geschlossen und verlangt alle Felder', () => {
  const walk = (s: any) => {
    if (s?.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(walk) }
    if (s?.type === 'array') walk(s.items)
  }
  walk(proposalSchema(coachRules(person()) as CoachRules))
})

test('Fehlermeldung nennt die Ursache, aber nie die Meldung des Anbieters', () => {
  const api = (status: number, message: string) => Anthropic.APIError.generate(status, { error: { type: 'x', message } }, undefined, new Headers())
  assert.match(coachFailure(api(400, 'Your credit balance is too low')), /Guthaben/)
  assert.match(coachFailure(api(401, 'invalid x-api-key geheim')), /Schlüssel/)
  assert.doesNotMatch(coachFailure(api(400, 'geheim')), /geheim/)
  assert.match(coachFailure(api(400, 'geheim')), /Code 400/)
  assert.match(coachFailure(api(529, 'overloaded')), /überlastet/)
  assert.match(coachFailure(new Anthropic.APIConnectionTimeoutError()), /zu lange/)
  assert.match(coachFailure(new CoachModelError('x')), /nicht verwendbar/)
  assert.match(coachFailure(new CoachPlanError('x'), 'en'), /sensible plan/)
  assert.match(coachFailure(new Error('geheim')), /Fehler auf dem Server$/)
})
