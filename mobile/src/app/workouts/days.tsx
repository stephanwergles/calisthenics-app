/* Tage ändern (Sheet aus dem Kontextmenü in Meine Workouts): Tage-Wähler „Im Plan am“, belegte Tage
   zeigen das Workout darunter und fragen vor dem Ersetzen. Gilt sofort. */
import { router, useLocalSearchParams } from 'expo-router'
import type { Weekday } from '@lever/domain/model.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, DayPicker } from '@/ui'
import { FormSheet } from '@/screens/training/parts'
import { dayItems, setWorkoutDay } from '@/screens/plan/workouts'

export default function DaysScreen() {
  const { t } = useApp()
  const { id } = useLocalSearchParams<{ id: string }>()
  const w = t.ix.workouts.get(id)
  if (!w || w.archived) return <FormSheet title={tr('editor.changeDays')} />
  return (
    <FormSheet title={tr('editor.changeDays')} sub={tr('editor.daysSub', { name: w.name })}
      footer={<Button variant="secondary" title={tr('editor.editDone')} onPress={() => router.back()} />}>
      <DayPicker items={dayItems(t, w)} onToggle={(d, on) => void setWorkoutDay(t, w, d as Weekday, on)} />
    </FormSheet>
  )
}
