/* Plattform-Adapter für die Browser-Fassung der App (nur Entwicklung: Screens im Browser ansehen,
   z. B. für Paraframe). Daten in localStorage, keine Signale. Die echte App nutzt platform.ts. */
import { LogBox } from 'react-native'
import { setPlatform, type Platform, type PlatformDb, type Store } from '@lever/core/platform.ts'
import { AI_CONSENT_VERSION, DISCLAIMER_VERSION, HEALTH_CONSENT_VERSION } from '@lever/core/consent.ts'
import demo from './web-demo.generated.json'

const ls = typeof localStorage !== 'undefined' ? localStorage : null
const read = <T,>(k: string, d: T): T => { try { const v = ls?.getItem(k); return v ? JSON.parse(v) as T : d } catch { return d } }
const write = (k: string, v: unknown) => { try { if (v === undefined) ls?.removeItem(k); else ls?.setItem(k, JSON.stringify(v)) } catch { /* egal */ } }
const rows = (s: Store) => read<Record<string, unknown>>(`lever:rows:${s}`, {})

/* Erfundene Daten (scripts/web-demo.js) beim ersten Aufruf oder mit ?reset: Hinweise bestätigt, Demo-Konto,
   7 Wochen Training – die App öffnet direkt auf „Heute“ */
function seed() {
  if (!ls) return
  const reset = typeof location !== 'undefined' && new URLSearchParams(location.search).has('reset')
  if (ls.getItem('lever:seeded') && !reset) return
  Object.keys(ls).filter(k => k.startsWith('lever:')).forEach(k => ls.removeItem(k))
  write('lever:rows:sessions', Object.fromEntries(demo.sessions.map(x => [x.id, x])))
  write('lever:rows:activities', Object.fromEntries(demo.activities.map(x => [x.id, x])))
  write('lever:kv:state', demo.state)
  write('lever:kv:plan', demo.plan)
  write('lever:kv:consent', { disclaimer: DISCLAIMER_VERSION, health: HEALTH_CONSENT_VERSION, ai: AI_CONSENT_VERSION })
  write('lever:kv:account', { email: 'demo@lever.app', id: 'demo', healthConsent: HEALTH_CONSENT_VERSION })
  write('lever:kv:meta', { lastSync: new Date().toISOString(), catalogVersion: null })
  ls.setItem('lever:seeded', '1')
}
seed()
// Icons im Browser: Material Symbols (die App nutzt SF Symbols); nur diese Entwicklungs-Fassung lädt von außen
if (typeof document !== 'undefined' && !document.getElementById('material-symbols')) {
  const l = document.createElement('link'); l.id = 'material-symbols'; l.rel = 'stylesheet'
  l.href = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400..700,0..1,0&display=block'
  document.head.appendChild(l)
}
LogBox.ignoreAllLogs()   // keine Entwickler-Hinweise über den Screens

const db: PlatformDb = {
  persistent: async () => true,
  async getAll<T>(store: Store) { return Object.values(rows(store)) as T[] },
  async put(store, value) { write(`lever:rows:${store}`, { ...rows(store), [value.id]: value }) },
  async remove(store, id) { const r = rows(store); delete r[id]; write(`lever:rows:${store}`, r) },
  async kvGet<T>(key: string) { return read<T | undefined>(`lever:kv:${key}`, undefined) },
  async kvSet(key, value) { write(`lever:kv:${key}`, value) },
}

export const webPlatform: Platform = {
  name: 'ios',   // so sehen die Screens aus wie auf dem iPhone (Texte, Abstände je Plattform)
  db,
  prefs: { get: k => ls?.getItem(`lever:pref:${k}`) ?? null, set: (k, v) => { if (v === null) ls?.removeItem(`lever:pref:${k}`); else ls?.setItem(`lever:pref:${k}`, v) } },
  online: () => false,
  onOnlineChange: () => () => undefined,
  onForeground: () => () => undefined,
  systemLanguage: () => 'de-DE',
  api: { base: () => 'http://127.0.0.1:9', credentials: 'omit', tokenAuth: true, getToken: async () => null, setToken: async () => undefined },
  signals: { prime: () => undefined, alarm: () => undefined, haptic: () => undefined, restEnd: async () => undefined, keepAwake: async () => undefined },
}
setPlatform(webPlatform)
