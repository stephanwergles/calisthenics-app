/* Gemeinsames für Profil und Onboarding: Profil lesen/ändern, Zusammenfassungen der Zeilen,
   Sync-Status in einem Satz, App-Version. (Web: ProfileParts.tsx, DataView.tsx) */
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import type { Training } from '@lever/core/useTraining.ts'
import { BODYWEIGHT, type Equipment, type Profile } from '@lever/domain/model.ts'
import { intl, t as tr, tn, type Key } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'

/** Version aus dem App-Paket (Fallback: app.config.ts) */
export const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '–'

/** Profil lesen und ändern (legt es beim ersten Ändern mit Standardwerten an) */
export function useProfile(t: Training) {
  const profile = L.profileOf(t.ix, t.state)
  const change = (fn: (p: Profile) => Profile) => t.setState(st => ({ ...st, profile: fn(L.profileOf(t.ix, st)) }))
  return { profile, change }
}

/** Text zu einem Schlüssel, der evtl. nicht existiert (Erklärungen je Skill/Gerät) */
export const blurb = (key: string) => { const s = tr(key as Key); return s === key ? undefined : s }

const GEAR = L.GEAR_GROUPS.flatMap(g => g.items)
/** Gewählte Geräte (ohne Boden/Wand) in Gruppen-Reihenfolge */
export const gearOf = (p: Profile) => GEAR.filter(id => p.equipment.includes(id as Equipment))
/** Gerätenamen als Liste („Stange, Barren“) bzw. „Nur Boden und Wand“ */
export const gearList = (ids: string[], max = Infinity) => ids.length
  ? ids.slice(0, max).map(id => tr(`profile.gear.name.${id as L.GearId}`)).join(', ') + (ids.length > max ? ' …' : '')
  : tr('profile.gear.none')
/** Wochentage kurz in Wochenreihenfolge („Mo, Mi, So“) */
export const daysList = (p: Profile, sep = ', ') => L.WEEK_ORDER.filter(d => p.days.includes(d)).map(d => L.WEEKDAY_SHORT[d]).join(sep)

/** Zusammenfassungen für die Profil-Zeilen */
export function profileSummary(t: Training) {
  const p = L.profileOf(t.ix, t.state)
  const { skills, splits } = catalogData(t.ix.catalog)
  const names = p.goals.map(g => skills.find(s => s.id === g)?.name ?? g)
  const split = splits.find(x => x.id === p.split && x.themes.length === p.days.length)
  const gear = gearOf(p)
  return {
    goals: names.length ? names.join(' · ') : tr('profile.goals.none'),
    equipment: gear.length ? tr('profile.home.gear', { n: gear.length, total: GEAR.length, list: gearList(gear, 3) }) : tr('profile.gear.none'),
    days: tr('profile.days.summary', { days: daysList(p, ' · ') || tr('onboarding.days.note.none'), min: p.minutes })
      + (split ? ` · ${split.name}` : ''),
    body: p.bodyweightKg ? `${L.fmtNum(p.bodyweightKg)} kg` : tr('coach.body.none', { n: BODYWEIGHT.fallback }),
    assessment: p.assessment ? tr('profile.home.assessLast', { date: fmtDay(p.assessment.date) }) : tr('profile.home.assessNone'),
    tested: !!p.assessment,
  }
}

/** „21. Dezember“ */
export const fmtDay = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(intl(), { day: 'numeric', month: 'long' })

export const fmtSync = (iso: string | null) => {
  if (!iso) return tr('profile.sync.never')
  const d = new Date(iso)
  const same = d.toDateString() === new Date().toDateString()
  return same ? tr('profile.sync.today', { time: d.toLocaleTimeString(intl(), { hour: '2-digit', minute: '2-digit' }) })
    : d.toLocaleString(intl(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Sync-Zustand in einem Satz */
export const syncStatus = (s: Training['sync']) => s.phase === 'syncing' ? tr('profile.sync.syncing')
  : s.phase === 'offline' ? tr('profile.sync.offline')
  : s.phase === 'error' ? tr('profile.sync.error', { msg: s.error ?? tr('profile.sync.unknown') })
  : s.pending ? tn('profile.sync.pending', s.pending)
  : tr('profile.sync.done')

/** Sync-Zustand als kurzes Wort (Konto, Profil-Zeile) */
export type SyncState = 'synced' | 'syncing' | 'offline' | 'error' | 'pending'
export const syncState = (s: Training['sync']): SyncState => s.phase === 'syncing' ? 'syncing'
  : s.phase === 'offline' ? 'offline' : s.phase === 'error' ? 'error' : s.pending ? 'pending' : 'synced'

/** Abgleich auf Knopfdruck – mit Rückmeldung als Toast (automatische Läufe bleiben still) */
export async function manualSync(t: Training) {
  const r = await t.syncNow()
  if (r === 'ok') toast(tr('common.toast.synced'), 'success')
  else if (r === 'error') toast(tr('common.toast.syncFailed'), 'error')
}
