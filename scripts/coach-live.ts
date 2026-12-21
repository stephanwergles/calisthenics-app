/* npm run coach:live [profil] – eine echte Auswertung mit erfundenen Trainingsdaten, ohne Server und Datenbank.
   Braucht ANTHROPIC_API_KEY (z. B. in .env) und kostet Guthaben. Zeigt Dauer, Verbrauch, Plan und offene Punkte.
   Profile: voll (Notizen, Zusatzgewicht, Beschwerden) · neu (keine Einheiten) · wenig (kaum Geräte) */
import { readFileSync } from 'node:fs'
import { anthropicAsk, coachFailure, COACH_MODEL } from '../src/coach/model.ts'
import { runCoach } from '../src/coach/run.ts'
import type { CoachUser } from '../src/core/coach.ts'
import * as L from '../src/core/logic.ts'
import type { Session, SetLog, Skill, UserState } from '../src/domain/model.ts'

const json = (f: string) => JSON.parse(readFileSync(new URL(`../src/seed/${f}`, import.meta.url), 'utf8'))
const meta = json('exercise-meta.json').exercises, skills: Skill[] = json('skills.json').skills
const ix = L.indexCatalog({ ...json('catalog.json'), meta })
const today = L.localDate()
const sets = (progression: string, exercise: string, values: number[], o: Partial<SetLog> = {}): SetLog[] =>
  values.map((value, i) => ({ exercise, progression, set: i + 1, value, ...(i ? { ...o, note: undefined } : o) }))
const session = (ago: number, workout: string, s: SetLog[], note?: string): Session => ({ ...L.emptySession(L.addDays(today, -ago), workout), sets: s, updatedAt: Date.now() - ago * 864e5, ...(note ? { note } : {}) })
const profile = (o: object) => ({ goals: ['muscle-up', 'l-sit'], equipment: Object.keys(L.EQUIPMENT_LABEL), days: ['sun', 'mon', 'wed'], minutes: 90, bodyweightKg: 78, ...o }) as UserState['profile']
const base = { ix, activities: [], today, meta, skills }
const people: Record<string, CoachUser> = {
  voll: { ...base, user: { current: { 'pull-up': 'pull-up-weighted', dip: 'dip-weighted', 'l-sit': 'l-sit-floor' }, paused: [], profile: profile({}) }, sessions: [
    // 8 Wochen Vorlauf: so groß wie eine echte Eingabe
    ...Array.from({ length: 12 }, (_, i) => session(54 - 3 * i, i % 2 ? 'push' : 'pull', i % 2
      ? [...sets('dip', 'dip', [10 + (i >> 2), 10, 9]), ...sets('l-sit', 'l-sit-floor', [8 + (i >> 2), 8, 7])]
      : [...sets('pull-up', 'pull-up', [7 + (i >> 2), 7, 6]), ...sets('muscle-up-transition', 'muscle-up-band', [3, 3, 3])])),
    session(15, 'pull', sets('pull-up', 'pull-up', [8, 8, 7])), session(12, 'push', sets('dip', 'dip', [12, 12, 10])),
    session(8, 'pull', sets('pull-up', 'pull-up', [9, 9, 8])), session(5, 'push', sets('dip', 'dip-weighted', [10, 9, 8], { weightKg: 5 })),
    session(1, 'pull', [...sets('pull-up', 'pull-up-weighted', [7, 7, 6], { weightKg: 10 }), ...sets('muscle-up-transition', 'muscle-up-band', [4, 3, 3], { note: 'dünneres Band als sonst' })], 'Schulter hat rechts gezwickt'),
  ] },
  neu: { ...base, user: { current: {}, paused: [], profile: profile({ goals: [] }) }, sessions: [] },
  wenig: { ...base, user: { current: {}, paused: [], profile: profile({ equipment: ['bar'], minutes: 45, days: ['tue', 'fri'] }) }, sessions: [] },
}
const pick = process.argv[2] ? [process.argv[2]] : Object.keys(people)
if (!process.env.ANTHROPIC_API_KEY) { console.error('ANTHROPIC_API_KEY fehlt'); process.exit(1) }
console.log(`Modell ${COACH_MODEL()}`)
await Promise.all(pick.map(async name => {
  const out: string[] = [], from = Date.now(), log = (m: string) => { out.push(`  [${((Date.now() - from) / 1000).toFixed(0)} s] ${m}`) }
  try {
    const { report: r, proposal: p } = await runCoach(anthropicAsk(log), people[name], 'de', Date.now, log)
    out.push(`  Quelle ${r.source}, korrigiert ${r.fixed}, offen: ${r.warnings.join(' | ') || 'nichts'}`, `  ${r.summary}`,
      ...r.observations.map(o => `  - ${o.kind}: ${o.text}`), ...r.tips.map(x => `  Tipp ${x.title}: ${x.text}`), ...r.skills.map(s => `  Skill ${s.skill} (${s.when}): ${s.reason}`),
      ...p.days.flatMap(d => [`  ${d.day} ${d.name}`, ...d.slots.map(s => `    ${s.progression}/${s.variant} ${s.sets}×${s.goal}${s.weightKg ? ` +${s.weightKg} kg` : ''} – ${s.reason}`)]))
  } catch (e) { process.exitCode = 1; out.push(`  FEHLER ${(e as Error).message}`, `  in der App: ${coachFailure(e)}`) }
  console.log(`\n== ${name} (${((Date.now() - from) / 1000).toFixed(0)} s)\n${out.join('\n')}`)
}))
