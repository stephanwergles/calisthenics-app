/* Konto: abgemeldet der Anmeldebereich (screens/auth), angemeldet der Sync-Status als Text (ohne
   Karte), genau ein Abgleich-Knopf (offline gesperrt), Anmeldung mit E-Mail und Abmelden, „Konto
   löschen“ abgesetzt ganz unten mit Folge-Satz. */
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import * as AppleAuthentication from 'expo-apple-authentication'
import { HEALTH_CONSENT } from '@lever/core/consent.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { UnsyncedError, type Training } from '@lever/core/useTraining.ts'
import { ask, Button, Card, color, font, Icon, ListGroup, SheetScreen, Text, type IconName } from '@/ui'
import { useApp } from '@/state/app'
import { SignInScreen } from '@/screens/auth'
import { fmtSync, manualSync, syncState, type SyncState } from './shared'

export { openPrivacy } from '@/screens/auth'

const STATE_ICON: Record<SyncState, IconName> = { synced: 'cloudDone', syncing: 'sync', offline: 'offline', error: 'warning', pending: 'sync' }

/** Konto löschen nach Rückfrage; Fehler als Toast */
export async function confirmDeleteAccount(t: Training) {
  const email = t.sync.account?.email
  if (!email) return
  if (!await ask({ title: tr('profile.deleteAsk.title'), message: tr('profile.deleteAsk.message', { email }), ok: tr('profile.deleteAccount'), destructive: true })) return
  try { await t.deleteAccount() } catch (e) { toast(tr('profile.deleteFailed', { msg: (e as Error).message }), 'error') }
}

export function AccountPage({ gate }: { gate?: boolean } = {}) {
  const { t } = useApp()
  const s = t.sync
  const [err, setErr] = useState<string | null>(null)

  if (s.account) {
    const syncing = s.phase === 'syncing'
    const signOut = async () => {
      if (!await ask({ title: tr('profile.signOutAsk.title'), message: tr('profile.signOutAsk.message'), ok: tr('profile.signOut') })) return
      try { await t.signOut() }
      catch (e) {
        if (!(e instanceof UnsyncedError)) { toast((e as Error).message, 'error'); return }
        if (await ask({ title: tr('profile.signOutUnsynced.title'), message: tr('profile.signOutUnsynced.message', { n: e.pending }), ok: tr('profile.signOutUnsynced.ok'), destructive: true }))
          await t.signOut({ force: true }).catch(x => toast((x as Error).message, 'error'))
      }
    }
    const state = syncState(s)
    const meta = [s.pending ? tn('profile.konto.waiting', s.pending) : null, tr('profile.konto.last', { when: fmtSync(s.lastSync) })].filter(Boolean).join(' · ')
    return (
      <SheetScreen title={tr('profile.konto.title')}>
        {/* Status als Text, ohne Karte – nicht anfassbar */}
        <View style={{ gap: 6 }} accessible accessibilityLiveRegion="polite">
          <Text variant="eyebrow">{tr('profile.konto.sync')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <Icon name={STATE_ICON[state]} size={22} color={state === 'error' ? color.danger : color.text} />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 20, lineHeight: 26, color: state === 'error' ? color.danger : color.text }}>{tr(`profile.konto.state.${state}`)}</Text>
          </View>
          <Text variant="body">{state === 'error' ? tr('profile.sync.error', { msg: s.error ?? tr('profile.sync.unknown') }) : tr(`profile.konto.text.${state}`)}</Text>
          {s.phase !== 'error' && s.error ? <Text variant="small" style={{ color: color.danger }}>{tr('profile.sync.rejected', { msg: s.error })}</Text> : null}
          <Text variant="small">{meta}</Text>
        </View>
        {/* der eine Abgleich-Knopf – ohne Netz gesperrt */}
        <Button variant="secondary" block title={syncing ? tr('profile.sync.syncing') : tr('profile.syncNow')} busy={syncing}
          disabled={s.phase === 'offline'} onPress={() => void manualSync(t)} style={{ marginTop: 6 }} />
        {s.consentMissing && (
          <Card>
            <Text variant="body" style={{ color: color.danger }}>{tr('profile.consentPaused')}</Text>
            <Button variant="primary" title={HEALTH_CONSENT.ok} onPress={() => void t.acceptHealthConsent().catch(e => setErr((e as Error).message))} />
          </Card>
        )}
        {err && <Text variant="muted" style={{ color: color.danger }} accessibilityLiveRegion="polite">{err}</Text>}

        <Text variant="eyebrow" style={{ marginTop: 20 }}>{tr('profile.konto.signIn')}</Text>
        <View style={{ gap: 2 }} accessible accessibilityLabel={`${tr('profile.email')}: ${s.account.email}. ${s.account.apple ? tr('profile.konto.viaApple') : tr('profile.konto.viaEmail')}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
            <Text variant="label">{tr('profile.email')}</Text>
            <Text variant="body" selectable numberOfLines={1} style={{ flexShrink: 1 }}>{s.account.email}</Text>
          </View>
          <Text variant="small">{s.account.apple ? tr('profile.konto.viaApple') : tr('profile.konto.viaEmail')}</Text>
        </View>
        <AppleLink />
        <ListGroup rows={[{ title: tr('profile.signOut'), icon: 'signOut', iconColor: color.muted, accessory: false, onPress: () => void signOut() }]} />

        {/* endgültig: abgesetzt ganz unten, mit Folge-Satz */}
        <View style={{ marginTop: 36, gap: 8 }}>
          <ListGroup rows={[{ title: tr('profile.deleteAccount'), icon: 'trash', danger: true, accessory: false, onPress: () => void confirmDeleteAccount(t) }]} />
          <Text variant="small" style={{ marginLeft: 4 }}>{tr('profile.konto.deleteNote')}</Text>
        </View>
      </SheetScreen>
    )
  }

  return <SignInScreen gate={gate} />
}

/** Apple-ID mit dem Konto verknüpfen: danach führt „Mit Apple fortfahren“ hierher – auch mit
    verborgener E-Mail-Adresse (die Apple sonst als neues Konto behandeln würde) */
function AppleLink() {
  const { t } = useApp()
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void AppleAuthentication.isAvailableAsync().then(setAvailable).catch(() => setAvailable(false)) }, [])
  if (!available || !t.sync.account) return null
  const linked = !!t.sync.account.apple
  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true)
    try { await fn(); toast(done, 'success') } catch (e) { if ((e as { code?: string }).code !== 'ERR_REQUEST_CANCELED') toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const link = () => run(async () => {
    const cred = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL] })
    if (!cred.identityToken) throw Object.assign(new Error(''), { code: 'ERR_REQUEST_CANCELED' })
    await t.setAppleLink(cred.identityToken)
  }, tr('profile.appleLinked'))
  const unlink = async () => {
    if (!await ask({ title: tr('profile.appleUnlinkAsk.title'), message: tr('profile.appleUnlinkAsk.message'), ok: tr('profile.appleUnlink'), destructive: true })) return
    await run(() => t.setAppleLink(null), tr('profile.appleUnlinked'))
  }
  return (
    <ListGroup rows={[linked
      ? { title: tr('profile.appleRow'), subtitle: tr('profile.appleRowLinked'), icon: 'apple', iconColor: color.muted, trailing: busy ? '…' : tr('profile.appleUnlink'), onPress: () => void unlink() }
      : { title: tr('profile.appleLink'), subtitle: tr('profile.appleLinkSub'), icon: 'apple', iconColor: color.muted, trailing: busy ? '…' : undefined, onPress: () => void link() }]} />
  )
}
