/* Planvorschlag gegen den Live-Stand prüfen: erzeugt aus art/out/live.json (scripts/fetch-live.ts) genau den
   Vorschlag, den die App aus Profil, Zielen und Stufen errechnet, und stellt ihn dem aktuellen Plan gegenüber.

     node scripts/plan-live.ts */
import { readFileSync } from 'node:fs'
import * as L from '../src/core/logic.ts'

import { generatePlan } from '../src/domain/generator.ts'
const live = JSON.parse(readFileSync('art/out/live.json', 'utf8'))
const ix = L.indexCatalog(L.effectiveCatalog(live.catalog, live.plan))
const data = { meta: ix.catalog.meta!, skills: ix.catalog.skills!, splits: ix.catalog.splits! }
const state = live.state
const input = L.generatorInput(ix, state, data.skills, data.splits)!
console.log('INPUT', JSON.stringify(input))
const g = generatePlan({ catalog: ix.catalog, meta: data.meta, skills: data.skills, splits: data.splits }, input)
const name = (id: string) => ix.exercises.get(id)?.name ?? id
const DAY: Record<string, string> = { mon: 'Mo', tue: 'Di', wed: 'Mi', thu: 'Do', fri: 'Fr', sat: 'Sa', sun: 'So' }
for (const d of g.days) {
  console.log(`\n${DAY[d.day]}${d.theme ? ` · ${d.theme}` : ''} · ${d.minutes} min · Pause davor ${d.restBefore}`)
  for (const s of d.slots) console.log(`  ${s.block.padEnd(9)} ${String(s.sets).padStart(2)} × ${name(s.exercise).padEnd(40)} ${String(s.minutes).padStart(4)} min  [${s.progression}] ${s.reason}`)
}
console.log('\nHINWEISE', g.warnings)
console.log('\n=== aktueller Plan v' + live.plan.version)
for (const [day, wid] of Object.entries(live.plan.weekplan)) {
  const w = live.plan.workouts.find((x: any) => x.id === wid)
  console.log(`\n${DAY[day]} · ${w?.name}`)
  for (const s of w?.slots ?? []) { const st = L.currentStep(ix, state, s.progression); console.log(`  ${(s.block ?? '').padEnd(9)} ${String(s.sets ?? '').padStart(2)} × ${st.exercise.name.padEnd(40)} [${s.progression}]`) }
}
console.log('\nSTUFEN', JSON.stringify(L.stepIndexes(ix, state)))
