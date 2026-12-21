/* node --test test/logic.test.ts – Trainingslogik der v2-App gegen den echten Katalog */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Catalog, Challenge, Session, UserState } from '../src/domain/model.ts'
import * as L from '../src/core/logic.ts'

const catalog: Catalog = JSON.parse(readFileSync(new URL('../src/seed/catalog.json', import.meta.url), 'utf8'))
const ix = L.indexCatalog(catalog)
const state: UserState = { current: { 'muscle-up-pull': 'chest-to-bar-pull-up' }, paused: [] }
const sess = (date: string, workout: string, sets: [string, number[]][]): Session => ({
  ...L.emptySession(date, workout),
  sets: sets.flatMap(([exercise, vals]) => vals.map((value, i) => ({ exercise, progression: 'x', set: i + 1, value }))),
})

test('lokales Datum statt UTC', () => {
  assert.equal(L.localDate(new Date(2026, 9, 1, 0, 30)), '2026-10-01')
  assert.equal(L.weekdayOf('2026-10-04'), 'sun')
})

test('aktuelle Stufe: aus dem Stand, sonst erste Stufe', () => {
  const s = L.currentStep(ix, state, 'muscle-up-pull')
  assert.equal(s.exercise.id, 'chest-to-bar-pull-up')
  assert.equal(s.index, 1)
  assert.equal(s.prev!.id, 'explosive-pull-up')
  assert.equal(s.next!.id, 'muscle-up')
  assert.equal(L.currentStep(ix, state, 'pistol').exercise.id, 'pistol-squat-assisted')
  assert.equal(L.currentStep(ix, { current: { pistol: 'gibt-es-nicht' }, paused: [] }, 'pistol').index, 0)
})

test('Empfehlung: Wochenplan, an freien Tagen die längste Pause', () => {
  assert.equal(L.recommendWorkout(ix, [], '2026-10-04'), 'pull')   // Sonntag
  assert.equal(L.recommendWorkout(ix, [], '2026-10-05'), 'legs')   // Montag
  const hist = [sess('2026-09-28', 'push', [['dip', [12]]]), sess('2026-09-30', 'pull', [['pull-up', [5]]]), sess('2026-09-14', 'legs', [['dead-hang', [60]]])]
  assert.equal(L.recommendWorkout(ix, hist, '2026-10-02'), 'legs')  // Freitag
  assert.deepEqual(L.workoutsInWeekOrder(ix).map(w => w.id), ['legs', 'push', 'pull'])
})

test('Historie folgt der Übung, nicht dem Slot', () => {
  const hist = [sess('2026-09-21', 'pull', [['pull-up', [6, 5, 4, 3]]]), sess('2026-09-30', 'pull', [['pull-up', [5, 5, 5, 4]]])]
  assert.deepEqual(L.lastPerformance(hist, 'pull-up', '2026-10-04')!.sets.map(s => s.value), [5, 5, 5, 4])
  assert.equal(L.lastPerformance(hist, 'pull-up', '2026-09-30')!.date, '2026-09-21')
  assert.equal(L.lastPerformance(hist, 'dip', '2026-10-04'), null)
})

test('Freischaltung: zwei vollständige Einheiten, jeder Satz am Ziel', () => {
  const t = { label: '4 × 6–8', sets: 4, min: 6, max: 8, restSec: 120, unlockAt: 8 }
  const a = sess('2026-09-01', 'pull', [['straight-bar-dip', [8, 8, 8, 8]]])
  const b = sess('2026-09-08', 'pull', [['straight-bar-dip', [8, 9, 8, 10]]])
  const short = sess('2026-09-15', 'pull', [['straight-bar-dip', [8, 8]]])
  assert.equal(L.readyToProgress([a, b], 'straight-bar-dip', t), true)
  assert.equal(L.readyToProgress([a, b, short], 'straight-bar-dip', t), true, 'unvollständige zählt nicht')
  assert.equal(L.readyToProgress([a, sess('2026-09-08', 'pull', [['straight-bar-dip', [8, 7, 8, 8]]])], 'straight-bar-dip', t), false)
  assert.equal(L.readyToProgress([a, b], 'straight-bar-dip', { ...t, unlockAt: null }), false)
})

test('Einheit bearbeiten: Satz ersetzen, löschen, überspringen, Plan', () => {
  let s = L.emptySession('2026-10-04', 'pull')
  s = L.withSkip(s, 'pull-up', true)
  s = L.withSet(s, { exercise: 'pull-up', progression: 'pull-up', set: 1, value: 5 })
  assert.deepEqual(s.skipped, [], 'ein Satz hebt das Überspringen auf')
  s = L.withSet(s, { exercise: 'pull-up', progression: 'pull-up', set: 1, value: 6 })
  assert.equal(L.setsOf(s, 'pull-up').length, 1)
  assert.equal(L.setsOf(s, 'pull-up')[0].value, 6)
  s = L.withPlan(s, 'pull-up', 1)
  assert.equal(L.slotState(s, 'pull-up', L.plannedSets(s, 'pull-up', { sets: 4 } as never), false), 'done')
  s = L.withoutSet(s, 'pull-up', 1)
  assert.equal(L.slotState(s, 'pull-up', 1, false), 'open')
  assert.equal(L.slotState(s, 'pull-up', 1, true), 'paused')
  assert.equal(L.withDuration(L.withDuration(s, 100), 50.4).durationSec, 150)
  assert.ok(s.updatedAt)
})

test('Vorbelegung des Satz-Editors', () => {
  const ex = ix.exercises.get('pull-up')!, t = { label: '', sets: 4, min: 6, max: 8, restSec: 180, unlockAt: 8 }
  const set = (n: number, v: number, w?: number) => ({ exercise: 'pull-up', progression: 'pull-up', set: n, value: v, weightKg: w })
  assert.deepEqual(L.prefill([], [], 1, t, ex), { value: 8, weightKg: 0 })
  assert.deepEqual(L.prefill([], [set(1, 5, 5)], 1, t, ex), { value: 5, weightKg: 5 })
  assert.deepEqual(L.prefill([set(1, 6)], [set(3, 4)], 2, t, ex), { value: 6, weightKg: 0 }, 'vorheriger Satz heute')
  assert.equal(L.prefill([], [], 1, { ...t, max: undefined, unlockAt: null }, ix.exercises.get('dead-hang')!).value, 10)
})

test('Formatierung', () => {
  assert.equal(L.fmtClock(90), '1:30')
  assert.equal(L.fmtDuration(4189), '1:09:49')
  assert.equal(L.fmtSet({ exercise: 'pull-up', progression: '', set: 1, value: 5, weightKg: 5 }, ix.exercises.get('pull-up')!), '5 +5 kg')
})

test('Workout-Ansicht: Reihenfolge, Status, Historie, Freischaltung', () => {
  const user = L.withStepPins({ current: {}, paused: ['one-arm-pull'] }) // bestehender Nutzer
  const hist = [
    sess('2026-09-21', 'pull', [['straight-bar-dip', [14, 14, 10, 8]]]),
    sess('2026-09-30', 'pull', [['straight-bar-dip', [14, 14, 12, 10]], ['pull-up', [5, 5, 5, 4]]]),
  ]
  let today = L.emptySession('2026-10-04', 'pull')
  today = L.withSkip(today, 'body-row', true)
  today = L.withSet(today, { exercise: 'explosive-pull-up', progression: 'muscle-up-pull', set: 1, value: 3 })
  const v = L.workoutSlots(ix, 'pull', user, today, [...hist, today], '2026-10-04')
  assert.deepEqual(v.map(x => x.pid), ['muscle-up-pull', 'bar-dip', 'muscle-up-transition', 'pull-up', 'one-arm-pull', 'row', 'scapula', 'biceps'])
  const by = Object.fromEntries(v.map(x => [x.pid, x]))
  assert.equal(by['muscle-up-pull'].state, 'open')
  assert.equal(by['muscle-up-pull'].sets.length, 1)
  assert.equal(by['row'].state, 'skipped')
  assert.equal(by['one-arm-pull'].state, 'paused')
  assert.equal(by['one-arm-pull'].ready, false)
  assert.equal(by['bar-dip'].ready, true, 'Straight Bar Dips: zweimal alle Sätze ≥ 8')
  assert.equal(by['pull-up'].last!.date, '2026-09-30')
  assert.equal(L.firstOpen(v.map(x => ({ pid: x.pid, state: x.state }))), 'muscle-up-pull')
})

test('Kalender: Monatsraster ab Montag, Monatswechsel über Jahresgrenzen', () => {
  const g = L.monthGrid('2026-10')          // 1. Oktober 2026 ist ein Donnerstag
  assert.equal(g.lead, 3)
  assert.equal(g.days.length, 31)
  assert.equal(g.days[0], '2026-10-01')
  assert.equal(L.monthGrid('2026-02').days.length, 28)
  assert.equal(L.shiftMonth('2026-12', 1), '2027-01')
  assert.equal(L.shiftMonth('2026-01', -1), '2025-12')
})

test('Kalender: trainiert = Satz oder Dauer, leere Einheiten zählen nicht', () => {
  const marks = L.calendarMarks([
    sess('2026-10-01', 'pull', [['bar-dip', [5]]]),
    { ...L.emptySession('2026-10-02', 'push'), durationSec: 600 },
    L.emptySession('2026-10-03', 'legs'),
  ], [{ id: 'a', date: '2026-10-05', kind: 'run', durationMin: 20 }])
  assert.deepEqual([...marks.trained], ['2026-10-01', '2026-10-02'])
  assert.deepEqual([...marks.cardio], ['2026-10-05'])
})

test('Tagesansicht: Übungen in Trainingsreihenfolge, Unbekanntes fällt weg', () => {
  const s = sess('2026-10-04', 'pull', [['scapula-shrug', [10]], ['explosive-pull-up', [3, 3]], ['gibt-es-nicht', [1]]])
  assert.deepEqual(L.sessionExercises(ix, s).map(e => [e.exercise.id, e.sets.length]),
    [['explosive-pull-up', 2], ['scapula-shrug', 1]])
})

test('Fortschritt: Verlauf über alle Stufen, Delta nur innerhalb der aktuellen Stufe', () => {
  const sessions = [
    sess('2026-09-01', 'pull', [['explosive-pull-up', [3, 3, 3]]]),
    sess('2026-09-08', 'pull', [['chest-to-bar-pull-up', [2, 2, 1]]]),
    sess('2026-09-15', 'pull', [['chest-to-bar-pull-up', [3, 2, 2]]]),
  ]
  const p = L.progressSummary(ix, state, sessions, 'muscle-up-pull')
  assert.deepEqual(p.history.map(h => [h.step, h.sum]), [[0, 9], [1, 5], [1, 7]])
  assert.equal(p.current.length, 2)
  assert.equal(p.delta, 2)
  assert.equal(p.best, 3)
  // neue Stufe ohne Einheit: Historie bleibt sichtbar, aber kein Delta
  const fresh = L.progressSummary(ix, { current: { 'muscle-up-pull': 'muscle-up' }, paused: [] }, sessions, 'muscle-up-pull')
  assert.equal(fresh.history.length, 3)
  assert.equal(fresh.last, undefined)
  assert.equal(fresh.delta, null)
  // Übersicht: nur Progressionen mit Historie, Workouts in Wochenreihenfolge
  const ov = L.progressOverview(ix, state, sessions)
  assert.deepEqual(ov.map(g => [g.workout.id, g.tiles.map(t => t.pid)]), [['pull', ['muscle-up-pull']]])
})

test('Aktivitäten: Anzeige', () => {
  assert.equal(L.fmtActivity({ id: 'a', date: '2026-10-01', kind: 'ride', durationMin: 90, distanceKm: 40.5, elevationM: 450 }), '90 min · 40,5 km · 450 hm')
  assert.equal(L.activityTitle({ id: 'b', date: '2026-10-01', kind: 'workout', name: 'Cindy' }), 'Cindy')
})

test('Notizen: zur Einheit und pro Satz', () => {
  const s = L.emptySession('2026-10-12', 'legs')
  const n = L.withNote(s, '  Knie links zwickt  ')
  assert.equal(n.note, 'Knie links zwickt')
  assert.ok(n.updatedAt)
  assert.equal('note' in L.withNote(n, '   '), false, 'leere Notiz entfernt das Feld')
  assert.equal(L.withNote(s, 'x'.repeat(600)).note!.length, L.NOTE_MAX)
  const sets = [
    { exercise: 'dip', progression: 'dip', set: 2, value: 8, note: 'Schulter' },
    { exercise: 'dip', progression: 'dip', set: 1, value: 10 },
    { exercise: 'dip', progression: 'dip', set: 3, value: 6, note: 'knapp' },
  ]
  assert.deepEqual(L.notesOf(sets), [{ set: 2, note: 'Schulter' }, { set: 3, note: 'knapp' }])
})

