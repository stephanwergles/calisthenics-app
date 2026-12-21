/* Eine Challenge: Regel als Satz, Figur der Übung, Bestwert (oder „Noch kein Bestwert.“), was vor
   dem Versuch gilt, bisherige Versuche (antippen = löschen) und unten „Versuch starten“ mit dem
   Ablauf in einem Satz. Eigene Challenges: Bearbeiten/Löschen im ⋯-Menü. */
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { ask, Button, color, ExerciseMedia, font, Icon, SheetScreen, Text } from '@/ui'
import { ModalToolbar, Rows, Section, useIsFirst } from '@/screens/plan/parts'

export default function ChallengeScreen() {
  const { t } = useApp()
  const first = useIsFirst()
  const { id } = useLocalSearchParams<{ id: string }>()
  const c = L.allChallenges(catalogData(t.ix.catalog).challenges, t.state).find(x => x.id === id)
  if (!c) return <SheetScreen title={tr('skills.notFound')} />
  const ex = c.exercise ? t.ix.exercises.get(c.exercise) : undefined
  const attempts = L.challengeAttempts(t.activities, c.id)
  const best = L.challengeBest(c, t.activities)
  const value = best ? L.challengeValueParts(c, best.value!) : null
  // Halten und „auf Zeit“ laufen mit Uhr, Wiederholungen zählst du per Tipp
  const hold = c.unit === 'seconds' && c.kind === 'max'
  const removeChallenge = async () => {
    if (!await ask({ title: tr('challenge.deleteChallengeTitle', { name: c.name }), message: tr('challenge.deleteChallengeMessage'), ok: tr('challenge.deleteChallenge'), destructive: true })) return
    router.back()
    t.setState(st => L.withoutChallenge(st, c.id))
  }
  const remove = async (aid: string) => {
    if (await ask({ title: tr('challenge.deleteTitle'), message: tr('challenge.deleteMessage'), ok: tr('challenge.delete'), destructive: true })) t.removeActivity(aid)
  }
  return (
    <>
      <ModalToolbar close={first} menuLabel={tr('editor.more')} menu={c.custom ? [
        { title: tr('challenge.editTitle'), icon: 'edit', onPress: () => router.push({ pathname: '/challenges/edit', params: { id: c.id } }) },
        { title: tr('challenge.deleteChallenge'), icon: 'trash', destructive: true, onPress: () => void removeChallenge() },
      ] : undefined} />
      <SheetScreen title={c.name} sub={L.fmtChallengeRule(c)}
        footer={
          <View style={{ gap: 12 }}>
            <Text variant="small" style={{ textAlign: 'center' }}>{hold ? tr('challenge.flowHold') : tr('challenge.flowTap')}</Text>
            <Button variant="primary" icon="play" title={tr('challenge.startAttempt')} onPress={() => router.push({ pathname: '/challenge-run', params: { id: c.id } })} />
          </View>
        }>
        {ex && <ExerciseMedia exercise={ex} style={{ width: '100%', aspectRatio: 1.4 }} />}

        {/* Bestwert – ohne Versuch als Satz statt „–“ */}
        <View style={{ gap: 6, marginTop: 8 }} accessible
          accessibilityLabel={value ? `${tr('challenge.best')}: ${value.n} ${value.unit}, ${L.fmtDate(best!.date)}` : `${tr('challenge.best')}: ${tr('challenge.bestNone')} ${tr('challenge.bestNoneSub')}`}>
          <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('challenge.best')}</Text>
          {value ? <>
            <Text>
              <Text style={{ fontFamily: font.displayBlack, fontSize: 44, lineHeight: 46, color: color.text, fontVariant: ['tabular-nums'] }}>{value.n}</Text>
              <Text style={{ fontFamily: font.display, fontSize: 18, color: color.text }}>{` ${value.unit}`}</Text>
            </Text>
            <Text variant="muted">{tr('challenge.bestOn', { date: L.fmtDate(best!.date) })}</Text>
          </> : <>
            <Text variant="label" style={{ fontSize: 17 }}>{tr('challenge.bestNone')}</Text>
            <Text variant="muted">{tr('challenge.bestNoneSub')}</Text>
          </>}
        </View>

        <View style={{ gap: 12, marginTop: 12 }}>
          <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('challenge.beforeAttempt')}</Text>
          {([['flame', tr('challenge.warmup')], ['info', tr('challenge.notCounted')]] as const).map(([icon, text]) => (
            <View key={icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Icon name={icon} size={16} color={color.muted} />
              <Text variant="body" style={{ flex: 1 }}>{text}</Text>
            </View>
          ))}
        </View>

        {attempts.length > 0 && <>
          <Section title={tr('challenge.attempts')} />
          <Rows rows={attempts.map(a => ({
            key: a.id, title: L.fmtChallengeValue(c, a.value!), subtitle: [L.fmtDate(a.date), a.note].filter(Boolean).join(' · '),
            tag: a.id === best?.id ? tr('challenge.best') : undefined, label: `${L.fmtChallengeValue(c, a.value!)}, ${L.fmtDate(a.date)}. ${tr('challenge.delete')}`,
            onPress: () => void remove(a.id),
          }))} />
        </>}
      </SheetScreen>
    </>
  )
}
