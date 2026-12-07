/* Live-Stand lesen (nur lesend): Katalog inkl. Skills, eigener Plan und Trainingsstand des eigenen Kontos
   von https://lever.offected.com nach art/out/live.json (nicht im Repo) – Grundlage, um erzeugte Pläne
   gegen die gepflegten Skills zu prüfen.

     read -s "LEVER_PASSWORD?Passwort: "; export LEVER_PASSWORD
     node scripts/fetch-live.ts <e-mail>

   Schickt einen leeren Sync (keine Einheiten, kein Stand, kein Plan) – der Server ändert dabei nichts. */
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.LEVER_URL ?? 'https://lever.offected.com'
const email = process.argv[2] ?? process.env.LEVER_EMAIL
const password = process.env.LEVER_PASSWORD
if (!email || !password) {
  console.error('Aufruf: LEVER_PASSWORD setzen, dann node scripts/fetch-live.ts <e-mail>')
  process.exit(1)
}

const json = async (r: Response) => {
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${r.status} ${d?.errors?.[0]?.message ?? d?.error ?? ''}`)
  return d
}
const login = await json(await fetch(`${BASE}/api/users/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
}))
const headers = { 'Content-Type': 'application/json', Authorization: `JWT ${login.token}` }
const sync = await json(await fetch(`${BASE}/api/sync`, {
  method: 'POST', headers,
  body: JSON.stringify({ since: null, catalogVersion: null, sessions: [], activities: [], deletedActivities: [], state: null }),
}))
mkdirSync('art/out', { recursive: true })
writeFileSync('art/out/live.json', JSON.stringify({ fetchedAt: new Date().toISOString(), ...sync }, null, 1))
const c = sync.catalog ?? {}
console.log(`art/out/live.json: ${c.skills?.length ?? 0} Skills, ${c.exercises?.length ?? 0} Übungen, ${c.progressions?.length ?? 0} Leitern, `
  + `Plan ${sync.plan ? `v${sync.plan.version} (${sync.plan.source})` : '– (Katalog)'}, ${sync.sessions?.length ?? 0} Einheiten`)