test('Fokus: nächster Satz und was nach der Pause kommt', () => {
  assert.equal(L.nextSetNo({ sets: [], planned: 3 }), 1)
  assert.equal(L.nextSetNo({ sets: [{ exercise: 'x', progression: 'x', set: 1, value: 5 }, { exercise: 'x', progression: 'x', set: 3, value: 5 }], planned: 3 }), 2)
  assert.equal(L.nextSetNo({ sets: [1, 2].map(set => ({ exercise: 'x', progression: 'x', set, value: 5 })), planned: 2 }), null)

  const today = sess('2026-10-12', 'legs', [['pistol-squat-assisted', [6, 6, 6, 6]], ['bulgarian-split-squat', [8]]])
  const slots = L.workoutSlots(ix, 'legs', L.withStepPins({ current: {}, paused: [] }), today, [today], '2026-10-12')
  const after = L.upNext(slots, 'split-squat')
  assert.equal(after?.slot.pid, 'split-squat')
  assert.equal(after?.setNo, 2, 'gleiche Übung, nächster Satz')
  const fromDone = L.upNext(slots, 'pistol')
  assert.equal(fromDone?.slot.pid, 'split-squat', 'erledigte Übung → erste offene')
  const skipped = { ...today, skipped: ['bulgarian-split-squat'] }
  const s2 = L.workoutSlots(ix, 'legs', L.withStepPins({ current: {}, paused: [] }), skipped, [skipped], '2026-10-12')
  assert.equal(L.upNext(s2, 'pistol')?.slot.pid, 'nordic', 'übersprungene fallen weg')
})

test('Heute: Wochenleiste, Serie, Dauer, Bereitschaft', () => {
  const sessions = [
    { ...sess('2026-09-28', 'legs', [['pistol-squat-assisted', [6]]]), durationSec: 4500 },
    { ...sess('2026-10-05', 'legs', [['pistol-squat-assisted', [6]]]), durationSec: 4800 },
    { ...sess('2026-10-12', 'legs', [['pistol-squat-assisted', [6]]]), durationSec: 3900 },
  ]
  const week = L.weekStrip(ix, sessions, [{ id: 'a', date: '2026-10-14', kind: 'run' }], '2026-10-13')
  assert.deepEqual(week.map(d => d.label), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'])
  assert.equal(week[0].date, '2026-10-12')
  assert.ok(week[0].trained && week[1].today && week[2].cardio && week[2].planned && !week[1].planned)
  assert.equal(L.streakWeeks(sessions, '2026-10-13'), 3)
  assert.equal(L.streakWeeks(sessions.slice(0, 2), '2026-10-13'), 2, 'laufende Woche ohne Training bricht nicht')
  assert.equal(L.streakWeeks(sessions.slice(0, 1), '2026-10-13'), 0, 'eine Woche Lücke bricht')
  assert.equal(L.estimateMinutes(sessions, 'legs'), 75)
  assert.equal(L.estimateMinutes(sessions, 'push'), null)

  const target = ix.progressions.get('muscle-up-pull')!.steps[1].target   // Chest-to-Bar, 5 × 3, Schwelle 5
  const cb = (d: string, v: number[]) => sess(d, 'pull', [['chest-to-bar-pull-up', v]])
  assert.equal(L.unlockReadiness([], 'chest-to-bar-pull-up', target), 0)
  assert.equal(L.unlockReadiness([cb('2026-10-01', [5, 5, 5, 5, 5]), cb('2026-10-04', [5, 5, 5, 5, 5])], 'chest-to-bar-pull-up', target), 1)
  assert.ok(Math.abs(L.unlockReadiness([cb('2026-10-04', [5, 5, 5, 5, 5])], 'chest-to-bar-pull-up', target)! - 0.5) < 1e-9)
  const skills = L.nextSkills(ix, state, [cb('2026-10-04', [5, 5, 5, 5, 5])])
  assert.equal(skills[0].pid, 'muscle-up-pull', 'Skill mit dem meisten Fortschritt zuerst')
})

test('Abschluss: Kennzahlen, Bestwerte, Vergleich', () => {
  const before = sess('2026-09-30', 'pull', [['straight-bar-dip', [12, 12, 10]], ['pull-up', [5, 5, 5]]])
  const now = { ...sess('2026-10-07', 'pull', [['straight-bar-dip', [14, 12, 12]], ['pull-up', [5, 5, 4]]]), durationSec: 6300 }
  now.sets = now.sets.map(x => (x.exercise === 'pull-up' ? { ...x, weightKg: 5 } : x))
  const sum = L.sessionSummary(ix, [before, now], now)
  assert.equal(sum.sets, 6)
  assert.equal(sum.reps, 52)
  assert.equal(sum.repsDelta, 3)
  assert.deepEqual(sum.records.map(r => [r.exercise.id, r.kind, r.value, r.before]), [['straight-bar-dip', 'reps', 14, 12], ['pull-up', 'weight', 5, 0]])
  // Klimmzüge: 14 mit +5 kg sind mehr als 15 ohne
  assert.deepEqual(sum.compare.map(c => [c.exercise.id, c.before, c.now, c.weighted]), [['straight-bar-dip', 34, 38, false], ['pull-up', 15, 22, true]])
  assert.deepEqual(L.sessionSummary(ix, [now], now).records, [], 'ohne Vorgeschichte keine Bestwerte')
})

test('Skill-Tree: Leitern, Stand zur Freischaltung', () => {
  const target = ix.progressions.get('muscle-up-pull')!.steps[1].target
  const cb = (d: string, v: number[]) => sess(d, 'pull', [['chest-to-bar-pull-up', v]])
  assert.deepEqual(L.unlockProgress([], 'chest-to-bar-pull-up', target), { done: 0, needed: 2, missing: 5, sessions: 0 })
  assert.deepEqual(L.unlockProgress([cb('2026-10-01', [3, 3, 3, 3, 3]), cb('2026-10-04', [5, 5, 5, 5, 5])], 'chest-to-bar-pull-up', target),
    { done: 1, needed: 2, missing: 0, sessions: 2 })
  assert.equal(L.unlockProgress([cb('2026-10-01', [5, 5, 5, 5, 5]), cb('2026-10-04', [5, 5, 5, 5, 4])], 'chest-to-bar-pull-up', target)!.missing, 1)

  const tree = L.skillTree(ix, state, [cb('2026-10-04', [5, 5, 5, 5, 5])])
  assert.equal(tree.length, catalog.progressions.length, 'alle Progressionen, auch die nicht im Plan')
  assert.equal(tree[0].workout!.id, 'legs', 'Wochenreihenfolge: Mo zuerst')
  assert.equal(tree.filter(p => !p.workout).length, catalog.progressions.length - 24, 'neue Progressionen hinten, ohne Workout')
  const mu = tree.find(p => p.pid === 'muscle-up-pull')!
  assert.deepEqual(mu.nodes.map(n => n.state), ['done', 'current', 'locked'])
  assert.equal(mu.nodes[1].sessions, 1)
  assert.equal(mu.progress?.done, 1)
})

test('Kalender: Monatsbilanz', () => {
  const ss = [
    { ...sess('2026-10-04', 'pull', [['pull-up', [5, 5]]]), durationSec: 3600 },
    { ...sess('2026-10-07', 'push', [['dip', [8]]]), durationSec: 1800 },
    sess('2026-09-30', 'pull', [['pull-up', [5]]]),
    L.emptySession('2026-10-09', 'legs'),
  ]
  assert.deepEqual(L.monthStats(ss, [{ id: 'a', date: '2026-10-05', kind: 'run' }, { id: 'b', date: '2026-09-02', kind: 'ride' }], '2026-10'),
    { sessions: 2, durationSec: 5400, sets: 3, cardio: 1 })
})

test('Einheit löschen: leere Markierung, Neubeginn startet leer', () => {
  const s: Session = { ...L.emptySession('2026-10-12', 'legs'), sets: [{ exercise: 'pistol-squat', progression: 'pistol', set: 1, value: 5 }], note: 'x', durationSec: 600 }
  const d = L.deletedSession(s)
  assert.equal(d.deleted, true)
  assert.equal(d.id, s.id)
  assert.deepEqual([d.sets, d.note, d.durationSec], [[], undefined, undefined])
  assert.ok((d.updatedAt ?? 0) > 0, 'Änderung → wird synchronisiert')
  assert.equal(L.live(d), undefined)
  assert.equal(L.live(s), s)
})

test('Stand der aktuellen Stufe: beste Einheit und was fehlt', () => {
  const ex = { id: 'c2b', name: 'Chest-to-Bar', unit: 'reps' } as never
  const target = { sets: 5, unlockAt: 5, label: '5 × 3–5' } as never
  const sess = (date: string, values: number[]): Session => ({ ...L.emptySession(date, 'pull'),
    sets: values.map((value, i) => ({ exercise: 'c2b', progression: 'mu', set: i + 1, value })) })
  assert.deepEqual(L.stepStanding([], ex, target), { best: null, missing: 'noch keine vollständige Einheit auf dieser Stufe' })
  const a = sess('2026-10-01', [3, 3, 3, 3, 4]), b = sess('2026-10-05', [5, 5, 5, 5, 4])
  assert.deepEqual(L.stepStanding([a, b], ex, target), { best: '5·5·5·5·4', missing: 'fehlt noch: 1 Satz mit 5 Wdh.' })
  const c = sess('2026-10-08', [5, 5, 5, 5, 5])
  assert.equal(L.stepStanding([a, b, c], ex, target).missing, 'fehlt noch: 1 weitere Einheit, alle Sätze geschafft')
  assert.equal(L.stepStanding([a, c, sess('2026-10-10', [6, 5, 5, 5, 5])], ex, target).missing, null)
})

test('Freischalten: Sätze mit Zusatzgewicht zählen ab dem Mindestwert der nächsten Stufe', () => {
  const target = { label: '4 × 8–12', sets: 4, min: 8, max: 12, restSec: 120, unlockAt: 12 }
  const next = { label: '4 × 6–10', sets: 4, min: 6, max: 10, restSec: 150, unlockAt: 10 }
  const sess = (date: string, value: number, weightKg?: number): Session => ({ ...L.emptySession(date, 'push'),
    sets: [1, 2, 3, 4].map(set => ({ exercise: 'dip', progression: 'dip', set, value, ...(weightKg ? { weightKg } : {}) })) })
  const weighted = [sess('2026-10-01', 8, 10), sess('2026-10-05', 7, 10)]
  assert.equal(L.readyToProgress(weighted, 'dip', target), false, 'ohne nächste Stufe zählt nur unlockAt')
  assert.equal(L.readyToProgress(weighted, 'dip', target, next), true, '8 und 7 mit +10 kg ≥ 6 → frei')
  assert.equal(L.readyToProgress([sess('2026-10-01', 5, 10), sess('2026-10-05', 8, 10)], 'dip', target, next), false, '5 mit Gewicht reicht nicht')
  assert.equal(L.readyToProgress([sess('2026-10-01', 8), sess('2026-10-05', 8)], 'dip', target, next), false, 'ohne Gewicht weiter 12 nötig')
  assert.equal(L.unlockProgress(weighted, 'dip', target, next)!.done, 2)
  assert.equal(L.unlockReadiness(weighted, 'dip', target, next), 1)
})

test('Eigener Plan: ohne Plan gilt der Katalog ohne Wochentage, mit Plan dessen Workouts und Wochenplan', () => {
  assert.deepEqual(L.effectiveCatalog(catalog, null).workouts, catalog.workouts, 'ohne Plan die Katalog-Workouts')
  assert.deepEqual(L.effectiveCatalog(catalog, null).weekplan, {}, 'ohne Plan keine Tage (der Katalog-Rhythmus gehört niemandem)')
  const plan = L.planFromCatalog(catalog)
  assert.deepEqual(L.effectiveCatalog(catalog, plan).workouts, catalog.workouts, 'Kopie des Katalogs = gleicher Plan')
  assert.deepEqual(plan.weekplan, {}, 'Kopie ohne Tage')
  const days = L.planForDays(catalog, ['fri', 'mon', 'wed', 'sat'])
  const ids = catalog.workouts.filter(w => !w.archived).map(w => w.id)
  assert.deepEqual(days.weekplan, { mon: ids[0], wed: ids[1 % ids.length], fri: ids[2 % ids.length], sat: ids[3 % ids.length] }, 'Workouts der Reihe nach auf die Tage')
  plan.workouts[0].name = 'geändert'
  assert.notEqual(catalog.workouts[0].name, 'geändert', 'Kopie, keine Referenz')
  const own = { ...plan, workouts: [{ ...plan.workouts[0], id: 'mein-tag', slots: [...plan.workouts[0].slots, { block: 'strength' as const, progression: 'gibt-es-nicht' }] }], weekplan: { thu: 'mein-tag' } }
  const eff = L.effectiveCatalog(catalog, own)
  assert.deepEqual(eff.workouts.map(w => w.id), ['mein-tag'])
  assert.equal(eff.workouts[0].slots.length, plan.workouts[0].slots.length, 'unbekannte Leiter fällt weg')
  assert.equal(L.indexCatalog(eff).workouts.get('mein-tag')?.id, 'mein-tag')
  assert.equal(eff.progressions, catalog.progressions, 'Leitern bleiben aus dem Katalog')
})

test('Tagesanpassung: weglassen, hinzufügen, als Workout speichern', () => {
  const legs = ix.workouts.get('legs')!
  const [first, second] = legs.slots.map(s => s.progression)
  const extra = catalog.progressions.find(p => !legs.slots.some(s => s.progression === p.id))!.id
  let s = L.emptySession('2026-10-14', 'legs')
  assert.equal(L.isAdjusted(s), false)
  s = L.withRemoved(s, first, true)
  s = L.withAdded(s, extra)
  s = L.withPlan(s, extra, 2)
  assert.equal(L.isAdjusted(s), true)
  const day = L.daySlots(ix, 'legs', s)
  assert.equal(day.some(x => x.progression === first), false, 'weggelassen')
  assert.deepEqual(day.at(-1), { block: 'extra', progression: extra, added: true }, 'hinten angehängt')
  const view = L.workoutSlots(ix, 'legs', { current: {}, paused: [] }, s, [s], '2026-10-14')
  assert.equal(view.at(-1)!.added, true)
  assert.equal(view.at(-1)!.planned, 2)
  // zurückholen / hinzugefügte wieder raus → keine Anpassung mehr
  const back = L.withRemoved(L.withRemoved(s, first, false), extra, true)
  assert.equal(L.isAdjusted(back), false)
  assert.equal('added' in back || 'removed' in back, false, 'leere Listen fallen weg')
  // als neues Workout: Übungsliste und Satzzahl des Tages, Warm-up übernommen
  const w = L.workoutFromDay(ix, 'legs', s, 'Beine kurz')
  assert.equal(w.id, 'beine-kurz')
  assert.equal(w.custom, true)
  assert.equal(w.slots[0].progression, second)
  assert.deepEqual(w.slots.at(-1), { block: 'strength', progression: extra, sets: 2 })
  assert.deepEqual(w.warmup, legs.warmup)
  assert.equal(L.workoutKey('Beine kurz', ['beine-kurz']), 'beine-kurz-2')
  assert.equal(L.workoutKey('Übungen für Größe!', []), 'uebungen-fuer-groesse')
  assert.equal(L.workoutKey('???', []), 'workout')
})

test('Eigener Plan bearbeiten: Workout, Slots, Wochentage, Löschen', () => {
  let plan = L.planFromCatalog(catalog)
  const w = L.newWorkout(ix, 'Mein Tag', [])
  assert.equal(w.focus, 'Eigenes Workout')
  plan = L.withWorkout(plan, w)
  let ixp = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  let mine = L.withSlot(ixp, ixp.workouts.get('mein-tag')!, 'pull-up')
  mine = L.withSlot(ixp, mine, 'pistol')
  mine = L.withSlot(ixp, mine, 'pull-up')
  assert.deepEqual(mine.slots.map(s => s.progression), ['pull-up', 'pistol'], 'keine Doppelten')
  assert.equal(mine.focus, 'Ziehen · Beine', 'Fokus aus den Regionen')
  mine = L.movedSlot(ixp, mine, 'pistol', -1)
  assert.deepEqual(mine.slots.map(s => s.progression), ['pistol', 'pull-up'])
  assert.equal(L.movedSlot(ixp, mine, 'pistol', -1), mine, 'am Rand unverändert')
  mine = L.withSlotSets(ixp, mine, 'pull-up', 12)
  assert.equal(mine.slots[1].sets, 10, 'höchstens 10 Sätze')
  plan = L.withDay(L.withWorkout(plan, mine), 'thu', 'mein-tag')
  ixp = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  assert.deepEqual(L.plannedDays(ixp, 'mein-tag'), ['thu'])
  assert.equal(L.recommendWorkout(ixp, [], '2026-10-15'), 'mein-tag')   // Donnerstag
  const view = L.workoutSlots(ixp, 'mein-tag', { current: {}, paused: [] }, undefined, [], '2026-10-15')
  assert.equal(view[1].planned, 10, 'Satzzahl aus dem Workout')
  // Löschen: bleibt markiert (Verlauf), fällt aus Auswahl und Wochenplan
  plan = L.withoutWorkout(plan, 'mein-tag')
  ixp = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  assert.equal(ixp.workouts.get('mein-tag')!.archived, true)
  assert.equal(L.workoutsInWeekOrder(ixp).some(x => x.id === 'mein-tag'), false)
  assert.equal(ixp.catalog.weekplan.thu, undefined)
  assert.notEqual(L.recommendWorkout(ixp, [], '2026-10-15'), 'mein-tag')
  plan = L.withDay(plan, 'sun', undefined)
  assert.equal(plan.weekplan.sun, undefined)
  const groups = L.ladderChoices(ix, { current: {}, paused: [] }, ['pull-up'])
  assert.equal(groups.flatMap(g => g.items).some(x => x.pid === 'pull-up'), false)
  assert.deepEqual(groups.map(g => g.label).slice(0, 2), ['Ziehen', 'Drücken'])
})

test('Profil und Ziele: Standardwerte, höchstens fünf Ziele, Vorschläge, Fortschritt', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills
  const p = L.profileOf(ix, state)
  assert.deepEqual(p.goals, [])
  assert.deepEqual(p.days, ['mon', 'wed', 'sun'], 'Tage aus dem Wochenplan')
  assert.equal(L.profileOf(ix, { ...state, profile: { ...p, minutes: 60 } }).minutes, 60, 'gespeichertes Profil gilt')
  let q = L.withGoal(p, 'muscle-up', true)
  q = L.withGoal(L.withGoal(L.withGoal(q, 'l-sit', true), 'handstand', true), 'pistol', true)
  assert.deepEqual(q.goals, ['muscle-up', 'l-sit', 'handstand', 'pistol'], 'mehr als drei Ziele erlaubt')
  q = L.withGoal(L.withGoal(q, 'planche', true), 'front-lever', true)
  assert.equal(L.MAX_GOALS, 5)
  assert.deepEqual(q.goals, ['l-sit', 'handstand', 'pistol', 'planche', 'front-lever'], 'höchstens fünf, das älteste fällt raus')
  assert.deepEqual(L.withGoal(q, 'l-sit', false).goals, ['handstand', 'pistol', 'planche', 'front-lever'])
  const choices = L.skillChoices(ix, state, skills)
  assert.ok(choices.length >= 4)
  assert.ok(choices.every((c, i) => i === 0 || choices[i - 1].reached <= c.reached), 'erreichte am Ende')
  const mu = L.goalProgress(ix, state, [], skills.find((s: { id: string }) => s.id === 'muscle-up'))
  assert.ok(mu.share > 0 && mu.share < 1, 'Muscle-up: Stufe 2 von 3 in der Zug-Leiter')
  assert.ok(mu.pid)
})

