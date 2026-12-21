/* Eine Auswertung des Coachs:
   1. Vorschlag   – das Modell plant aus Daten und Notizen
   2. Prüfrunde   – feste Regeln (checkProposal) und ein zweiter, unabhängiger Blick des Modells
   3. Überarbeiten – mit den gefundenen Punkten; eine schlechtere Fassung wird verworfen
   4. Reparieren  – was dann noch gegen Regeln verstößt, stellt repairProposal richtig
   5. Rückfall    – reicht das nicht, kommt der Plan aus dem Regelwerk, die Auswertung bleibt
   `ask` ist der Modellaufruf (model.ts) – in den Tests ein Ersatz ohne Netz. */
import { checkProposal, parseProposal, proposalSchema, repairProposal, reviewSchema, type CoachIssue, type CoachProposal, type CoachRules } from '../domain/coach.ts'
import { coachBasis, coachBrief, coachRules, rulesDays, type CoachResult, type CoachUser } from '../core/coach.ts'
import { coachSystem, dataBlock, reviewSystem, type CoachLocale } from './prompt.ts'

export interface Turn { role: 'user' | 'assistant'; content: string }
export type Ask = (o: { system: string; messages: Turn[]; schema: Record<string, unknown>; step: 'plan' | 'review' | 'revise' }) => Promise<unknown>

/** kein Modellfehler: Geräte, Zeit oder Verletzung lassen keinen Plan zu */
export class CoachPlanError extends Error {}

/** danach keine Überarbeitung mehr: die App wartet höchstens 6 Minuten auf das Ergebnis */
const REVISE_UNTIL_MS = 200_000

const weight = (issues: CoachIssue[]) => issues.reduce((n, i) => n + (i.hard ? 10 : 1), 0)

async function review(ask: Ask, data: string, p: CoachProposal): Promise<string[]> {
  const raw = await ask({ step: 'review', system: reviewSystem, schema: reviewSchema, messages: [{ role: 'user', content: `${data}\n\n<vorschlag>\n${JSON.stringify(p)}\n</vorschlag>` }] }) as { issues?: unknown }
  return (Array.isArray(raw?.issues) ? raw.issues : []).slice(0, 12)
    .map((i: { where?: unknown; problem?: unknown; fix?: unknown }) => [i?.where, i?.problem, i?.fix].filter(x => typeof x === 'string' && x).join(' – ').slice(0, 500)).filter(Boolean)
}

export async function runCoach(ask: Ask, user: CoachUser, locale: CoachLocale, now: () => number = Date.now, log: (msg: string) => void = () => undefined): Promise<CoachResult> {
  // Stand der Daten, nicht des Ergebnisses: was währenddessen dazukommt, löst eine neue Auswertung aus
  const at = now()
  const rules: CoachRules = coachRules(user)
  const data = dataBlock(coachBrief(user, rules))
  const system = coachSystem(locale), schema = proposalSchema(rules)

  let best = parseProposal(await ask({ step: 'plan', system, schema, messages: [{ role: 'user', content: data }] }), rules)
  let issues = checkProposal(best, rules)
  // die Prüfrunde ist ein Zusatz: fällt sie aus, zählt der geprüfte Vorschlag trotzdem
  const found = await review(ask, data, best).catch(e => { log(`Prüfrunde ausgefallen: ${(e as Error).message}`); return [] as string[] })
  let solved = 0
  if (issues.length + found.length && now() - at < REVISE_UNTIL_MS) {
    const points = [...issues.map(i => i.text), ...found].map(x => `- ${x}`).join('\n')
    const revised = await ask({ step: 'revise', system, schema, messages: [
      { role: 'user', content: data }, { role: 'assistant', content: JSON.stringify(best) },
      { role: 'user', content: `Die Prüfung hat Folgendes gefunden:\n${points}\n\nGib den vollständigen, korrigierten Vorschlag zurück. Behalte alles bei, was nicht betroffen ist.` },
    ] }).then(x => parseProposal(x, rules)).catch(e => { log(`Überarbeitung ausgefallen: ${(e as Error).message}`); return null })
    if (revised) {
      const again = checkProposal(revised, rules)
      // inhaltliche Funde wiegen: gleich gut nach Regeln heißt übernehmen
      if (weight(again) <= weight(issues) + (found.length ? 2 : 0)) { solved = found.length + Math.max(0, issues.length - again.length); best = revised; issues = again }
    }
  }

  let source: 'ai' | 'rules' = 'ai'
  let done = repairProposal(best, rules)
  if (!done.ok) {
    source = 'rules'
    done = repairProposal({ ...best, days: rulesDays(user, rules) }, rules)
    // auch das Regelwerk findet nicht genug (z. B. kaum Geräte, Verletzung) – kein Plan ist besser als ein leerer
    if (!done.ok) throw new CoachPlanError('Mit diesen Angaben ist kein sinnvoller Plan möglich')
  }
  const left = checkProposal(done.proposal, rules)
  log(`Coach: ${solved} Punkte überarbeitet, ${done.fixed} repariert, ${left.length} offen, Quelle ${source}`)
  const { summary, observations, tips, skills } = done.proposal
  return {
    proposal: done.proposal,
    report: { at, basis: coachBasis(user.ix, user.user, user.today), summary, observations, tips, skills, fixed: solved + done.fixed, warnings: left.filter(i => i.hard || i.code === 'balance' || i.code === 'target').map(i => i.text.slice(0, 300)).slice(0, 10), source },
  }
}
