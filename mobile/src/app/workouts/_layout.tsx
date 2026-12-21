/* Meine Workouts: eigener Stack im Modal. Liste → Workout → Übung hinzufügen / Umbenennen als
   Push-Seiten; Sätze und Reihenfolge einer Übung, „Hinzufügen“ und „Tage ändern“ als Sheets. */
import { Stack } from 'expo-router'
import { formSheet, stackScreenOptions } from '@/navigation'

export default function Layout() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      <Stack.Screen name="slot" options={formSheet([0.5, 0.75])} />
      <Stack.Screen name="add-kind" options={formSheet([0.38, 0.6])} />
      <Stack.Screen name="days" options={formSheet([0.32, 0.5])} />
    </Stack>
  )
}