test('Verletzung: neue Bereiche (Hüfte, Rücken, Sprunggelenk) sperren passende Übungen', () => {
  const meta = JSON.parse(readFileSync(new URL('../src/seed/exercise-meta.json', import.meta.url), 'utf8')).exercises
  const ankle = [{ id: 'x', kind: 'injury' as const, from: '2026-10-14', tendons: ['ankle' as const] }]
  assert.ok(L.phaseBlock(ankle, meta['pistol-squat']), 'Pistol belastet das Sprunggelenk')
  assert.equal(L.phaseBlock(ankle, meta['pull-up']), null, 'Klimmzug nicht')
  assert.match(L.phaseBlock([{ ...ankle[0], tendons: ['back'] }], meta['dragon-flag'])!, /Rücken/)
  assert.equal(Object.keys(L.TENDON_LABEL).length, 7)
})

test('Verletzung im Muskel: Bereiche aus dem Bewegungsmuster abgeleitet', () => {
  const meta = JSON.parse(readFileSync(new URL('../src/seed/exercise-meta.json', import.meta.url), 'utf8')).exercises
  assert.deepEqual(L.musclesOf('pull-up', meta['pull-up']).sort(), ['arms', 'upperBack'])
  assert.ok(L.musclesOf('dip', meta['dip']).includes('chest'), 'Dips belasten die Brust')
  assert.deepEqual(L.musclesOf('calf-raise-single-leg', meta['calf-raise-single-leg']), ['calf'])
  const chest = [{ id: 'x', kind: 'injury' as const, from: '2026-10-14', tendons: ['chest' as const] }]
  assert.match(L.phaseBlock(chest, meta['decline-push-up'], 'decline-push-up')!, /Brust/)
  assert.equal(L.phaseBlock(chest, meta['pistol-squat'], 'pistol-squat'), null, 'Beine nicht')
  // jede Übung hat mindestens einen Muskelbereich – sonst wäre sie bei Muskelverletzungen nie gesperrt
  for (const [id, m] of Object.entries(meta)) if (id !== 'scapula-shrug') assert.ok(L.musclesOf(id, m as never).length, id)
})

test('Training abbrechen: Stand vor dem Start zurück, sonst Einheit gelöscht', () => {
  const before = sess('2026-10-14', 'push', [['dip', [10]]])
  const after = L.withSet(before, { exercise: 'dip', progression: 'dip', set: 2, value: 9 })
  assert.deepEqual(L.discardedSession(after, before)!.sets, before.sets, 'frühere Sätze bleiben')
  assert.equal(L.discardedSession(after, undefined)!.deleted, true, 'ohne Vorstand gelöscht')
  assert.equal(L.discardedSession(undefined, undefined), undefined)
})

test('Challenges: Vorgabe, Bestwert (mehr bzw. schneller), Formatierung, Cardio getrennt', async () => {
  const { challenges } = JSON.parse(readFileSync(new URL('../src/seed/challenges.json', import.meta.url), 'utf8'))
  const amrap = challenges.find((c: { id: string }) => c.id === 'push-ups-2min'), timed = challenges.find((c: { id: string }) => c.id === '100-pull-ups')
  const hold = challenges.find((c: { id: string }) => c.id === 'dead-hang')
  assert.equal(L.fmtChallengeRule(amrap), 'So viele wie möglich in 2 min')
  const a1 = L.challengeAttempt(amrap, '2026-10-01', 40), a2 = L.challengeAttempt(amrap, '2026-10-08', 46)
  assert.equal(L.challengeBest(amrap, [a1, a2])!.value, 46, 'mehr ist besser')
  const t1 = L.challengeAttempt(timed, '2026-10-01', 600.4, { parts: [12, 10] }), t2 = L.challengeAttempt(timed, '2026-10-08', 540)
  assert.equal(L.challengeBest(timed, [t1, t2])!.value, 540, 'auf Zeit: schneller ist besser')
  assert.equal(t1.value, 600)
  assert.equal(L.fmtActivity(t1), '10:00')
  assert.equal(L.fmtActivity(a2), '46 Wdh.')
  assert.equal(L.fmtChallengeValue(hold, 75), '1:15')
  const run = { id: 'r', date: '2026-10-08', kind: 'run' as const, durationMin: 30 }
  assert.deepEqual(L.cardioOnly([a1, run]), [run])
  assert.equal(L.calendarMarks([], [a1]).cardio.size, 0, 'Challenge ist kein Cardio')
  assert.equal(L.challengeAttempts([a1, a2, t1], amrap.id)[0].date, '2026-10-08', 'neueste zuerst')
  const C = await import('../src/sync/convert.ts')
  assert.ok(C.isActivity(t1))
  assert.deepEqual(C.docToActivity({ ...C.activityToDoc(t1) }).parts, [12, 10], 'Teilsätze überstehen den Sync')
  assert.equal(C.isActivity({ ...a1, value: undefined }), false, 'Challenge ohne Ergebnis ungültig')
})

