/* Challenges (Übersicht): nach Testart gruppiert (Max. Wiederholungen, Halten, Auf Zeit, Eigene),
   je Zeile Standbild der Übung, „Zuletzt vor 3 Wochen“ bzw. „Noch kein Versuch“, Gerät bzw. Regel
   und rechts der Bestwert groß. „+“ oben legt eine eigene Challenge an. */
import { Fragment } from 'react'
import { Pressable, View } from 'react-native'
import { router, Stack } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import type { Challenge } from '@lever/domain/model.ts'
import { useApp } from '@/state/app'
import { color, font, Icon, radius, SectionTitle, SheetScreen, sf, Text } from '@/ui'
import { Pic } from '@/screens/skills/shared'
import { useCloseModal, useIsFirst } from '@/screens/plan/parts'

export default function ChallengesScreen() {
  const { t } = useApp()
  const first = useIsFirst()
  const close = useCloseModal()
  const data = catalogData(t.ix.catalog)
  const groups = L.challengeGroups(L.allChallenges(data.challenges, t.state))
  const create = () => router.push('/challenges/edit')
  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon={sf('plus') as never} accessibilityLabel={tr('challenge.newChallenge')} onPress={create} />
        {first ? <Stack.Toolbar.Button icon={sf('close') as never} accessibilityLabel={tr('common.close')} onPress={close} /> : null}
      </Stack.Toolbar>
      <SheetScreen title={tr('challenge.title')} sub={tr('challenge.sub')}>
        {groups.map(g => (
          <View key={g.id}>
            <SectionTitle title={tr(`challenge.group.${g.id}`)} />
            <View style={{ borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, overflow: 'hidden' }}>
              {g.items.map((c, i) => (
                <Fragment key={c.id}>
                  {i > 0 && <View style={{ height: 1, backgroundColor: color.line, marginLeft: 86 }} />}
                  <ChallengeRow c={c} />
                </Fragment>
              ))}
            </View>
          </View>
        ))}
      </SheetScreen>
    </>
  )
}

function ChallengeRow({ c }: { c: Challenge }) {
  const { t } = useApp()
  const meta = catalogData(t.ix.catalog).meta
  const ex = c.exercise ? t.ix.exercises.get(c.exercise) : undefined
  const best = L.challengeBest(c, t.activities)
  const last = L.challengeAttempts(t.activities, c.id)[0]
  const value = best ? L.challengeValueParts(c, best.value!) : null
  const when = last ? tr('challenge.lastAttempt', { ago: L.fmtAgo(last.date, t.today) }) : tr('challenge.noBest')
  // eigene: Testart als Regel; Vorlagen: Gerät der Übung
  const detail = c.custom ? L.fmtChallengeRule(c) : L.exerciseEquipment(meta, c.exercise)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[c.name, when, detail, value ? `${tr('challenge.best')} ${value.n} ${value.unit}` : null].filter(Boolean).join(', ')}
      onPress={() => { platform().signals.haptic('tap'); router.push({ pathname: '/challenges/[id]', params: { id: c.id } }) }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 80, paddingVertical: 12, paddingLeft: 14, paddingRight: 12,
        backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
      {ex ? <Pic exercise={ex} /> : (
        <View style={{ width: 56, height: 56, borderRadius: 12, borderCurve: 'continuous', backgroundColor: color.card2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="figure" size={22} color={color.muted} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text variant="label" numberOfLines={2}>{c.name}</Text>
        <Text variant="small" numberOfLines={1}>{when}</Text>
        {detail ? <Text variant="small" numberOfLines={1}>{detail}</Text> : null}
      </View>
      {value && (
        <Text style={{ flexShrink: 0 }}>
          <Text style={{ fontFamily: font.display, fontSize: 26, color: color.text, fontVariant: ['tabular-nums'] }}>{value.n}</Text>
          <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.text }}>{` ${value.unit}`}</Text>
        </Text>
      )}
      <Icon name="right" size={13} color={color.muted} />
    </Pressable>
  )
}
