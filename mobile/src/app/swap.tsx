/* Workout tauschen – nur für heute, der Plan bleibt. Je Workout: Auswahlkreis, Name mit „Heute
   geplant“ bzw. „Längste Pause“, Schwerpunkt und nächster Plantag, Umfang und letzte Einheit.
   Antippen wählt und schließt; „Plan bearbeiten“ führt in den Plan-Tab. */
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { useApp } from '@/state/app'
import { Button, color, font, Icon, radius, Text } from '@/ui'
import { FormSheet } from '@/screens/training/parts'

export default function SwapScreen() {
  const { t } = useApp()
  const pick = (id: string) => { platform().signals.haptic('tap'); t.chooseWorkout(id); router.back() }
  const options = L.swapOptions(t.ix, t.sessions, t.today)
  return (
    <FormSheet title={tr('training.swap.title')} sub={tr('training.swap.sub')}
      footer={
        <View style={{ alignItems: 'center' }}>
          <Button variant="ghost" icon="right" title={tr('training.swap.edit')} onPress={() => { router.back(); router.navigate('/plan') }} />
        </View>
      }>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {options.map(o => {
          const on = o.workout.id === t.workout
          const planned = o.planned ? (() => { const d = L.fmtDayColumn(o.planned); return tr('training.swap.planned', { day: `${d.weekday} ${d.day}` }) })() : null
          const line1 = [o.focus, o.tag === 'today' ? null : planned].filter(Boolean).join(' · ')
          const line2 = [
            tn('training.plan.exercises', o.exercises),
            o.minutes ? tr('training.swap.approx', { min: o.minutes }) : null,
            o.last ? tr('training.swap.last', { ago: L.fmtAgo(o.last, t.today) }) : tr('training.swap.never'),
          ].filter(Boolean).join(' · ')
          const tag = o.tag === 'today' ? tr('training.swap.today') : o.tag === 'longest' ? tr('training.swap.longest') : null
          return (
            <Pressable key={o.workout.id} onPress={() => pick(o.workout.id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              accessibilityLabel={[o.workout.name, tag, line1, line2].filter(Boolean).join(', ')}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 12, paddingHorizontal: 14,
                borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1,
                borderColor: on ? color.accentLine : color.line,
                backgroundColor: pressed ? color.card2 : on ? color.accentDim : color.card,
              })}>
              <View style={{
                width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? color.accent : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: color.controlLine,
              }}>
                {on ? <Icon name="check" size={13} color={color.onAccent} weight="bold" /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <Text variant="title" style={{ fontSize: 20 }}>{o.workout.name}</Text>
                  {tag ? <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.text }}>{tag}</Text> : null}
                </View>
                {line1 ? <Text variant="small">{line1}</Text> : null}
                <Text variant="small">{line2}</Text>
              </View>
            </Pressable>
          )
        })}
      </View>
    </FormSheet>
  )
}