test('Eigene Challenges: anlegen, bereinigen, mit Vorlagen zusammenführen, löschen', async () => {
  const { challenges } = JSON.parse(readFileSync(new URL('../src/seed/challenges.json', import.meta.url), 'utf8'))
  let st = L.withChallenge(state, { name: '  50 Burpees  ', kind: 'fortime', unit: 'seconds', target: 50 })
  const mine = st.challenges![0]
  assert.equal(mine.name, '50 Burpees')
  assert.equal(mine.unit, 'reps', 'auf Zeit zählt Wiederholungen')
  assert.equal(mine.custom, true)
  assert.match(mine.id, /^my-50-burpees-/)
  assert.equal(L.allChallenges(challenges, st)[0].id, mine.id, 'eigene zuerst')
  st = L.withChallenge(st, { ...mine, target: 60 })
  assert.equal(st.challenges!.length, 1, 'gleiche ID ersetzt')
  assert.equal(st.challenges![0].target, 60)
  const C = await import('../src/sync/convert.ts')
  assert.ok(C.isState(st), 'eigene Challenge besteht die Sync-Prüfung')
  assert.equal(C.isState({ ...st, challenges: [{ ...mine, kind: 'amrap', seconds: 2 }] }), false, 'zu kurze Zeit ungültig')
  assert.deepEqual(C.docToState({ current: {}, paused: [], challenges: st.challenges }).challenges, st.challenges)
  assert.equal(L.withoutChallenge(st, mine.id).challenges!.length, 0)
})

test('Katalog-Ausbau: neue Stufen, Verweise per Übung, bestehende Nutzer behalten ihre Stufe', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills
  const steps = (pid: string) => ix.progressions.get(pid)!.steps.map(s => s.exercise)
  assert.deepEqual(steps('l-sit').slice(0, 3), ['tuck-l-sit', 'one-leg-l-sit', 'l-sit-floor'])
  assert.deepEqual(steps('ring-dip'), ['ring-support-hold', 'rto-support-hold', 'ring-dip', 'rto-dip'])
  assert.deepEqual(steps('row').slice(-2), ['tuck-front-lever-raise', 'ice-cream-maker'], 'angehängt')
  assert.equal(steps('planche-advanced')[0], 'tuck-planche-push-up')
  for (const pid of ['wrists', 'shoulder-prehab', 'hip-hinge', 'rollout', 'anti-rotation']) assert.ok(ix.progressions.has(pid), pid)
  // minStep zeigt weiter auf dieselbe Übung wie vor dem Einfügen
  const pre = (sid: string, pid: string) => skills.find((s: { id: string }) => s.id === sid).prerequisites.find((p: { progression: string }) => p.progression === pid).minStep
  assert.equal(steps('handstand')[pre('freestanding-hspu', 'handstand')], 'handstand-free')
  assert.equal(steps('handstand')[pre('handstand-push-up', 'handstand')], 'handstand-heel-pull')
  assert.equal(steps('l-sit')[pre('v-sit', 'l-sit')], 'l-sit-parallettes')
  assert.equal(steps('vertical-push')[pre('freestanding-hspu', 'vertical-push')], 'handstand-push-up-wall')
  // Platz 11–14: Einstiegsstufen vorn, Skill-Voraussetzungen zeigen weiter auf die freie Übung
  assert.deepEqual(steps('pull-up').slice(0, 3), ['pull-up-negative', 'band-pull-up', 'pull-up'])
  assert.deepEqual(steps('dip').slice(0, 3), ['bar-support-hold', 'dip-negative', 'dip'])
  assert.equal(steps('pull-up')[pre('muscle-up', 'pull-up')], 'pull-up-weighted')
  assert.equal(steps('dip')[pre('planche', 'dip')], 'dip-weighted')
  assert.equal(steps('pull-up')[pre('human-flag', 'pull-up')], 'pull-up')
  assert.equal(steps('horizontal-push')[pre('one-arm-push-up', 'horizontal-push')], 'ring-push-up')
  assert.equal(steps('dip')[pre('korean-dip', 'dip')], 'dip')
  assert.deepEqual(steps('pistol').at(-1), 'pistol-squat-weighted', 'Pistol-Skill bleibt bei derselben Endstufe')
  for (const pid of ['knees', 'korean-dip', 'side-lever']) assert.ok(ix.progressions.has(pid), pid)
  // ohne gewählte Stufe: bisher erste Stufe – bestehende Nutzer bleiben dort, eigene Wahl bleibt
  const st: UserState = { current: { 'l-sit': 'tuck-l-sit' }, paused: [] }
  const pinned = L.withStepPins(st)
  assert.equal(pinned.current['l-sit'], 'tuck-l-sit', 'eigene Wahl bleibt')
  assert.equal(pinned.current.handstand, 'handstand-wall')
  assert.equal(L.currentStep(ix, pinned, 'muscle-up-transition').exercise.id, 'muscle-up-band')
  assert.equal(L.currentStep(ix, pinned, 'planche-advanced').exercise.id, 'adv-tuck-planche')
  assert.equal(L.currentStep(ix, pinned, 'scapula').exercise.id, 'scapula-shrug')
  assert.equal(L.currentStep(ix, pinned, 'pull-up').exercise.id, 'pull-up')
  assert.equal(L.currentStep(ix, pinned, 'row').exercise.id, 'body-row')
  assert.equal(L.currentStep(ix, { current: {}, paused: [] }, 'pull-up').exercise.id, 'pull-up-negative', 'neue Nutzer starten ganz vorn')
  assert.equal(L.needsStepPins(pinned), false)
  for (const p of ix.progressions.values()) for (const s of p.steps) assert.ok(ix.exercises.has(s.exercise), s.exercise)
})

test('Runden-Blöcke: anlegen, Regeln, Ergebnis, Vergleich, Volumen', () => {
  const w = ix.workouts.get('pull')!
  const c = { id: 'c-cindy-1', name: ' Cindy ', mode: 'amrap' as const, minutes: 20, items: [{ exercise: 'pull-up', reps: 5 }, { exercise: 'push-up', reps: 10 }, { exercise: 'air-squat', reps: 15 }] }
  const w1 = L.withCircuit(w, c)
  assert.equal(w1.circuits![0].name, 'Cindy', 'Name getrimmt')
  assert.equal(L.withCircuit(w1, { ...c, minutes: 25 }).circuits!.length, 1, 'ersetzt statt doppelt')
  assert.equal(L.withoutCircuit(w1, c.id).circuits!.length, 0)
  assert.equal(L.fmtCircuitRule(c), 'Max. Runden · 20 min')
  assert.equal(L.fmtCircuitRule({ ...c, mode: 'rounds', rounds: 5 }), '5 Runden auf Zeit')
  assert.match(L.fmtCircuitItems(ix, c), /^5 .+ · 10 .+ · 15 /)
  const r = { id: c.id, rounds: 14, reps: 7 }
  assert.equal(L.fmtCircuitResult(c, r), '14 Runden + 7')
  assert.equal(L.fmtCircuitResult(c, { id: c.id, rounds: 1 }), '1 Runde')
  assert.equal(L.fmtCircuitResult({ mode: 'rounds' }, { id: c.id, rounds: 5, durationSec: 754 }), '12:34')
  assert.ok(L.circuitBetter(c, { id: c.id, rounds: 14, reps: 8 }, r))
  assert.ok(L.circuitBetter({ mode: 'rounds' }, { id: 'x', rounds: 5, durationSec: 600 }, { id: 'x', rounds: 5, durationSec: 700 }), 'schneller ist besser')
  assert.deepEqual(L.circuitVolume(c, r).map(x => x.reps), [75, 142, 210], 'volle Runden + 5 Klimmzüge + 2 Liegestütze')
  const s = L.withCircuitResult(L.emptySession('2026-10-14', 'pull'), r)
  assert.ok(L.isTrained(s), 'nur Runden zählt als Training')
  assert.deepEqual(L.lastCircuitResult([s], c.id, '2026-10-15'), { date: '2026-10-14', r })
  assert.equal(L.lastCircuitResult([s], c.id, '2026-10-14'), null, 'nur frühere Tage')
})

test('Schnellauswahl Workouts: heutiges zuerst, dann zuletzt trainierte, höchstens n', () => {
  const ss = [sess('2026-10-01', 'legs', [['pistol-squat', [5]]]), sess('2026-10-05', 'pull', [['pull-up', [8]]])]
  assert.deepEqual(L.recentWorkouts(ix, ss, 'push').map(w => w.id), ['push', 'pull', 'legs'])
  assert.deepEqual(L.recentWorkouts(ix, ss, 'push', 2).map(w => w.id), ['push', 'pull'])
})

test('Kann ich schon: Ziel-Leitern auf die letzte Stufe, Skill erreicht', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills
  const wd = skills.find((s: { id: string }) => s.id === 'weighted-dip')
  const next = L.withSkillReached(ix, state, wd)
  for (const pid of wd.targets) assert.equal(L.currentStep(ix, next, pid).next, undefined, `${pid} auf letzter Stufe`)
  assert.equal(L.skillChoices(ix, next, skills).find(c => c.skill === 'weighted-dip')!.reached, true)
  assert.equal(next.current['muscle-up-pull'], state.current['muscle-up-pull'], 'andere Leitern unverändert')
})

test('Zielvorschläge: ohne Ziele, Erreichtes und Mittrainiertes, mit konkreter Begründung', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills
  const withMu: UserState = { ...state, profile: { ...L.profileOf(ix, state), goals: ['muscle-up'] } }
  const ideas = L.goalIdeas(ix, withMu, skills)
  assert.equal(ideas.length, 3)
  assert.ok(!ideas.some(x => x.skill === 'muscle-up'), 'gewähltes Ziel nicht vorgeschlagen')
  const choices = L.skillChoices(ix, withMu, skills)
  const inMu = choices.filter(c => c.partOf.includes('muscle-up')).map(c => c.skill)
  assert.ok(!ideas.some(x => inMu.includes(x.skill)), 'was der Muscle-up mittrainiert, fehlt')
  const order = { next: 0, work: 1, long: 2 }
  assert.ok(ideas.every((x, i) => i === 0 || order[ideas[i - 1].tier] <= order[x.tier]), 'realistischste zuerst')
  assert.ok(ideas.every(x => x.reason.length > 0))
  // Begründung: begonnene Leiter → Stand, fehlende Voraussetzung → was fehlt
  const mu = choices.find(c => c.skill === 'muscle-up')!
  assert.match(L.goalReason(ix, withMu, skills, mu), mu.missing.length ? new RegExp(mu.missing[0]) : /Stufe 2\/3/)
})

