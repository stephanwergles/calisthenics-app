/* Neues Workout (Sheet aus Plan und Meine Workouts): aus einer Vorlage oder leer beginnen */
import { router } from 'expo-router'
import { t as tr } from '@lever/core/i18n/index.ts'
import { ChoiceSheet } from '@/screens/plan/choice-sheet'

export default function NewWorkoutScreen() {
  const go = (to: () => void) => { router.back(); to() }
  return (
    <ChoiceSheet title={tr('editor.newWorkout')} choices={[
      { icon: 'grid', title: tr('editor.fromTemplate'), sub: tr('editor.fromTemplateSub'),
        onPress: () => go(() => router.push({ pathname: '/templates', params: { kind: 'workout' } })) },
      { icon: 'plus', title: tr('editor.blank'), sub: tr('editor.blankSub'),
        onPress: () => go(() => router.push({ pathname: '/workouts/[id]', params: { id: 'new' } })) },
    ]} />
  )
}
