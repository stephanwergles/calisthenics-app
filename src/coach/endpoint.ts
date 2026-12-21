/* KI-Coach auf dem Server.
   POST /api/coach      → { job }              Auswertung starten (läuft im Hintergrund, 20–90 s)
   GET  /api/coach/:id  → { status, result? }  Stand abfragen
   Zwei Schritte statt einer langen Anfrage: nginx trennt nach 60 s, und das Handy geht im Gym aus.
   Die Daten liest der Server selbst (mit den Rechten der Person) – die App gleicht vorher ab.
   Aufträge liegen im Speicher: eine Instanz (pm2), nach einem Neustart fragt die App neu an. */
import { randomUUID } from 'crypto'
import { addDataAndFileToRequest, type PayloadHandler, type PayloadRequest } from 'payload'
import { AI_CONSENT_VERSION, HEALTH_CONSENT_VERSION } from '../core/consent.ts'
import type { CoachResult, CoachUser } from '../core/coach.ts'
import { catalogData } from '../core/data.ts'
import * as L from '../core/logic.ts'
import * as C from '../sync/convert'
import { createLimiter } from '../sync/rateLimit'
import { anthropicAsk, coachAvailable, coachFailure } from './model'
import { runCoach } from './run'

type Doc = Record<string, unknown>
interface Job { user: string; at: number; status: 'running' | 'done' | 'error'; result?: CoachResult; error?: string }
const DAY = 24 * 60 * 60_000, KEEP = 60 * 60_000
const shared = globalThis as unknown as { leverCoachJobs?: Map<string, Job> }
const jobs = (shared.leverCoachJobs ??= new Map<string, Job>())

/** je Person reichlich (nach jeder Einheit plus Änderungen), insgesamt eine Kostenbremse */
const perUser = createLimiter(12, DAY)
const overall = createLimiter(Number(process.env.COACH_DAILY_LIMIT) || 300, DAY)

const fail = (error: string, status: number, headers?: HeadersInit) => Response.json({ error }, { status, headers })

/** Alles, was der Coach braucht, mit den Rechten der anfragenden Person geladen */
async function load(req: PayloadRequest, today: string): Promise<CoachUser> {
  const { payload } = req, asUser = { req, overrideAccess: false, depth: 0, pagination: false } as const
  const user = req.user!.id
  const mine = { user: { equals: user } }
  const from = L.addDays(today, -183)
  const [sessions, activities, plans, me, exs, progs, works, skills, week] = await Promise.all([
    payload.find({ ...asUser, collection: 'sessions', where: { and: [mine, { date: { greater_than_equal: from } }] } }),
    payload.find({ ...asUser, collection: 'activities', where: { and: [mine, { date: { greater_than_equal: from } }] } }),
    payload.find({ ...asUser, collection: 'plans', where: { and: [mine, { key: { equals: 'main' } }] }, limit: 1 }),
    payload.findByID({ req, overrideAccess: false, depth: 0, collection: 'users', id: user }),
    ...(['exercises', 'progressions', 'workouts', 'skills'] as const).map(collection => payload.find({ ...asUser, collection })),
    payload.findGlobal({ req, overrideAccess: false, depth: 0, slug: 'weekplan' }),
  ] as const) as unknown as [{ docs: Doc[] }, { docs: Doc[] }, { docs: Doc[] }, Doc, { docs: Doc[] }, { docs: Doc[] }, { docs: Doc[] }, { docs: Doc[] }, Doc]
  const built = C.buildCatalog(exs.docs, progs.docs, works.docs, week, { skills: skills.docs })
  const data = catalogData(built)
  const plan = plans.docs[0] ? C.docToPlan(plans.docs[0]) : null
  return {
    ix: L.indexCatalog(L.effectiveCatalog({ ...built, meta: data.meta }, plan)), user: C.docToState(me.state as Doc),
    sessions: sessions.docs.map(C.docToSession).filter(s => !s.deleted), activities: activities.docs.map(C.docToActivity),
    today, meta: data.meta, skills: data.skills,
  }
}

export const coachStartHandler: PayloadHandler = async req => {
  if (!req.user) return fail('Nicht angemeldet', 401)
  if (!coachAvailable()) return fail('Der Coach ist auf diesem Server nicht eingerichtet', 503)
  const consent = (req.user as { consent?: { healthVersion?: string | null; aiVersion?: string | null } }).consent
  if (consent?.healthVersion !== HEALTH_CONSENT_VERSION || consent?.aiVersion !== AI_CONSENT_VERSION) return fail('Einwilligung für den KI-Coach fehlt', 409)
  await addDataAndFileToRequest(req)
  const body = (req.data ?? {}) as { today?: unknown; locale?: unknown }
  const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : ''
  if (!today || Math.abs(Date.parse(today) - Date.now()) > 2 * DAY) return fail('Datum ungültig', 400)

  const key = String(req.user.id)
  for (const [id, j] of jobs) {
    if (Date.now() - j.at > KEEP) jobs.delete(id)
    // läuft schon (zweites Gerät, erneuter Versuch) → denselben Auftrag zurückgeben
    else if (j.user === key && j.status === 'running') return Response.json({ job: id })
  }
  if (!perUser.take(key)) return fail('Für heute genug Auswertungen – morgen geht es weiter', 429, { 'Retry-After': String(perUser.retryAfter(key)) })
  if (!overall.take('all')) return fail('Der Coach ist gerade ausgelastet – bitte später erneut', 429, { 'Retry-After': String(overall.retryAfter('all')) })

  const user = await load(req, today)
  if (!L.profileOf(user.ix, user.user).days.length) return fail('Wähle zuerst deine Trainingstage', 422)
  const id = randomUUID(), job: Job = { user: key, at: Date.now(), status: 'running' }
  jobs.set(id, job)
  const { logger } = req.payload
  const log = (msg: string) => logger.info(msg)
  const locale = body.locale === 'en' ? 'en' : 'de'
  void runCoach(anthropicAsk(log), user, locale, Date.now, log)
    .then(result => { job.result = result; job.status = 'done' })
    .catch((e: Error) => {
      // Trainingsdaten gehören nicht ins Log – nur die Fehlermeldung
      logger.error(`Coach fehlgeschlagen: ${e.message}`)
      job.error = coachFailure(e, locale); job.status = 'error'
    })
  return Response.json({ job: id })
}

export const coachStatusHandler: PayloadHandler = async req => {
  if (!req.user) return fail('Nicht angemeldet', 401)
  const job = jobs.get(String(req.routeParams?.id ?? ''))
  // fremde Aufträge verhalten sich wie unbekannte
  if (!job || job.user !== String(req.user.id)) return fail('Auftrag unbekannt', 404)
  return Response.json({ status: job.status, ...(job.result ? { result: job.result } : {}), ...(job.error ? { error: job.error } : {}) })
}
