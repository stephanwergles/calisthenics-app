'use client'
/* KI-Coach in der App: wertet von selbst neu aus, wenn trainiert wurde oder sich Ziele, Tage,
   Ausrüstung oder Phasen geändert haben, und übernimmt den geprüften Plan (oder legt ihn zur
   Bestätigung vor). Gerechnet wird auf dem Server (src/coach) – hier stehen nur Zeitpunkt,
   Abfragen und Übernehmen. Ohne Konto, Einwilligung oder Netz bleibt alles beim Regelwerk.

   Übernommen wird nie mitten im Training und nicht an einem Tag, an dem schon trainiert wurde:
   das heutige Workout soll nicht nachträglich andere Übungen zeigen. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyCoach, coachBasis, coachRules, coachStale, type CoachResult, type CoachUser } from './coach.ts'
import * as api from './api.ts'
import { AI_CONSENT_VERSION } from './consent.ts'
import { catalogData } from './data.ts'
import { getLocale, t as tr } from './i18n/index.ts'
import * as L from './logic.ts'
import { platform } from './platform.ts'
import { toast } from './toast.ts'
import type { PlanSuggestion } from './usePlanSuggestion.ts'
import type { Training } from './useTraining.ts'

/** am Gerät gemerkt (kv „coach“): laufender Auftrag, wartendes Ergebnis, letzter Versuch */
interface Saved {
  /** version = Planversion beim Start: danach bearbeitet → das Ergebnis würde Änderungen überschreiben */
  job?: { id: string; at: number; basis: string; version: number }
  result?: CoachResult & { basis: string; version: number }
  /** Stand, für den zuletzt ausgewertet wurde – derselbe Stand löst nicht noch einmal aus */
  tried?: string
  /** letzte Auswertung, auch wenn ihr Plan nicht übernommen wurde */
  report?: CoachResult['report']
  error?: string
}
const QUIET_MS = 8000        // so lange Ruhe nach der letzten Änderung (Ziele werden oft zu mehreren gewählt)
const POLL_MS = 3000
const JOB_MAX_MS = 6 * 60_000
const RETRY_MS = 10 * 60_000   // Abgleich klappte nicht: so lange nicht von selbst wiederholen

