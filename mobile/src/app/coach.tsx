/* Auswertung des KI-Coachs – Modal; Inhalt in screens/coach/report.tsx */
import { router, Stack } from 'expo-router'
import { CloseButton, stackScreenOptions } from '@/navigation'
import { CoachReportPage } from '@/screens/coach/report'

export default function Screen() {
  return (
    <>
      <Stack.Screen options={{ ...stackScreenOptions, headerShown: true }} />
      <CloseButton onPress={() => router.back()} />
      <CoachReportPage />
    </>
  )
}
