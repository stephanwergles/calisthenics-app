/* Log-Tab: Verlauf (Monat mit Kalender, Bilanz, Feed nach Wochen) und Fortschritt pro Übung.
   Oben rechts „+“ (Cardio eintragen – für den gewählten Tag, sonst heute) neben dem Profil.
   (Web: src/client/components/HistoryView.tsx) */
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { activeSessionId } from '@lever/core/useTraining.ts'
import { useApp } from '@/state/app'
import { TabHeader } from '@/navigation'
import { GUTTER, Segmented, space, Text } from '@/ui'
import { Month } from './month'
import { Progress } from './progress'

type Sub = 'cal' | 'prog'

export function Log() {
  const { t } = useApp()
  const [sub, setSub] = useState<Sub>('cal')
  const [month, setMonth] = useState(t.today.slice(0, 7))
  const [selected, setSelected] = useState<string | null>(null)
  const syncError = !!t.sync.account && t.sync.phase === 'error'
  // laufendes Training zählt erst mit „Fertig“
  const running = t.active ? activeSessionId(t.active) : undefined
  const total = t.sessions.filter(s => L.isTrained(s) && s.id !== running).length
  const addCardio = () => router.push({ pathname: '/activity', params: { date: selected ?? t.today } })
  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40, gap: space.lg }}>
        <View style={{ gap: 6 }}>
          <Text variant="eyebrow" style={{ fontSize: 12 }}>
            {sub === 'cal' ? tn('history.totalSessions', total) : tr('history.perExercise')}
          </Text>
        </View>
        <Segmented<Sub> label={tr('history.view')} value={sub} onChange={setSub}
          options={[{ id: 'cal', title: tr('history.month') }, { id: 'prog', title: tr('history.progress') }]} />
        {sub === 'cal'
          ? <Month t={t} month={month} setMonth={setMonth} selected={selected} setSelected={setSelected} onProgress={() => setSub('prog')} />
          : <Progress t={t} />}
      </ScrollView>
      <TabHeader title={tr('history.title')} syncError={syncError} action={{ icon: 'plus', label: tr('history.addCardio'), onPress: addCardio }} />
    </>
  )
}