export function useCoach(t: Training, ps: PlanSuggestion) {
  const [saved, setSaved] = useState<Saved | null>(null)
  const ref = useRef<Saved>({})
  const save = useCallback((patch: Partial<Saved>) => {
    ref.current = { ...ref.current, ...patch }
    setSaved(ref.current); void platform().db.kvSet('coach', ref.current)
  }, [])
  const account = t.sync.account?.id ?? null
  // nach dem Laden und bei Kontowechsel neu lesen (Abmelden leert den Speicher)
  useEffect(() => {
    if (!t.loaded) return
    let stop = false
    void platform().db.kvGet<Saved>('coach').then(s => { if (!stop) { ref.current = s ?? {}; setSaved(ref.current) } })
    return () => { stop = true }
  }, [t.loaded, account])

  const on = account !== null && t.consent.ai === AI_CONSENT_VERSION
  const data = catalogData(t.ix.catalog)
  const user = useMemo((): CoachUser => ({ ix: t.ix, user: t.state, sessions: t.sessions, activities: t.activities, today: t.today, meta: data.meta, skills: data.skills }),
    [t.ix, t.state, t.sessions, t.activities, t.today, data])
  const basis = useMemo(() => coachBasis(user.ix, user.user, user.today), [user])
  const lastChange = useMemo(() => Math.max(0, ...t.sessions.filter(L.isTrained).map(s => s.updatedAt ?? 0)), [t.sessions])
  const sig = `${basis}·${lastChange}`

  const result = saved?.result, job = saved?.job
  const report = result?.report ?? [t.plan?.coach, saved?.report].filter(r => !!r).sort((a, b) => b!.at - a!.at)[0] ?? null
  const stale = coachStale(report && { at: report.at, basis: report.basis }, basis, t.sessions)
  const [starting, setStarting] = useState(false)
  const notBefore = useRef(0)
  const version = t.plan?.version ?? 0

  /** Auswertung starten; vorher abgleichen, damit der Server denselben Stand sieht */
  const run = useCallback(async (opts: { manual?: boolean } = {}) => {
    if (starting || ref.current.job) return
    setStarting(true)
    try {
      let synced = await t.syncNow()
      if (synced === 'skipped') { await new Promise(r => setTimeout(r, 2500)); synced = await t.syncNow() }
      if (synced !== 'ok') { notBefore.current = Date.now() + RETRY_MS; if (opts.manual) toast(tr('common.toast.syncFailed'), 'error'); return }
      const id = await api.startCoach(t.today, getLocale())
      save({ job: { id, at: Date.now(), basis, version }, tried: sig, error: undefined })
    } catch (e) {
      // derselbe Stand wird nicht von selbst wiederholt – neu auswerten geht jederzeit von Hand
      save({ tried: sig, error: (e as Error).message })
      if (opts.manual) toast((e as Error).message, 'error')
    } finally { setStarting(false) }
  }, [starting, t.syncNow, t.today, basis, version, sig, save])

  // von selbst: Stand geändert, Ruhe eingekehrt, gerade kein Training und keine Trainingspause
  const due = on && !!saved && !job && !starting && !t.active && stale && saved.tried !== sig
    && L.profileOf(t.ix, t.state).days.length > 0 && !L.restingPhase(t.state, t.today)
  // ohne Netz verschoben: beim Zurückkehren in die App neu versuchen
  const [woken, wake] = useState(0)
  useEffect(() => platform().onForeground(() => wake(n => n + 1)), [])
  useEffect(() => {
    if (!due) return
    const id = setTimeout(() => { if (platform().online() && Date.now() >= notBefore.current) void run() }, QUIET_MS)
    return () => clearTimeout(id)
  }, [due, sig, run, woken])

  // laufenden Auftrag abfragen – auch nach einem Neustart der App
  useEffect(() => {
    if (!on || !job) return
    let stop = false, timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const r = await api.coachJob(job.id)
        if (stop) return
        if (r.status === 'done' && r.result) { save({ job: undefined, result: { ...r.result, basis: job.basis, version: job.version }, report: r.result.report, error: undefined }); return }
        if (r.status === 'error') { save({ job: undefined, error: r.error ?? tr('coach.failed') }); return }
      } catch (e) {
        if (stop) return
        // Auftrag unbekannt (Server neu gestartet): Stand gilt wieder als offen
        if ((e as { status?: number }).status === 404) { save({ job: undefined, tried: undefined }); return }
      }
      if (Date.now() - job.at > JOB_MAX_MS) { save({ job: undefined, error: tr('coach.failed') }); return }
      timer = setTimeout(() => void tick(), POLL_MS)
    }
    timer = setTimeout(() => void tick(), POLL_MS)
    return () => { stop = true; clearTimeout(timer) }
  }, [on, job?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ergebnis in Plan und Vergleich übersetzen – immer gegen den aktuellen Stand
  const pending = useMemo(() => {
    if (!result) return null
    const rules = coachRules(user)
    const next = applyCoach(t.ix, t.state, t.plan ?? L.planFromCatalog(t.baseCatalog), rules, result)
    const diff = L.planDiff(t.ix, t.state, next.plan)
    return { ...next, diff, changes: diff.reduce((n, d) => n + d.changes.filter(c => c.kind !== 'bleibt').length, 0) }
  }, [result, user, t.plan, t.baseCatalog]) // eslint-disable-line react-hooks/exhaustive-deps

  const trainedToday = t.sessions.some(s => s.date === t.today && L.isTrained(s))
  const blocked = t.active ? 'session' as const : trainedToday ? 'today' as const : null
  const confirm = !!t.state.profile?.confirmPlans

  const accept = useCallback(() => {
    if (!pending || !result) return
    // Eingaben auf Gerät und Server können sich unterscheiden (z. B. Zeitzone) – es zählt der hiesige Stand
    const plan = { ...pending.plan, coach: { ...result.report, basis: result.basis } }
    if (pending.user !== t.state) t.setState(st => ({ ...st, current: { ...st.current, ...pending.user.current } }))
    ps.apply(plan, tr('coach.applied'))
    save({ result: undefined, report: plan.coach })
  }, [pending, result, t.state, t.setState, ps, save])
  const reject = useCallback(() => { if (result) save({ result: undefined, report: { ...result.report, basis: result.basis } }) }, [result, save])

  useEffect(() => {
    if (!on || !result) return
    // inzwischen andere Ziele, Tage oder Geräte: dieser Plan passt nicht mehr, neu auswerten
    if (result.basis !== basis) { save({ result: undefined }); return }
    if (result.version !== version) {
      // auf einem anderen Gerät schon übernommen – oder der Plan wurde inzwischen von Hand geändert: neu auswerten
      const applied = (t.plan?.coach?.at ?? 0) >= result.report.at
      save(applied ? { result: undefined } : { result: undefined, report: undefined, tried: undefined })
      return
    }
    if (!confirm && !blocked) accept()
  }, [on, result, basis, version, confirm, blocked, accept, save]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    /** Konto vorhanden – Voraussetzung */
    possible: account !== null,
    on, report, run: () => void run({ manual: true }),
    busy: starting || !!job, error: saved?.error ?? null,
    /** Plan wartet: auf Bestätigung oder auf das Ende von Training bzw. Tag */
    pending: on ? pending : null, blocked, confirm, accept, reject,
    /** der Coach führt den Plan – Vorschläge aus dem Regelwerk bleiben dann aus */
    leads: on && !!report && !saved?.error,
  }
}
export type Coach = ReturnType<typeof useCoach>