test('Planvorschlag: Generator → Nutzerplan, Diff, gleicher Plan = kein Vorschlag', async () => {
  const { generatePlan } = await import('../src/domain/generator.ts')
  const json = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))
  const skills = json('skills.json').skills, splits = json('splits.json').splits, meta = json('exercise-meta.json').exercises
  assert.equal(L.generatorInput(ix, state, skills, splits), null, 'ohne Ziele kein Vorschlag')
  const user = { ...state, profile: { goals: ['muscle-up', 'l-sit'], equipment: ['bar', 'rings', 'parallettes', 'band'], days: ['sun', 'mon', 'wed'], minutes: 90 } } as typeof state
  const input = L.generatorInput(ix, user, skills, splits)!
  assert.equal(input.split, 'full-3', 'Muscle-up + L-Sit (Zug + Rumpf) → Ganzkörper ×3')
  assert.ok(input.equipment.includes('floor') && input.equipment.includes('wall'))
  const g = generatePlan({ catalog, meta, skills, splits }, input)
  const base = L.planFromCatalog(catalog)
  base.workouts.push({ ...L.newWorkout(ix, 'Eigen', []), id: 'eigen' })
  const plan = L.planFromGenerated(ix, base, g, input)
  assert.deepEqual(Object.keys(plan.weekplan).sort(), ['mon', 'sun', 'wed'])
  assert.ok(Object.values(plan.weekplan).every(id => id!.startsWith('auto-')))
  assert.equal(plan.source, 'generated')
  assert.ok(plan.workouts.filter(w => w.id.startsWith('auto-')).every(w => w.warmup.length > 0), 'Warm-up aus dem Katalog übernommen')
  const autos = plan.workouts.filter(w => w.id.startsWith('auto-'))
  assert.ok(new Set(autos.map(w => w.warmup[0].id)).size > 1, 'Ganzkörper-Tage bekommen nicht alle dasselbe Warm-up')
  // Pull / Push / Lower: jeder Tag das Warm-up/Cool-down seines Katalog-Gegenstücks (früher gewann „Lower“ auch Pull)
  const pplInput = { ...input, split: 'ppl-3' }
  const ppl = L.planFromGenerated(ix, L.planFromCatalog(catalog), generatePlan({ catalog, meta, skills, splits }, pplInput), pplInput)
  const twin: Record<string, string> = { Pull: 'pull', Push: 'push', Lower: 'legs' }
  for (const w of ppl.workouts.filter(x => x.id.startsWith('auto-'))) {
    assert.deepEqual(w.warmup, ix.workouts.get(twin[w.name])!.warmup, `${w.name}: Warm-up`)
    assert.deepEqual(w.cooldown, ix.workouts.get(twin[w.name])!.cooldown, `${w.name}: Cool-down`)
  }
  // einmalige Korrektur alter erzeugter Pläne: nur Routinen, Übungen bleiben; korrekter Plan bleibt dasselbe Objekt
  const legs = ix.workouts.get('legs')!
  const old = { ...ppl, workouts: ppl.workouts.map(w => (w.id.startsWith('auto-') ? { ...w, warmup: legs.warmup, cooldown: legs.cooldown } : w)) }
  const fixed = L.withMatchedRoutines(ix, old)
  assert.deepEqual(fixed, ppl, 'alte Routinen neu zugeordnet, sonst nichts geändert')
  assert.equal(L.withMatchedRoutines(ix, ppl), ppl, 'stimmt schon → unverändert')
  assert.equal(L.withMatchedRoutines(ix, { ...old, source: 'custom' }).workouts, old.workouts, 'nur erzeugte Pläne')
  assert.ok(plan.workouts.find(w => w.id === 'pull')!.archived, 'alte Workouts bleiben als gelöscht (Verlauf)')
  assert.equal(plan.workouts.find(w => w.id === 'eigen')!.archived, undefined, 'eigene bleiben aktiv')
  assert.equal(L.samePlan(ix, plan), false)
  const diff = L.planDiff(ix, user, plan)
  assert.deepEqual(diff.map(d => d.day), ['mon', 'wed', 'sun'])
  assert.ok(diff.some(d => d.changes.some(c => c.kind === 'neu')) && diff.some(d => d.changes.some(c => c.kind === 'raus')))
  const after = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  assert.equal(L.samePlan(after, L.planFromGenerated(after, plan, g, input)), true, 'nach Übernahme kein neuer Vorschlag')
  // Wochenvorschau je Split-Vorlage: dieselbe Zuordnung Tag → Thema wie der Generator
  for (const split of splits.filter((x: { themes: unknown[] }) => x.themes.length === 3)) {
    const week = L.splitWeek(ix, user, skills, split, meta)
    const gen = generatePlan({ catalog, meta, skills, splits }, { ...input, split: split.id })
    assert.deepEqual(week.map(w => [w.day, w.theme.name]), gen.days.map(d => [d.day, d.theme]), `Vorschau ${split.id} = Generator`)
  }
  assert.deepEqual(L.splitWeek(ix, user, skills, splits.find((x: { id: string }) => x.id === 'ul-2'), meta), [], 'falsche Zahl Tage → leer')
})

test('Phasen: Verletzung/Equipment lassen Übungen ruhen, Pause hält die Serie, Wiedereinstieg leichter', () => {
  const meta = JSON.parse(readFileSync(new URL('../src/seed/exercise-meta.json', import.meta.url), 'utf8')).exercises
  const inj = L.newPhase('injury', '2026-10-14', null, { tendons: ['shoulder'] })
  assert.equal(inj.to, undefined)
  let user = L.withPhase(state, inj)
  assert.equal(L.activePhases(user, '2026-10-13').length, 0)
  assert.equal(L.activePhases(user, '2026-12-01').length, 1, 'bis auf Weiteres')
  const push = L.workoutSlots(ix, 'push', user, undefined, [], '2026-10-15', { meta })
  assert.ok(push.some(s => s.blockedBy?.startsWith('Verletzung') && s.state === 'paused'), 'Schulter-Übungen ruhen')
  assert.ok(push.some(s => !s.blockedBy), 'andere bleiben')
  assert.equal(L.workoutSlots(ix, 'push', user, undefined, [], '2026-10-15').some(s => s.blockedBy), false, 'ohne Metadaten keine Sperre')
  user = L.withPhaseEnded(user, inj.id, '2026-10-20')
  assert.equal(user.phases![0].to, '2026-10-19')
  assert.equal(L.withPhaseEnded(user, inj.id, '2026-10-14').phases!.length, 0, 'am Starttag beendet = weg')
  const eq = L.withPhase(state, L.newPhase('equipment', '2026-10-14', 7, { equipment: [] }))
  assert.ok(L.workoutSlots(ix, 'pull', eq, undefined, [], '2026-10-15', { meta }).some(s => s.blockedBy === 'Gerät fehlt'))
  // Pause: Serie bleibt, danach eine Woche ein Satz weniger
  const pause = L.withPhase(state, L.newPhase('pause', '2026-10-05', 14))
  assert.equal(pause.phases![0].to, '2026-10-18')
  assert.equal(L.restingPhase(pause, '2026-10-10')!.kind, 'pause')
  const trained = (date: string) => ({ ...L.emptySession(date, 'pull'), durationSec: 3600 })
  const sessions = [trained('2026-09-21'), trained('2026-09-28'), trained('2026-10-20')]
  assert.equal(L.streakWeeks(sessions, '2026-10-21'), 1, 'ohne Pause gerissen')
  assert.equal(L.streakWeeks(sessions, '2026-10-21', pause.phases), 3, 'Pausenwochen halten die Serie')
  assert.equal(L.reentry(pause, '2026-10-20'), true)
  assert.equal(L.reentry(pause, '2026-10-26'), false)
  const normal = L.workoutSlots(ix, 'pull', state, undefined, [], '2026-10-20')
  const light = L.workoutSlots(ix, 'pull', pause, undefined, [], '2026-10-20')
  assert.ok(light.every((s, i) => s.planned === Math.max(2, normal[i].planned - 1)))
})

test('Phasen: Ersatzübung mit gleichem Muster; Split aus dem Profil', () => {
  const json = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))
  const meta = json('exercise-meta.json').exercises
  const user = L.withPhase(state, L.newPhase('injury', '2026-10-14', null, { tendons: ['wrist'] }))
  const slots = L.workoutSlots(ix, 'push', user, undefined, [], '2026-10-15', { meta })
  const blocked = slots.filter(s => s.blockedBy)
  const subs = slots.filter(s => s.substituteFor)
  assert.ok(blocked.length > 0)
  for (const sub of subs) {
    const i = slots.indexOf(sub)
    assert.equal(slots[i - 1].step.exercise.name, sub.substituteFor, 'Ersatz direkt hinter der ruhenden Übung')
    assert.equal(sub.blockedBy, undefined, 'Ersatz belastet das Gelenk nicht')
    assert.equal(meta[sub.step.exercise.id].pattern, meta[slots[i - 1].step.exercise.id].pattern)
  }
  assert.equal(new Set(slots.map(s => s.pid)).size, slots.length, 'keine Leiter doppelt')
  // Split: gewählte Vorlage gilt, solange sie zur Zahl der Tage passt
  const skills = json('skills.json').skills, splits = json('splits.json').splits
  const prof = { goals: ['muscle-up', 'l-sit'], equipment: ['bar'], days: ['sun', 'mon', 'wed'], minutes: 90 }
  const withSplit = (split?: string) => L.generatorInput(ix, { ...state, profile: { ...prof, split } } as typeof state, skills, splits)!.split
  assert.equal(withSplit(), 'full-3')
  assert.equal(withSplit('ppl-3'), 'ppl-3')
  assert.equal(withSplit('ul-4'), 'full-3', 'passt nicht zu drei Tagen → automatisch')
})

test('Einstufung: nur höher, nie zurück; übernehmen setzt die Stufe', async () => {
  const { placement } = await import('../src/domain/assessment.ts')
  const data = JSON.parse(readFileSync(new URL('../src/seed/assessment.json', import.meta.url), 'utf8'))
  const placed = placement(data, catalog, { 'pull-ups': 16, dips: 0 })
  const changes = L.placementChanges(ix, state, placed)
  assert.ok(changes.some(c => c.pid === 'pull-up' && c.to === 3), '16 Klimmzüge → mit Gewicht')
  assert.ok(changes.every(c => c.to > c.from), 'nie zurück')
  assert.equal(changes.some(c => c.pid === 'muscle-up-pull'), true, 'Muscle-up-Zug: 16 Klimmzüge → Stufe 3')
  const next = L.withPlacement(ix, state, changes)
  assert.equal(L.currentStep(ix, next, 'pull-up').exercise.id, 'pull-up-weighted')
  assert.deepEqual(L.placementChanges(ix, next, placed), [], 'danach nichts mehr zu tun')
})

test('Vorlagen: Plan auf deine Trainingstage, Workout als eigene Kopie', () => {
  const templates = JSON.parse(readFileSync(new URL('../src/seed/templates.json', import.meta.url), 'utf8')).templates
  const pids = new Set(catalog.progressions.map(p => p.id))
  for (const tp of templates) for (const w of tp.workouts) for (const s of w.slots) assert.ok(pids.has(s.progression), `${tp.id}: ${s.progression}`)
  const beg = templates.find((x: { id: string }) => x.id === 'beginner-full-3')
  const base = L.planFromCatalog(catalog)
  const onTpl = L.planFromTemplate(ix, base, beg)
  assert.deepEqual(Object.keys(onTpl.weekplan).sort(), ['fri', 'mon', 'wed'], 'ohne passende Tage: Tage der Vorlage')
  const onMine = L.planFromTemplate(ix, base, beg, ['tue', 'thu', 'sat'])
  assert.deepEqual(onMine.weekplan, { tue: 'beginner-full-3-a', thu: 'beginner-full-3-b', sat: 'beginner-full-3-c' }, 'auf deinen Tagen, in Reihenfolge')
  assert.ok(onMine.workouts.find(w => w.id === 'pull')!.archived, 'alte Workouts bleiben für den Verlauf')
  assert.equal(L.samePlan(L.indexCatalog(L.effectiveCatalog(catalog, onMine)), onMine), true)
  const fin = templates.find((x: { id: string }) => x.id === 'core-finisher')
  const w = L.workoutFromTemplate(ix, fin)
  assert.equal(w.custom, true)
  assert.equal(w.id, 'core-finisher')
  assert.equal(w.slots.length, fin.workouts[0].slots.length)
})

test('Feste Übung im Workout: andere Stufe als die eigene, wächst nicht mit, schaltet nicht frei', () => {
  const w = ix.workouts.get('push')!
  const fixed = L.withSlotExercise(ix, w, 'horizontal-push', 'push-up')
  const sl = fixed.slots.find(s => s.progression === 'horizontal-push')!
  assert.equal(sl.exercise, 'push-up')
  const st = L.slotStep(ix, { current: { 'horizontal-push': 'ring-push-up' }, paused: [] }, sl)
  assert.equal(st.exercise.id, 'push-up'); assert.equal(st.fixed, true)
  assert.equal(L.slotStep(ix, state, { progression: 'horizontal-push', exercise: 'gibt-es-nicht' }).fixed, undefined, 'unbekannte Übung → mitwachsend')
  assert.equal(L.withSlotExercise(ix, fixed, 'horizontal-push', undefined).slots.find(s => s.progression === 'horizontal-push')!.exercise, undefined)
})

test('Zusammenfassung: Wiederholungen aus Runden-Blöcken zählen mit', () => {
  const c = { id: 'c-cindy', name: 'Runden', mode: 'amrap' as const, minutes: 20, items: [{ exercise: 'pull-up', reps: 5 }, { exercise: 'push-up', reps: 10 }, { exercise: 'air-squat', reps: 15 }] }
  const w = L.withCircuit({ ...ix.workouts.get('pull')!, slots: [] }, c)
  const ix2 = { ...ix, workouts: new Map(ix.workouts).set(w.id, w) }
  const s = L.withCircuitResult(L.emptySession('2026-10-15', w.id), { id: c.id, rounds: 5 })
  assert.equal(L.sessionSummary(ix2, [s], s).reps, 150, '5 Runden × 30')
  assert.deepEqual(L.withoutCircuitResult(s, c.id).circuits, [])
})

