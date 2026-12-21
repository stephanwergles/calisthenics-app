/* Aufruf des Sprachmodells (Anthropic). Schlüssel nur auf dem Server: ANTHROPIC_API_KEY.
   COACH_MODEL wechselt das Modell ohne Deploy des Codes (z. B. claude-sonnet-5-6). */
import Anthropic from '@anthropic-ai/sdk'
import type { Ask } from './run.ts'

export const COACH_MODEL = () => process.env.COACH_MODEL || 'claude-haiku-5-5'
export const coachAvailable = () => !!process.env.ANTHROPIC_API_KEY

export class CoachModelError extends Error {}

/** Modellaufruf mit festem Antwortformat; `log` bekommt den Verbrauch je Schritt */
export function anthropicAsk(log: (msg: string) => void): Ask {
  const client = new Anthropic({ timeout: 120_000, maxRetries: 2 })
  return async ({ system, messages, schema, step }) => {
    const res = await client.messages.create({
      model: COACH_MODEL(), max_tokens: 16_000, system, messages,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    })
    log(`Coach ${step}: ${res.usage.input_tokens} Tokens ein, ${res.usage.output_tokens} aus (${res.model})`)
    if (res.stop_reason !== 'end_turn') throw new CoachModelError(`Antwort nicht verwendbar (${res.stop_reason})`)
    const text = res.content.filter(b => b.type === 'text').at(-1)
    if (!text || text.type !== 'text') throw new CoachModelError('Leere Antwort')
    try { return JSON.parse(text.text) as unknown } catch { throw new CoachModelError('Antwort ist kein gültiges JSON') }
  }
}
