/* Aufruf des Sprachmodells (Anthropic). Schlüssel nur auf dem Server: ANTHROPIC_API_KEY.
   COACH_MODEL wechselt das Modell ohne Deploy des Codes (z. B. claude-sonnet-5-6). */
import Anthropic from '@anthropic-ai/sdk'
import { CoachPlanError, type Ask } from './run.ts'

export const COACH_MODEL = () => process.env.COACH_MODEL || 'claude-haiku-5-5'
export const coachAvailable = () => !!process.env.ANTHROPIC_API_KEY

export class CoachModelError extends Error {}

/** Ursache in Worten, die in der App stehen dürfen (nie die Meldung des Anbieters selbst) */
export function coachFailure(e: unknown, locale: 'de' | 'en' = 'de'): string {
  const de = locale === 'de'
  const why = (() => {
    if (e instanceof Anthropic.APIConnectionTimeoutError) return de ? 'die KI hat zu lange gebraucht' : 'the AI took too long'
    if (e instanceof Anthropic.APIConnectionError) return de ? 'die KI ist nicht erreichbar' : 'the AI cannot be reached'
    if (e instanceof Anthropic.APIError) {
      if (/credit balance/i.test(e.message)) return de ? 'das KI-Guthaben ist aufgebraucht' : 'the AI credit is used up'
      if (e.status === 401 || e.status === 403) return de ? 'der API-Schlüssel wird abgelehnt' : 'the API key is rejected'
      if (e.status === 404) return de ? 'das KI-Modell ist nicht verfügbar' : 'the AI model is not available'
      if (e.status === 429 || (e.status ?? 0) >= 500) return de ? 'die KI ist gerade überlastet' : 'the AI is overloaded right now'
      return de ? `die KI hat die Anfrage abgelehnt, Code ${e.status ?? '?'}` : `the AI rejected the request, code ${e.status ?? '?'}`
    }
    if (e instanceof CoachModelError) return de ? 'die Antwort der KI war nicht verwendbar' : 'the AI’s answer was not usable'
    if (e instanceof CoachPlanError) return de ? 'mit deinen Angaben ist kein sinnvoller Plan möglich' : 'your settings do not allow a sensible plan'
    return de ? 'Fehler auf dem Server' : 'server error'
  })()
  return de ? `Die Auswertung hat nicht geklappt: ${why}` : `The review did not work: ${why}`
}

/** Modellaufruf mit festem Antwortformat; `log` bekommt den Verbrauch je Schritt */
export function anthropicAsk(log: (msg: string) => void): Ask {
  // der erste Aufruf mit einem neuen Schema dauert länger: die API übersetzt es bis zu 180 s lang
  const client = new Anthropic({ timeout: 200_000, maxRetries: 1 })
  return async ({ system, messages, schema, step }) => {
    // Nachdenken zählt mit ins Limit: 16 000 reichten bei vielen Einheiten nicht. Gestreamt, damit lange Antworten nicht abreißen.
    // „low“: im Vergleich (coach:live) gleich brauchbare Pläne in rund zwei Dritteln der Zeit; Regeln und Prüfrunde sichern ab
    const res = await client.messages.stream({
      model: COACH_MODEL(), max_tokens: 32_000, system, messages,
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    }).finalMessage()
    log(`Coach ${step}: ${res.usage.input_tokens} Tokens ein, ${res.usage.output_tokens} aus (${res.model})`)
    if (res.stop_reason !== 'end_turn') throw new CoachModelError(`Antwort nicht verwendbar (${res.stop_reason})`)
    const text = res.content.filter(b => b.type === 'text').at(-1)
    if (!text || text.type !== 'text') throw new CoachModelError('Leere Antwort')
    try { return JSON.parse(text.text) as unknown } catch { throw new CoachModelError('Antwort ist kein gültiges JSON') }
  }
}