test('mehrere Einheiten desselben Workouts am Tag: -2, -3 …, gelöschte zählen nicht', () => {
  const a = L.emptySession('2026-10-15', 'pull')
  assert.equal(L.sessionId('2026-10-15', 'pull', 2), '2026-10-15-pull-2')
  assert.deepEqual(L.latestSessionId([], '2026-10-15', 'pull'), { id: '2026-10-15-pull', n: 1 })
  const b = { ...a, id: L.sessionId('2026-10-15', 'pull', 2) }
  assert.deepEqual(L.latestSessionId([a, b], '2026-10-15', 'pull'), { id: '2026-10-15-pull-2', n: 2 })
  assert.deepEqual(L.latestSessionId(new Map([[a.id, a], [b.id, { ...b, deleted: true }]]), '2026-10-15', 'pull'), { id: '2026-10-15-pull', n: 1 })
})

test('Löschen/Verwerfen einer zweiten Einheit am Tag trifft genau diese, nicht die erste', () => {
  const second = { ...L.emptySession('2026-10-15', 'cindy'), id: L.sessionId('2026-10-15', 'cindy', 2), sets: [] }
  assert.equal(L.deletedSession(second).id, '2026-10-15-cindy-2')
  assert.equal(L.discardedSession(second, undefined)?.id, '2026-10-15-cindy-2')
})

test('Leiter-Suche: findet Übungen auch in Ergänzungs-Leitern, ohne Umlaute/Groß-Klein', () => {
  const ix = L.indexCatalog(catalog)
  const user = { current: {}, paused: [] } as unknown as Parameters<typeof L.searchLadders>[1]
  const hits = L.searchLadders(ix, user, 'bulgarian')
  assert.ok(hits.some(h => /bulgarian/i.test(h.exercise.name)), 'Bulgarian Split Squat gefunden')
  assert.ok(L.searchLadders(ix, user, 'KLIMMZUGE').length > 0 || L.searchLadders(ix, user, 'klimmzüge').length > 0)
  assert.deepEqual(L.searchLadders(ix, user, '   '), [])
})

test('Skill-Bild: eigene Übung, sonst gleichnamige Stufe, sonst letzte Stufe der ersten Ziel-Leiter', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills as import('../src/domain/model.ts').Skill[]
  const show = (id: string, has?: (x: string) => boolean) => L.skillShowcase(ix, skills.find(s => s.id === id)!, has)?.id
  assert.equal(show('muscle-up'), 'muscle-up')                  // gleiche ID
  assert.equal(show('l-sit'), 'l-sit-parallettes')              // „L-Sit (Parallettes)“, nicht die V-Sit-Anbahnung danach
  assert.equal(show('pistol'), 'pistol-squat')                  // „Pistol-Squat (frei)“
  assert.equal(show('handstand'), 'handstand-free')             // „Handstand Kick-ups“ zählt nicht als gleichnamig
  assert.equal(show('weighted-dip'), 'dip-weighted')            // letzte Stufe
  assert.equal(show('muscle-up', x => x !== 'muscle-up'), 'chest-to-bar-pull-up') // ohne Bild: Stufe davor mit Bild
})

test('Zusatzgewicht: weniger Wiederholungen mit Gewicht können mehr sein', () => {
  const set = (value: number, weightKg?: number) => ({ exercise: 'pull-up', progression: 'pull-up', set: 1, value, ...(weightKg ? { weightKg } : {}) })
  assert.equal(L.setScore(set(10), 'reps', 80), 10, 'ohne Gewicht zählt die Zahl')
  assert.ok(L.setScore(set(8, 10), 'reps', 80) > 10)
  assert.ok(L.setScore(set(3, 5), 'reps', 80) < 10, 'ein bisschen Gewicht macht drei nicht zu zehn')
  assert.equal(L.setScore(set(30, 8), 'seconds', 80), 33)
  // schwerere Person: dasselbe Gewicht zählt weniger
  assert.ok(L.setScore(set(8, 10), 'reps', 100) < L.setScore(set(8, 10), 'reps', 60))
})

test('Notizen: auch von früheren Einheiten, neueste zuerst, ohne Wiederholungen', () => {
  const s = (date: string, note?: string, whole?: string) => {
    const x = sess(date, 'pull', [['pull-up', [5, 5]]])
    return { ...x, ...(whole ? { note: whole } : {}), sets: x.sets.map((y, i) => (i === 1 && note ? { ...y, note } : y)) }
  }
  const all = [s('2026-09-01', 'dünneres Band'), s('2026-09-08', 'Schulter zwickt'), s('2026-09-15', 'Dünneres Band '), s('2026-09-22', undefined, 'müde')]
  assert.deepEqual(L.pastNotes(all, 'pull-up', '2026-09-29'), [
    { date: '2026-09-22', note: 'müde' }, { date: '2026-09-15', set: 2, note: 'Dünneres Band ' }, { date: '2026-09-08', set: 2, note: 'Schulter zwickt' }])
  assert.deepEqual(L.pastNotes(all, 'dip', '2026-09-29'), [])
  assert.deepEqual(L.pastNotes(all, 'pull-up', '2027-03-01'), [], 'nach Monaten nicht mehr')
})

test('Vorgabe des Coachs belegt vor, bis heute ein Satz steht', () => {
  const ex = ix.exercises.get('pull-up')!, t = ix.progressions.get('pull-up')!.steps[0].target
  const set = (n: number, value: number, weightKg?: number) => ({ exercise: 'pull-up', progression: 'x', set: n, value, ...(weightKg ? { weightKg } : {}) })
  const goal = { exercise: 'pull-up', value: 6, weightKg: 7.5 }
  assert.deepEqual(L.prefill([], [set(1, 9)], 1, t, ex, goal), { value: 6, weightKg: 7.5 })
  assert.deepEqual(L.prefill([set(1, 5, 5)], [set(2, 9)], 2, t, ex, goal), { value: 5, weightKg: 5 })
  assert.deepEqual(L.prefill([set(1, 5, 5)], [], 1, t, ex, goal), { value: 5, weightKg: 5 }, 'eigener Satz bleibt')
})

