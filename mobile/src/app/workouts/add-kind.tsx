/* Hinzufügen im Workout: Übung oder Runden-Block (Sheet über dem Workout) */
import { router, useLocalSearchParams } from 'expo-router'
import { t as tr } from '@lever/core/i18n/index.ts'
import { ChoiceSheet } from '@/screens/plan/choice-sheet'

export default function AddKindScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const go = (to: () => void) => { router.back(); to() }
  return (
    <ChoiceSheet title={tr('editor.add')} sub={tr('editor.addSub')} choices={[
      { icon: 'plus', title: tr('editor.addExercise'), sub: tr('editor.addExerciseSub'),
        onPress: () => go(() => router.push({ pathname: '/workouts/add', params: { id } })) },
      { icon: 'sync', title: tr('editor.addCircuitTitle'), sub: tr('editor.addCircuitSub'),
        onPress: () => go(() => router.push({ pathname: '/workouts/circuit', params: { id, cid: 'new' } })) },
    ]} />
  )
}
