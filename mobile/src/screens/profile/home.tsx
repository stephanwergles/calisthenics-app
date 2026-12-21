/* Profil: persönliche Zeile, „Insgesamt“ (antippbar → Log), drei Gruppen wie die iOS-Einstellungen
   (Grundlage für deinen Plan · Konto & Daten · App) plus Rechtliches, unten Wortmarke + Version.
   Graue Icons; Volt nur, wo gerade eine Handlung wartet (offene Einstufung, neuer Planvorschlag).
   Kein Sync-Knopf und kein „Konto löschen“ hier – beides steht im Konto. (Web: ProfileSheet, DataView) */
import { useState } from 'react'
import { View } from 'react-native'
import { router, type Href } from 'expo-router'
import * as DocumentPicker from 'expo-document-picker'
import * as Sharing from 'expo-sharing'
import { File, Paths } from 'expo-file-system'
import { HEALTH_CONSENT } from '@lever/core/consent.ts'
import * as L from '@lever/core/logic.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { ask, Button, Card, color, font, Icon, ListGroup, SheetScreen, Text, Wordmark, type ListRowProps } from '@/ui'
import { CloseButton } from '@/navigation'
import { useApp } from '@/state/app'
import { openPrivacy } from './account'
import { GroupLabel } from './parts'
import { APP_VERSION, fmtSync, profileSummary, syncState } from './shared'

const go = (path: string) => () => router.push(path as Href)
const grey = { iconColor: color.muted }