test('Tages-Zustände: trainiert, geplant, verpasst, leer; laufende Einheit zählt erst mit Fertig', () => {
  // Plan: So pull, Mo legs, Mi push. Erste Einheit Mo 05.10.
  const sessions = [sess('2026-10-05', 'legs', [['pistol-squat-assisted', [6]]]), sess('2026-10-13', 'push', [['dip', [8]]])]
  const days = ['2026-09-28', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-13', '2026-10-14', '2026-10-18']
  const st = L.dayStates(ix, sessions, [{ id: 'a', date: '2026-10-06', kind: 'run' }], days, '2026-10-13')
  assert.deepEqual(st.map(d => d.state), ['empty', 'empty', 'trained', 'empty', 'missed', 'trained', 'planned', 'planned'],
    'vor der ersten Einheit nichts verpasst; Di frei; Mi 07. verpasst; heute trainiert; Mi/So geplant')
  assert.ok(st[3].cardio && !st[2].cardio)
  assert.ok(st[5].today && !st[4].today)
  const running = L.dayStates(ix, sessions, [], ['2026-10-13'], '2026-10-13', { running: sessions[1].id })
  assert.equal(running[0].state, 'empty', 'laufendes Training füllt den Tag noch nicht (Di ist kein Plantag)')
  const paused = L.dayStates(ix, sessions, [], ['2026-10-07'], '2026-10-13', { phases: [{ id: 'p', kind: 'vacation', from: '2026-10-06', to: '2026-10-08' }] })
  assert.equal(paused[0].state, 'empty', 'im Urlaub wird nichts verpasst')
  const week = L.weekStrip(ix, sessions, [], '2026-10-13')
  assert.deepEqual(week.map(d => d.state), ['missed', 'trained', 'planned', 'empty', 'empty', 'empty', 'planned'])
})

test('Stufen-Segmente: x von 2 Einheiten, Noch 1× bis Stufe n, frei', () => {
  const step = L.currentStep(ix, state, 'muscle-up-pull')   // Chest-to-Bar, Stufe 2/3, 5 × 3, Schwelle 5
  const cb = (d: string, v: number[]) => sess(d, 'pull', [['chest-to-bar-pull-up', v]])
  const none = L.stageStatus([], step)
  assert.equal(none.label, 'Stufe 2/3')
  assert.equal(none.detail, '0 von 2 Einheiten')
  assert.ok(!none.accent && !none.oneMore && !none.ready)
  const one = L.stageStatus([cb('2026-10-01', [3, 3, 3, 3, 3]), cb('2026-10-04', [5, 5, 5, 5, 5])], step)
  assert.equal(one.detail, 'Noch 1× bis Stufe 3')
  assert.ok(one.oneMore && one.accent && one.done === 1)
  const failed = L.stageStatus([cb('2026-10-01', [5, 5, 5, 5, 5]), cb('2026-10-04', [5, 5, 5, 5, 4])], step)
  assert.equal(failed.detail, '0 von 2 Einheiten', 'letzte Einheit nicht in allen Sätzen erfüllt')
  const ready = L.stageStatus([cb('2026-10-01', [5, 5, 5, 5, 5]), cb('2026-10-04', [6, 5, 5, 5, 5])], step)
  assert.ok(ready.ready && ready.accent)
  assert.equal(ready.detail, 'Stufe 3 frei')
  const last = L.stageStatus([], L.currentStep(ix, { current: { 'muscle-up-pull': 'muscle-up' }, paused: [] }, 'muscle-up-pull'))
  assert.equal(last.detail, null, 'letzte Stufe: kein Satz')
  assert.equal(last.label, 'Stufe 3/3')
  assert.equal(L.unlockRule(step.exercise, step.target), 'Schaffe in 2 Einheiten hintereinander alle Sätze mit mindestens 5 Wdh.')
})

test('Formate: Dauer ohne Sekunden, Zahl mit Einheit, Datum als Eyebrow und Spalte', () => {
  assert.equal(L.fmtSpan(36 * 60), '36 min')
  assert.equal(L.fmtSpan(87 * 60 + 20), '1 h 27 min')
  assert.equal(L.fmtSpan(7200), '2 h')
  assert.equal(L.fmtSpan(20), '1 min', 'kurze Einheit nie 0 min')
  assert.equal(L.fmtSpan(0), '0 min')
  assert.equal(L.fmtAmount(5, 'reps'), '5 Wdh.')
  assert.equal(L.fmtAmount(10, 'seconds', { signed: true }), '+10 s')
  assert.equal(L.fmtAmount(-2, 'reps', { signed: true }), '−2 Wdh.')
  assert.equal(L.fmtAmount(7.5, 'kg'), '7,5 kg')
  assert.equal(L.fmtAmount(5.5, 'km'), '5,5 km')
  assert.equal(L.fmtLongDate('2026-12-21'), 'Montag, 21. Dezember')
  assert.deepEqual(L.fmtDayColumn('2026-12-16'), { weekday: 'Mi', day: '16' })
  assert.deepEqual(L.REP_RANGES.map(r => r.title), ['0', '1–3', '4–7', '8–12', '13+'])
  assert.deepEqual([0, 3, 4, 12, 30].map(L.repRangeOf), ['0', '1-3', '4-7', '8-12', '13+'])
})

/* ── Training-Screens (Umbau nach den Entwürfen) ── */

test('Ziel in Teilen: „3 × 4–6“, Einheit, je Seite, Ziel je Satz', () => {
  const reps = { unit: 'reps' as const, perSide: false }
  const p = L.targetParts({ label: '4 × 4–6 / Seite', sets: 4, min: 4, max: 6, restSec: 120, unlockAt: 6 }, reps, 3)
  assert.deepEqual([p.main, p.unit, p.perSide, p.perSet, p.full], ['3 × 4–6', 'Wdh.', true, '4–6 Wdh.', '3 × 4–6 Wdh. je Seite'])
  const s = L.targetParts({ label: '3 × 8–15 s', sets: 3, min: 8, max: 15, restSec: 90, unlockAt: 15 }, { unit: 'seconds', perSide: false })
  assert.deepEqual([s.main, s.perSet, s.perSide], ['3 × 8–15', '8–15 s', false])
  assert.equal(L.fmtSetValues([1, 2, 3].map(i => ({ exercise: 'x', progression: 'x', set: i, value: 50 + i })), { unit: 'seconds' }), '51 · 52 · 53 s')
  assert.equal(L.fmtSetValues([{ exercise: 'x', progression: 'x', set: 1, value: 8, weightKg: 10 }], { unit: 'reps' }), '8 +10 kg')
  const t = { label: '3 × 4–6', sets: 3, min: 4, max: 6, restSec: 120, unlockAt: 6 }
  assert.deepEqual([3, 4, 6, 7].map(v => L.setReach(v, t)), ['below', 'in', 'top', 'top'])
})

test('Abstand in Worten und nächster Plantag', () => {
  assert.deepEqual(['2026-12-21', '2026-12-20', '2026-12-16', '2026-12-07', '2026-10-01'].map(d => L.fmtAgo(d, '2026-12-21')),
    ['heute', 'gestern', 'vor 5 Tagen', 'vor 2 Wochen', 'vor 3 Monaten'])
  const n = L.nextPlanned(ix, '2026-12-21')!   // Mo → Mi push
  assert.deepEqual([n.date, n.workout.id], ['2026-12-23', 'push'])
})

test('Workout tauschen: Label, Plantag, letzte Einheit, Übungszahl', () => {
  const hist = [sess('2026-12-20', 'pull', [['pull-up', [5]]]), sess('2026-12-07', 'legs', [['pistol-squat-assisted', [5]]])]
  const opts = L.swapOptions(ix, hist, '2026-12-21')   // Montag: legs geplant
  const by = (id: string) => opts.find(o => o.workout.id === id)!
  assert.equal(by('legs').tag, 'today')
  assert.equal(by('push').planned, '2026-12-23')
  assert.equal(by('pull').last, '2026-12-20')
  assert.equal(by('push').last, null)
  assert.ok(by('legs').exercises > 0)
  const free = L.swapOptions(ix, hist, '2026-12-22')   // Dienstag frei → längste Pause
  assert.equal(free.find(o => o.tag === 'longest')?.workout.id, 'push')
  assert.ok(!free.some(o => o.tag === 'today'))
})

test('Verletzung: Bereiche nach Körperregion, Live-Vorschau der ruhenden Übungen', () => {
  assert.equal(L.AREA_GROUPS.flatMap(g => g.areas).length, 13, 'alle Gelenke und Muskelbereiche genau einmal')
  const meta = JSON.parse(readFileSync(new URL('../src/seed/exercise-meta.json', import.meta.url), 'utf8')).exercises
  const knee = L.phaseImpact(ix, state, meta, L.newPhase('injury', '2026-12-21', 14, { tendons: ['knee'] }))
  const none = L.phaseImpact(ix, state, meta, L.newPhase('injury', '2026-12-21', 14, { tendons: [] }))
  assert.ok(knee.total > 10 && knee.resting > 0 && knee.resting < knee.total)
  assert.equal(none.resting, 0)
  assert.equal(none.total, knee.total)
})

test('Übungsliste in Blöcken: Skill zuerst, durchnummeriert', () => {
  const slots = L.workoutSlots(ix, 'legs', state, undefined, [], '2026-12-21')
  const groups = L.slotGroups(ix, slots)
  assert.equal(groups[0].id, 'skill')
  assert.deepEqual(groups.flatMap(g => g.items.map(x => x.n)), slots.map((_, i) => i + 1))
  assert.equal(new Set(groups.map(g => g.id)).size, groups.length)
})

test('Zusammenfassung: Stufen-Bewegung, Haltezeit, Fazit', () => {
  const cb = (d: string, v: number[], w = 'pull') => ({ ...sess(d, w, [['chest-to-bar-pull-up', v]]), sets: v.map((value, i) => ({ exercise: 'chest-to-bar-pull-up', progression: 'muscle-up-pull', set: i + 1, value })) })
  const a = cb('2026-12-13', [5, 5, 5, 5, 5]), b = cb('2026-12-20', [6, 5, 5, 5, 5])
  const moves = L.sessionStages(ix, [a, b], b)
  assert.equal(moves.length, 1)
  assert.ok(moves[0].unlocked && moves[0].after.ready && moves[0].step.next?.id === 'muscle-up')
  assert.equal(L.sessionStages(ix, [cb('2026-12-13', [3, 3, 3, 3, 3]), cb('2026-12-20', [3, 3, 3, 3, 3])], cb('2026-12-20', [3, 3, 3, 3, 3])).length, 0, 'nichts bewegt')
  const h1 = sess('2026-12-13', 'pull', [['dead-hang', [40, 40]]]), h2 = sess('2026-12-20', 'pull', [['dead-hang', [50, 40]], ['pull-up', [5]]])
  assert.deepEqual(L.holdTotals(ix, [h1, h2], h2), { sec: 90, delta: 10 })
  const sum = L.sessionSummary(ix, [a, b], b)
  const v = L.summaryVerdict(sum, moves)
  assert.ok(v.strong)
  assert.equal(v.line, '1 neuer Bestwert, 1 von 1 Übungen gesteigert.')
  const flat = L.summaryVerdict(L.sessionSummary(ix, [cb('2026-12-13', [5, 5]), cb('2026-12-20', [4, 5])], cb('2026-12-20', [4, 5])))
  assert.ok(!flat.strong)
  assert.equal(flat.others.length, 1)
})

test('Notiz der letzten Einheit eines Workouts', () => {
  const s1 = { ...sess('2026-12-14', 'legs', [['pistol-squat-assisted', [5]]]), note: 'Knie links gezwickt' }
  assert.deepEqual(L.lastWorkoutNote([s1], 'legs', '2026-12-21'), { date: '2026-12-14', note: 'Knie links gezwickt' })
  assert.equal(L.lastWorkoutNote([s1], 'push', '2026-12-21'), null)
})

test('Technik-Texte: Fehler als Liste, leichter/schwerer getrennt', () => {
  const p = L.techniqueParts({ faults: 'Hohlkreuz · Schultern hoch', scaling: 'Leichter: Tuck Front Lever. Schwerer: ein Bein strecken.' })
  assert.deepEqual(p, { faults: ['Hohlkreuz', 'Schultern hoch'], easier: 'Tuck Front Lever.', harder: 'ein Bein strecken.', scaling: null })
  assert.equal(L.techniqueParts({ faults: '', scaling: 'Mit Band.' }).scaling, 'Mit Band.')
  assert.deepEqual(L.techniqueParts({ faults: 'Eins', scaling: '' }), { faults: ['Eins'], easier: null, harder: null, scaling: null })
})

test('Skills & Log: Wochenkopf, Abstand, beste Einheit, freigeschaltete Stufe, Plantage', () => {
  assert.equal(L.fmtWeekRange('2026-12-14'), '14.–20. Dez.')
  assert.equal(L.fmtWeekRange('2026-11-30'), '30. Nov. – 6. Dez.')
  assert.equal(L.fmtAgo('2026-12-21', '2026-12-21'), 'heute')
  assert.equal(L.fmtAgo('2026-12-20', '2026-12-21'), 'gestern')
  assert.equal(L.fmtAgo('2026-12-15', '2026-12-21'), 'vor 6 Tagen')
  assert.equal(L.fmtAgo('2026-11-30', '2026-12-21'), 'vor 3 Wochen')
  assert.equal(L.fmtAgo('2026-09-01', '2026-12-21'), 'vor 4 Monaten')

  const step = L.currentStep(ix, state, 'muscle-up-pull')   // Chest-to-Bar, 5 × 3, Schwelle 5
  const cb = (d: string, v: number[]) => sess(d, 'pull', [['chest-to-bar-pull-up', v]])
  const gap = L.bestSessionGap([cb('2026-10-01', [3, 3, 3, 3, 3]), cb('2026-10-04', [5, 5, 4, 5, 3])], step.exercise, step.target, step.nextTarget)!
  assert.equal(gap.date, '2026-10-04')
  assert.deepEqual(gap.sets.map(x => x.gap), [0, 0, 1, 0, 2])
  assert.equal(gap.gap, 3)
  assert.equal(L.bestSessionGap([], step.exercise, step.target), null)

  const a = cb('2026-10-01', [5, 5, 5, 5, 5]), b = cb('2026-10-04', [5, 5, 5, 5, 6])
  assert.deepEqual(L.sessionUnlocks(ix, [a, b], b).map(u => [u.next.id, u.stage]), [['muscle-up', 3]], 'zweite Einheit in Folge schaltet frei')
  assert.deepEqual(L.sessionUnlocks(ix, [a, b], a), [], 'erste Einheit allein nicht')
  assert.deepEqual(L.monthHighlights(ix, [a, b], '2026-10'), { records: 1, unlocks: 1 })
  assert.deepEqual(L.monthHighlights(ix, [a, b], '2026-10', undefined, b.id), { records: 0, unlocks: 0 }, 'laufende Einheit zählt erst mit Fertig')

  assert.deepEqual(L.progressionDays(ix, 'muscle-up-pull'), ['sun'])
  assert.deepEqual(L.nextProgressionDay(ix, 'muscle-up-pull', '2026-12-21'), { date: '2026-12-27', weekday: 'sun', today: false })
  assert.equal(L.nextProgressionDay(ix, 'pistol', '2026-12-21')?.today, true, 'Montag = Beine')
  const run = L.sessionSetProgress(ix, state, [], cb('2026-12-20', [4]))
  assert.equal(run.done, 1)
  assert.ok(run.planned > 20, 'alle geplanten Sätze des Pull-Tags')

  // Einheiten-Ansicht: Block, Stufe damals, Stand bis zu diesem Tag, Vergleich, Bestwert-Satz
  const c = cb('2026-10-08', [5, 7, 5, 5, 5])
  const groups = L.sessionExerciseRows(ix, [a, b, c], c, state)
  const row = groups.flatMap(g => g.rows).find(r => r.exercise.id === 'chest-to-bar-pull-up')!
  assert.equal(groups.find(g => g.rows.includes(row))!.block, 'skill')
  assert.equal(row.stage, 'Stufe 2/3')
  assert.equal(row.goal, '5 × 3–5 Wdh.')
  assert.equal(row.delta, 1, '27 statt 26 Wdh.')
  assert.equal(row.recordSet, 1, 'zweiter Satz ist der neue Bestwert')
  assert.equal(row.status?.ready, true)
  assert.equal(L.sessionExerciseRows(ix, [a, b, c], a, state)[0].rows[0].status?.done, 1, 'Stand nur mit Einheiten bis zu diesem Tag')
})

test('Skills-Liste und Vorschläge: Ziele an ihrem Platz, Grund ohne Wiederholung des Stands', () => {
  const skills = JSON.parse(readFileSync(new URL('../src/seed/skills.json', import.meta.url), 'utf8')).skills
  const user: UserState = { ...state, profile: { goals: ['muscle-up'], equipment: ['bar', 'rings', 'dip-bars', 'band'], days: ['sun', 'mon', 'wed'], minutes: 75 } }
  const cards = L.skillOverview(ix, user, [], skills)
  assert.equal(cards[0].skill.id, 'muscle-up', 'Übersicht: Ziel zuerst')
  const list = L.skillListOrder(cards)
  assert.equal(list.length, cards.length)
  const firstReached = list.findIndex(c => c.reached)
  assert.ok(firstReached === -1 || list.slice(firstReached).every(c => c.reached), 'erreichte am Ende')
  const legs = cards.find(c => c.region === 'legs' && !c.missing.length && !c.goal)
  if (legs) {
    const r = L.ideaReason(ix, user, skills, legs.skill.id)
    assert.ok(r === null || /Beine|Baut auf/.test(r), r ?? '')
  }
})

test('Challenges: Gruppen nach Testart, Wert mit Einheit, Geräte der Übung', () => {
  const c = (o: Partial<Challenge>): Challenge => ({ id: o.id ?? 'x', name: 'x', kind: 'max', unit: 'reps', ...o })
  const groups = L.challengeGroups([c({ id: 'a' }), c({ id: 'b', kind: 'amrap', seconds: 60 }), c({ id: 'h', unit: 'seconds' }), c({ id: 't', kind: 'fortime', target: 100 }), c({ id: 'm', custom: true })])
  assert.deepEqual(groups.map(g => [g.id, g.items.map(x => x.id)]), [['reps', ['a', 'b']], ['hold', ['h']], ['fortime', ['t']], ['custom', ['m']]])
  assert.deepEqual(L.challengeValueParts(c({}), 12), { n: '12', unit: 'Wdh.' })
  assert.deepEqual(L.challengeValueParts(c({ unit: 'seconds' }), 22), { n: '22', unit: 's' })
  assert.deepEqual(L.challengeValueParts(c({ unit: 'seconds' }), 105), { n: '1:45', unit: 'min' })
  const meta = JSON.parse(readFileSync(new URL('../src/seed/exercise-meta.json', import.meta.url), 'utf8')).exercises
  assert.equal(L.exerciseEquipment(meta, 'pull-up'), 'Stange')
  assert.equal(L.exerciseEquipment(meta, undefined), '')
})

/* ── Heute & Plan: Skill vorn, Blöcke, Woche, Vorlagen ── */
const seed = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))

