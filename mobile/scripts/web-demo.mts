/* Erzeugt src/web-demo.generated.json: erfundene Trainingsdaten für die Browser-Fassung der App
   (platform.web.ts) – Profil mit drei Zielen, Plan vom Generator (wie „Plan erstellen“ in der App),
   7 Wochen Training danach, etwas Cardio. Damit sehen Screens dort aus wie im echten Gebrauch, ohne
   echte Daten. Deterministisch (fester Zufall), Stichtag = heute oder das angegebene Datum.
     node scripts/web-demo.mts [YYYY-MM-DD]      (in mobile/) */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as L from '../../src/core/logic.ts'
import { generatePlan } from '../../src/domain/generator.ts'
import { coachBasis } from '../../src/core/coach.ts'
import type { Activity, CoachReport, Plan, Session, UserState, Weekday } from '../../src/domain/model.ts'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const json = (p: string) => JSON.parse(readFileSync(at(`../../src/seed/${p}`), 'utf8'))
const catalog = json('catalog.json')
const data = { meta: json('exercise-meta.json').exercises, skills: json('skills.json').skills, splits: json('splits.json').splits }
const ix = L.indexCatalog(catalog)

let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const DAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const end = process.argv[2] ? new Date(`${process.argv[2]}T12:00:00`) : new Date()
const start = new Date(end); start.setDate(start.getDate() - 49)

// aktuelle Stufe: bei längeren Leitern schon eine Stufe weiter
const current: UserState['current'] = {}
for (const p of catalog.progressions) current[p.id] = p.steps[p.steps.length > 2 ? 1 : 0].exercise
const state: UserState = {
  current, paused: [],
  profile: { goals: ['muscle-up', 'l-sit', 'handstand'], equipment: ['bar', 'rings', 'parallettes', 'dip-bars', 'band', 'weight'], days: ['sun', 'mon', 'wed'], minutes: 90, bodyweightKg: 78 },
  updatedAt: end.getTime(),
}
const input = L.generatorInput(ix, state, data.skills, data.splits)!
const g = generatePlan({ catalog, ...data }, input)
const plan: Plan = { ...L.planFromGenerated(ix, L.planFromCatalog(catalog), g, input), version: 4, updatedAt: start.getTime() }
const workouts = new Map(plan.workouts.map(w => [w.id, w]))

const sessions: Session[] = [], activities: Activity[] = []
let n = 0
for (const d = new Date(start); iso(d) < iso(end); d.setDate(d.getDate() + 1)) {
  const date = iso(d), day = DAYS[d.getDay()]
  if (day === 'tue' && rnd() < 0.7) activities.push({ id: `${date}-run`, date, kind: 'run', durationMin: 28 + Math.round(rnd() * 12), distanceKm: Math.round((5 + rnd() * 2.5) * 10) / 10, elevationM: Math.round(20 + rnd() * 60), updatedAt: d.getTime() } as Activity)
  const wid = plan.weekplan[day]
  if (!wid || rnd() < 0.08) continue                       // ab und zu ausgefallen
  const w = workouts.get(wid)!, t = n++ / 20               // Fortschritt über die Wochen 0 … 1
  const sets: Session['sets'] = [], skipped: string[] = []
  for (const sl of w.slots) {
    const step = L.currentStep(ix, state, sl.progression), e = step.exercise, tg = step.target
    if (sl.block === 'accessory' && rnd() < 0.12) { skipped.push(e.id); continue }
    const hi = tg.unlockAt ?? tg.max ?? 8, lo = tg.min ?? Math.max(1, Math.round(hi * 0.5))
    for (let i = 1; i <= (sl.sets ?? tg.sets); i++) {
      const v = Math.round(lo + (hi - lo) * Math.min(1, t * 0.9 + rnd() * 0.25) - (i > 2 ? Math.round(rnd()) : 0))
      sets.push({ exercise: e.id, progression: sl.progression, set: i, value: Math.max(1, e.unit === 'seconds' ? (Math.round(v / 5) * 5 || 5) : v),
        ...(e.weighted ? { weightKg: 5 + 2.5 * Math.floor(t * 3) } : {}) })
    }
  }
  const routineDone = [...w.warmup, ...w.cooldown].map(r => r.id)
  sessions.push({ id: `${date}-${wid}`, date, workout: wid, durationSec: (78 + Math.round(rnd() * 17)) * 60, sets, skipped, routineDone, updatedAt: d.getTime() })
}

// Notizen und eine Einschätzung des KI-Coachs (erfunden, wie alles hier)
const NOTES = ['Dünneres Band genommen', 'Schulter hat leicht gezwickt', 'Sauber bis ganz oben']
sessions.slice(-6).forEach((s, i) => { const x = s.sets[(i * 5) % Math.min(8, s.sets.length)]; if (x) x.note = NOTES[i % NOTES.length] })
const goalOf = (pid: string) => {
  const last = sessions.toReversed().flatMap(s => s.sets.filter(x => x.progression === pid))[0]
  return last ? { goal: { exercise: last.exercise, value: last.value, ...(last.weightKg ? { weightKg: last.weightKg } : {}) }, reason: 'Wie zuletzt, diesmal in allen Sätzen sauber.' } : {}
}
const coach: CoachReport = {
  at: end.getTime(), basis: '', source: 'ai', fixed: 2, warnings: [],
  summary: 'Du ziehst seit vier Wochen stetig mehr, die Druckübungen halten Schritt. Diese Woche bleibt das Zugvolumen gleich, dafür bekommt die Schulter am Sonntag weniger Last.',
  observations: [
    { kind: 'progress', text: 'Klimmzüge: zuletzt mehr Wiederholungen bei 2,5 kg mehr Zusatzgewicht als vor drei Wochen.' },
    { kind: 'pain', text: 'Zweimal notiert, dass die Schulter zwickt. Die Dips starten deshalb einen Satz kürzer.' },
    { kind: 'note', text: 'Transition mit dünnerem Band geschafft, das bleibt die Vorgabe.' },
  ],
  tips: [{ title: 'Längere Pause vor der Skill-Arbeit', text: 'Dein letzter Satz fällt oft ab. Drei Minuten statt zwei geben dir einen sauberen Satz mehr.' }],
  skills: [
    { skill: 'front-lever', when: 'now', reason: 'Deine Zugkraft reicht für die erste Stufe, das Band hast du.' },
    { skill: 'pistol', when: 'soon', reason: 'Beinkraft ist da, es fehlt noch Beweglichkeit im Sprunggelenk.' },
  ].filter(x => data.skills.some((s: { id: string }) => s.id === x.skill)) as CoachReport['skills'],
}
for (const w of plan.workouts) w.slots = w.slots.map(s => ({ ...s, ...goalOf(s.progression) }))
const demoIx = L.indexCatalog(L.effectiveCatalog({ ...catalog, meta: data.meta }, plan))
plan.coach = { ...coach, basis: coachBasis(demoIx, state, iso(end)) }

writeFileSync(at('../src/web-demo.generated.json'), JSON.stringify({ today: iso(end), plan, sessions, activities, state }))
console.log(`src/web-demo.generated.json: Plan ${Object.entries(plan.weekplan).map(([d, w]) => `${d}=${workouts.get(w!)?.name}`).join(', ')} · ${sessions.length} Einheiten, ${activities.length} Cardio, bis ${iso(end)}`)
