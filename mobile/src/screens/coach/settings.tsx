/* Profil › KI-Coach: Einwilligung (mit Text, wohin die Daten gehen), Pläne automatisch übernehmen, ausschalten.
   Dieselbe Seite dient im Onboarding als letzter Schritt (`next`). */
import { useState } from 'react'
import { Switch } from 'react-native'
import { router } from 'expo-router'
import { AI_CONSENT } from '@lever/core/consent.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { useApp } from '@/state/app'
import { ask, Button, color, ListGroup, SheetScreen, Text } from '@/ui'
import { openPrivacy } from '@/screens/profile/account'
import { useProfile } from '@/screens/profile/shared'
import { reportDate } from './card'

export function CoachSettings({ next }: { next?: { onDone: () => void; onSkip: () => void } }) {
  const { t, coach } = useApp()
  const { profile, change } = useProfile(t)
  const [busy, setBusy] = useState(false)
  const set = async (on: boolean) => {
    if (!on && !await ask({ title: tr('coach.turnOffAsk.title'), message: tr('coach.turnOffAsk.message'), ok: tr('coach.turnOffAsk.ok'), destructive: true })) return
    setBusy(true)
    try { await t.setAiConsent(on); toast(tr(on ? 'coach.turnedOn' : 'coach.turnedOff'), 'success'); if (on) next?.onDone() }
    catch (e) { toast((e as Error).message, 'error') }
    finally { setBusy(false) }
  }

  if (!coach.possible) return (
    <SheetScreen title={tr('coach.title')}>
      <Text variant="body">{tr('coach.signInFirst')}</Text>
      <Button variant="primary" icon="user" title={tr('profile.signInRow')} onPress={() => router.push('/profile/account')} />
    </SheetScreen>
  )
  if (!coach.on) return (
    <SheetScreen title={next ? tr('coach.title') : AI_CONSENT.title}
      footer={<>
        <Button variant="primary" size="lg" icon="check" title={AI_CONSENT.ok} busy={busy} onPress={() => void set(true)} />
        {next && <Button title={tr('coach.onboarding.without')} onPress={next.onSkip} />}
      </>}>
      <Text variant="body" selectable>{AI_CONSENT.text}</Text>
      <Text variant="muted">{tr('coach.how')}</Text>
      <Button variant="ghost" icon="privacy" title={tr('common.privacy')} onPress={openPrivacy} />
    </SheetScreen>
  )
  return (
    <SheetScreen title={tr('coach.title')} sub={coach.report ? tr('coach.updated', { date: reportDate(coach.report.at) }) : tr('coach.noPlan')}>
      <ListGroup rows={[
        { title: tr('coach.auto'), subtitle: tr('coach.autoSub'), accessory: (
          <Switch accessibilityLabel={tr('coach.auto')} value={!coach.confirm} trackColor={{ true: color.accent, false: color.card2 }} thumbColor={color.chalk}
            onValueChange={on => change(p => { const { confirmPlans: _, ...rest } = p; return on ? rest : { ...rest, confirmPlans: true } })} />
        ) },
      ]} />
      <Button icon="sync" title={!coach.busy ? tr('coach.replan') : tr(coach.report ? 'coach.running' : 'coach.runningFirst')} busy={coach.busy} disabled={!profile.days.length} onPress={coach.run} />
      {coach.busy && <Text variant="muted">{tr('coach.runningSub')}</Text>}
      <Text variant="muted">{tr('coach.how')}</Text>
      <Button variant="ghost" icon="privacy" title={tr('common.privacy')} onPress={openPrivacy} />
      <Button variant="danger" icon="close" title={tr('coach.turnOff')} busy={busy} onPress={() => void set(false)} />
    </SheetScreen>
  )
}