test('Workout-Zeile: Skill vorn, Hauptgruppe zuerst, höchstens zwei Regionen', () => {
  const skills = seed('skills.json').skills
  const legs = ix.workouts.get('legs')!
  assert.equal(L.workoutLine(ix, legs, skills), 'Pistol Squat · Beine · Rumpf', 'Skill-Slot vorn, Beine vor Rumpf bei Gleichstand')
  assert.equal(L.workoutSkill(legs, skills, ['l-sit'])?.id, 'pistol', 'L-Sit steckt nicht in Lower des Katalogs')
  // Ziel-Skill hat Vorrang vor dem ersten Skill-Slot
  assert.equal(L.workoutSkill(ix.workouts.get('push')!, skills, ['l-sit'])?.id, 'l-sit')
  assert.equal(L.workoutSkill(ix.workouts.get('push')!, skills)?.id, 'handstand')
  assert.equal(L.workoutLine(ix, { ...legs, slots: [{ block: 'strength', progression: 'nordic' }, { block: 'core', progression: 'hollow' }, { block: 'strength', progression: 'split-squat' }] }, skills), 'Beine · Rumpf')
  assert.deepEqual(L.workoutRegions(ix, ix.workouts.get('pull')!).length, 2)
  assert.equal(L.fmtAnd(['Lower', 'Push', 'Pull']), 'Lower, Push und Pull')
  assert.equal(L.fmtAnd(['Lower']), 'Lower')
})

test('Workout in Blöcken: Skill zuerst, Nummern durchgehend, Sätze je Block', () => {
  const skills = seed('skills.json').skills
  const legs = ix.workouts.get('legs')!
  const blocks = L.workoutBlocks(ix, state, legs, skills)
  assert.equal(blocks[0].id, 'skill')
  assert.deepEqual(blocks[0].slots.map(s => s.slot.progression), ['pistol'])
  assert.deepEqual(blocks.flatMap(b => b.slots.map(s => s.n)), blocks.flatMap(b => b.slots).map((_, i) => i + 1))
  assert.equal(blocks.flatMap(b => b.slots).length, legs.slots.length)
  for (const b of blocks) assert.equal(b.sets, b.slots.reduce((n, s) => n + s.sets, 0))
  // Ziel-Skill aus einem Rumpf-Slot wandert in den Skill-Block
  const withLsit = { ...legs, slots: [...legs.slots, { block: 'core' as const, progression: 'l-sit' }] }
  assert.deepEqual(L.workoutBlocks(ix, state, withLsit, skills, ['l-sit'])[0].slots.map(s => s.slot.progression), ['pistol', 'l-sit'])
})

test('Ziel rechts in der Zeile: Sätze × Spanne, Einheit, je Seite', () => {
  const t = { label: '3 × 8–10 / Seite', sets: 3, min: 8, max: 10, restSec: 90, unlockAt: 10 }
  const pick = ({ main, unit, perSide }: { main: string; unit: string; perSide: boolean }) => ({ main, unit, perSide })
  assert.deepEqual(pick(L.targetParts(t, { unit: 'reps', perSide: false })), { main: '3 × 8–10', unit: 'Wdh.', perSide: true })
  assert.deepEqual(pick(L.targetParts({ ...t, label: '3 × 30–45 s', min: 30, max: 45 }, { unit: 'seconds', perSide: false }, 4)), { main: '4 × 30–45', unit: 's', perSide: false })
  assert.equal(L.targetParts({ ...t, label: '3 × 5', min: 5, max: 5 }, { unit: 'reps', perSide: false }).main, '3 × 5')
})

test('Plan-Woche: Zustände, „1 von 3“, nächster Plantag einer Leiter, Tage ohne Pause', () => {
  const plan = { ...L.planFromCatalog(catalog), weekplan: { mon: 'legs', wed: 'push', sun: 'pull' } }
  const pix = L.indexCatalog(L.effectiveCatalog(catalog, plan))
  const sessions = [sess('2026-12-21', 'legs', [['pistol-squat-assisted', [5, 5]]])]
  const w = L.planWeek(pix, sessions, [], '2026-12-23')
  assert.deepEqual(w.days.map(d => d.state), ['trained', 'empty', 'planned', 'empty', 'empty', 'empty', 'planned'])
  assert.deepEqual([w.done, w.total], [1, 3])
  assert.equal(w.days[2].workout?.id, 'push')
  assert.equal(w.days[1].workout, undefined)
  assert.deepEqual(L.nextPlannedDay(pix, 'handstand', '2026-12-21'), { today: false, day: 'wed' })
  assert.deepEqual(L.nextPlannedDay(pix, 'pistol', '2026-12-21'), { today: true, day: 'mon' })
  assert.equal(L.nextPlannedDay(pix, 'front-lever', '2026-12-21'), null)
  assert.deepEqual(L.backToBackDays(plan.weekplan), [['sun', 'mon']])
  assert.deepEqual(L.planSummary(pix, []), { days: 3, minutes: null })
  assert.deepEqual(L.planReplaces(pix, { weekplan: { tue: 'x', fri: 'y' } }), { names: ['Lower', 'Push', 'Pull'], days: ['tue', 'fri'] })
})

test('Vorlagen: Titel ohne Tageszahl, Gruppen, fehlende Geräte, Voraussetzung, Belastung', () => {
  const skills = seed('skills.json').skills
  const tpls: import('../src/domain/model.ts').Template[] = seed('templates.json').templates
  const by = (id: string) => tpls.find(x => x.id === id)!
  assert.equal(L.templateTitle('Muscle-up-Programm 3×'), 'Muscle-up-Programm')
  assert.equal(L.templateTitle('Kurz & knackig'), 'Kurz & knackig')
  assert.equal(L.templateSkill(by('muscle-up-3'), skills)?.id, 'muscle-up')
  assert.equal(L.templateGroup(by('muscle-up-3'), skills), 'skill')
  assert.equal(L.templateGroup(by('lever-ppl'), skills), 'body')
  assert.equal(L.templateGroup(by('compact-2'), skills), 'short', 'zwei Tage')
  assert.equal(L.templateGroup(by('home-3'), skills), 'short', 'nur Band')
  assert.deepEqual(L.missingEquipment(by('muscle-up-3'), ['bar', 'band']), ['dip-bars'])
  const pre = L.templatePrereq(ix, state, by('muscle-up-3'), skills)!
  assert.equal(pre.names.length, 2)
  assert.deepEqual(pre.missing, pre.names, 'Anfänger: beide fehlen')
  const strong = { ...state, current: { ...state.current, 'pull-up': 'pull-up-weighted', dip: L.currentStep(ix, state, 'dip').exercise.id } }
  assert.equal(L.templatePrereq(ix, strong, by('muscle-up-3'), skills)!.missing.length, 1)
  assert.equal(L.templatePrereq(ix, state, by('lever-ppl'), skills), null)
  const meta = seed('exercise-meta.json').exercises
  const heavy = { workouts: [{ ...by('handstand-3').workouts[0], slots: Array.from({ length: 4 }, () => ({ block: 'skill' as const, progression: 'handstand' })) }] }
  assert.ok(L.templateStress(ix, { ...state, current: { handstand: 'handstand-wall' } }, heavy, meta).includes('wrist'))
  assert.deepEqual(L.templateStress(ix, state, { workouts: [] }, meta), [])
})

test('Onboarding: Schwierigkeit und Gerät je Skill, Ausrüstung, Kurztest-Bereiche, Tage, Planwoche', async () => {
  const { placement } = await import('../src/domain/assessment.ts')
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))
  const skills = read('skills.json').skills as import('../src/domain/model.ts').Skill[]
  const meta = read('exercise-meta.json').exercises
  const A = read('assessment.json')
  const sk = (id: string) => skills.find(s => s.id === id)!
  // Schwierigkeit ohne eigenen Stand, Gerät aus der Übung, die den Skill zeigt
  assert.equal(L.skillLevel(ix, sk('handstand'), meta), 'beginner')
  assert.equal(L.skillLevel(ix, sk('muscle-up'), meta), 'intermediate')
  assert.equal(L.skillLevel(ix, sk('straddle-planche'), meta), 'advanced')
  assert.deepEqual(L.skillGear(ix, sk('muscle-up'), meta), ['bar'])
  assert.deepEqual(L.skillGear(ix, sk('weighted-pull-up'), meta), ['bar', 'weight'])
  assert.deepEqual(L.skillGear(ix, sk('handstand'), meta), [], 'ohne Gerät')
  // „Typische Geräte anhaken“ ergänzt, Reihenfolge wie die Gruppen
  const p = { goals: [], equipment: ['band' as const], days: [], minutes: 60 }
  assert.deepEqual(L.withGear(p, L.GEAR_PRESETS.home, true).equipment, ['bar', 'parallettes', 'band'])
  assert.deepEqual(L.withGear(p, ['band'], false).equipment, [])
  // Kurztest: passend zu Ziel und Geräten oben, Rest unter „Weitere Übungen“, nichts ohne Gerät
  const st: UserState = { current: {}, paused: [], profile: { goals: ['muscle-up'], equipment: ['bar', 'dip-bars'], days: [], minutes: 60 } }
  const q = L.quickTests(ix, st, A.tests, A.rules, skills, meta)
  assert.ok(q.main.some(x => x.id === 'pull-ups') && q.main.some(x => x.id === 'dips'))
  assert.ok(!q.main.some(x => x.id === 'pistol') && q.more.some(x => x.id === 'pistol'))
  const noBar = L.quickTests(ix, { ...st, profile: { ...st.profile!, equipment: [] } }, A.tests, A.rules, skills, meta)
  assert.ok(![...noBar.main, ...noBar.more].some(x => x.id === 'pull-ups'), 'ohne Stange keine Klimmzüge')
  // Bereich → untere Grenze → vorhandene Einstufung: „1–3“ Klimmzüge = Stufe 2 (mit Band)
  const pull = q.main.find(x => x.id === 'pull-ups')!
  assert.equal(pull.kind, 'reps')
  assert.deepEqual(pull.options.map(o => o.value), [0, 1, 4, 8, 13])
  assert.equal(placement(A, catalog, { 'pull-ups': pull.options[1].value })['pull-up'], 1)
  assert.equal(L.quickAnswerOf(pull, 5), '4-7')
  assert.equal(L.quickAnswerOf(pull, undefined), null)
  const all = [...q.main, ...q.more]
  const lsit = all.find(x => x.id === 'l-sit')!
  assert.equal(lsit.kind, 'hold')
  assert.deepEqual(lsit.options.map(o => o.title), ['Noch nicht', 'Knie angezogen', 'Ein Bein gestreckt', 'Beide gestreckt'])
  assert.equal(placement(A, catalog, { 'l-sit': lsit.options[3].value })['l-sit'], 2, 'beide Beine gestreckt → Stufe 3')
  assert.equal(all.find(x => x.id === 'pistol')!.options[0].title, 'Noch nicht')
  assert.equal(all.find(x => x.id === 'handstand')!.kind, 'seconds')
  // Tage: Nachbartage auch über das Wochenende, gleichmäßige Verteilung
  assert.deepEqual(L.backToBack(['mon', 'wed', 'sun']), [['sun', 'mon']])
  assert.deepEqual(L.backToBack(['mon', 'wed', 'fri']), [])
  assert.deepEqual(L.spreadDays(3), ['mon', 'wed', 'fri'])
  assert.equal(L.joinList(['Muscle-up', 'Handstand', 'L-Sit']), 'Muscle-up, Handstand und L-Sit')
  assert.equal(L.joinList(['Muscle-up']), 'Muscle-up')
  const hs: UserState = { current: {}, paused: [], profile: { goals: ['handstand'], equipment: [], days: [], minutes: 60 } }
  assert.equal(L.themeFocus(ix, hs, skills, { regions: ['push', 'core'] }), 'Handstand · Drücken · Rumpf')
  assert.equal(L.themeFocus(ix, hs, skills, { regions: ['legs', 'core'] }), 'Beine · Rumpf')
  // Planwoche: Tageszeilen mit Übungen und Dauer inkl. Aufwärmen
  const week = L.planPreviewWeek(ix, state, L.planForDays(catalog, ['mon', 'wed', 'fri']), skills)
  assert.deepEqual(week.map(d => d.day), ['mon', 'wed', 'fri'])
  assert.ok(week.every(d => d.exercises.length > 0 && d.minutes > 10 && d.minutes % 5 === 0 && d.focus))
})