export function ProfileHome() {
  const { t, ps, coach, localeChoice } = useApp()
  const s = t.sync
  const sets = t.sessions.reduce((n, x) => n + x.sets.length, 0)
  const cardio = L.cardioOnly(t.activities).length
  const sum = profileSummary(t)
  const [dataMsg, setDataMsg] = useState<{ text: string; warn?: boolean } | null>(null)
  const streak = L.streakWeeks(t.sessions, t.today, t.state.phases)
  const me = t.sessions.length
    ? [streak ? tn('profile.home.streak', streak) : null, tn('profile.home.sessions', t.sessions.length)].filter(Boolean).join(' · ')
    : tr('profile.home.fresh')

  const exportJson = async () => {
    try {
      const file = new File(Paths.cache, `calisthenics-v2-${t.today}.json`)
      if (file.exists) file.delete()
      file.create()
      file.write(JSON.stringify(t.exportData(), null, 2))
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: tr('profile.home.export') })
      toast(tr('common.toast.exported'), 'success')
    } catch (e) { toast(tr('profile.exportFailed', { msg: (e as Error).message }), 'error') }
  }
  const importV1 = async () => {
    try {
      // der Hinweis zum Ersetzen steht direkt vor der Dateiauswahl
      if (!await ask({ title: tr('profile.v1.askTitle'), message: `${tr('profile.v1.hint')}\n\n${tr('profile.v1.askMessage')}`, ok: tr('profile.v1.pick') })) return
      const r = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true })
      if (r.canceled || !r.assets[0]) return
      const v1 = JSON.parse(await new File(r.assets[0].uri).text())
      if (!v1 || typeof v1.log !== 'object') throw new Error(tr('profile.v1.notV1'))
      const res = await t.importV1(v1)
      toast(tr('common.toast.imported'), 'success')
      setDataMsg({ text: [
        tr('profile.v1.imported', { sessions: res.sessions, sets: res.sets, activities: res.activities }),
        ...(res.dropped.length ? [tr('profile.v1.dropped', { n: res.dropped.length })] : []),
        ...res.warnings.map(w => tr('profile.v1.hint1', { msg: w })),
      ].join('\n') })
    } catch (e) { setDataMsg({ text: tr('profile.v1.failed', { msg: (e as Error).message }), warn: true }) }
  }

  // „Neuen Plan vorschlagen“: hervorgehoben, sobald sich seit dem letzten Plan etwas geändert hat
  const pending = ps.suggestion ?? ps.hidden
  const suggestRow: ListRowProps = !ps.hasGoals
    ? { title: tr('profile.home.suggest'), subtitle: tr('profile.home.suggestNoGoals'), icon: 'calendar', ...grey, onPress: () => { router.dismissAll(); router.navigate('/skills') } }
    : pending
    ? { title: tr('profile.home.suggest'), subtitle: tr('profile.home.suggestReady'), icon: 'calendar', ...grey, trailing: tr('profile.home.suggestLook'), trailingAccent: true,
        onPress: () => { if (!ps.suggestion) ps.show(); router.push('/suggestion') } }
    // nichts Neues: zeigt „Dein Plan passt schon.“ mit der Woche
    : { title: tr('profile.home.suggest'), subtitle: tr('profile.home.suggestNone'), icon: 'calendar', ...grey, onPress: () => router.push('/suggestion') }

  return (
    <>
      <CloseButton />
      <SheetScreen title={tr('profile.title')} sub={me}>
        {/* Insgesamt – antippbar zum Log */}
        <Card onPress={() => { router.dismissAll(); router.navigate('/log') }}
          label={tr('profile.home.progressA11y', { sessions: t.sessions.length, sets, cardio })} style={{ paddingVertical: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="eyebrow">{tr('profile.home.total')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: color.text }}>{tr('profile.home.progress')}</Text>
              <Icon name="right" size={12} color={color.muted} />
            </View>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {[[t.sessions.length, tr('profile.stats.sessions')], [sets, tr('profile.stats.sets')], [cardio, tr('profile.stats.cardio')]].map(([v, label]) => (
              <View key={String(label)} style={{ flex: 1, gap: 0 }}>
                <Text variant="num" selectable>{v}</Text>
                <Text variant="small">{label}</Text>
              </View>
            ))}
          </View>
        </Card>
        {!t.persistent && <Text variant="small" style={{ color: color.danger }}>{tr('profile.notPersistent')}</Text>}

        <GroupLabel title={tr('profile.home.basis')} />
        <ListGroup rows={[
          { title: tr('profile.row.goals'), subtitle: sum.goals, icon: 'target', ...grey, onPress: () => { router.dismissAll(); router.navigate('/skills') } },
          { title: tr('profile.row.equipment'), subtitle: sum.equipment, subtitleLines: 1, icon: 'dumbbell', ...grey, onPress: go('/profile/equipment') },
          { title: tr('profile.row.days'), subtitle: sum.days, icon: 'calendar', ...grey, onPress: go('/profile/days') },
          { title: tr('profile.row.assessment'), subtitle: sum.assessment, icon: 'gauge', ...grey, onPress: go('/profile/assessment'),
            ...(sum.tested ? {} : { trailing: tr('profile.home.assessNow'), trailingAccent: true }) },
          { title: tr('coach.body.row'), subtitle: sum.body, icon: 'user', ...grey, onPress: go('/profile/body') },
          { title: tr('coach.title'), subtitle: tr('coach.row.sub'), trailing: tr(coach.on ? 'coach.row.on' : 'coach.row.off'), icon: 'bolt', ...grey, onPress: go('/profile/coach') },
          suggestRow,
        ]} />
        <Text variant="small" style={{ marginLeft: 4 }}>{tr('profile.home.basisHint')}</Text>

        <GroupLabel title={tr('profile.home.accountData')} />
        {s.account && s.consentMissing && (
          <Card>
            <Text variant="body" style={{ color: color.danger }}>{tr('profile.consentPaused')}</Text>
            <Button variant="primary" title={HEALTH_CONSENT.ok} onPress={() => void t.acceptHealthConsent().catch(e => toast((e as Error).message, 'error'))} />
          </Card>
        )}
        <ListGroup rows={[
          s.account
            ? { title: tr('profile.accountRow'), subtitle: `${s.account.email}\n${tr('profile.home.accountStatus', { status: tr(`profile.konto.state.${syncState(s)}`), when: fmtSync(s.lastSync) })}`,
                icon: 'user', ...grey, onPress: go('/profile/account') }
            : { title: tr('profile.signInRow'), subtitle: tr('profile.signInRowSub'), icon: 'user', ...grey, onPress: go('/profile/account') },
          // sofortige Aktionen: ohne Chevron
          { title: tr('profile.home.export'), subtitle: tr('profile.home.exportSub'), icon: 'share', ...grey, accessory: false, onPress: () => void exportJson() },
          { title: tr('profile.home.import'), icon: 'import', ...grey, accessory: false, onPress: () => void importV1() },
        ]} />
        {dataMsg && <Text variant="small" accessibilityLiveRegion="polite" style={{ color: dataMsg.warn ? color.danger : color.muted, marginLeft: 4 }}>{dataMsg.text}</Text>}

        <GroupLabel title={tr('profile.home.app')} />
        <ListGroup rows={[
          { title: tr('profile.row.language'), trailing: tr(`profile.language.${localeChoice}`), icon: 'globe', ...grey, onPress: go('/profile/language') },
          { title: tr('profile.feedbackRow.title'), icon: 'feedback', ...grey, onPress: go('/profile/feedback') },
        ]} />

        <GroupLabel title={tr('profile.home.legal')} />
        <ListGroup rows={[
          { title: tr('profile.home.notice'), icon: 'stethoscope', ...grey, onPress: go('/profile/notice') },
          { title: tr('common.privacy'), icon: 'privacy', ...grey, onPress: openPrivacy },
        ]} />

        {/* Marke und Version – Erkennungszeichen, welcher Stand läuft */}
        <View style={{ alignItems: 'center', gap: 8, marginTop: 28 }} accessible accessibilityLabel={`Lever ${tr('profile.footer', { v: APP_VERSION })}`}>
          <Wordmark height={18} />
          <Text variant="small" selectable>{tr('profile.footer', { v: APP_VERSION })}</Text>
        </View>
      </SheetScreen>
    </>
  )
}
