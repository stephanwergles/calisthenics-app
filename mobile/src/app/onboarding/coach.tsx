/* Onboarding › KI-Coach – einschalten (der Plan aus den Regeln gilt, bis die erste Auswertung da ist)
   oder ohne weiter: Planvorschlag bzw. Standard-Workouts auf den gewählten Tagen */
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { useApp } from '@/state/app'
import { CoachSettings } from '@/screens/coach/settings'
import { OnboardingClose } from '@/screens/onboarding/close'
import { useFinishOnboarding } from '@/screens/onboarding/state'

export default function Screen() {
  const { t, ps } = useApp()
  const finish = useFinishOnboarding()
  const plain = () => {
    const days = t.state.profile?.days ?? []
    if (!t.plan && days.length) t.savePlan(L.planForDays(t.baseCatalog, days))
    finish()
  }
  const suggest = ps.hasGoals && !!ps.suggestion
  return (
    <>
      <OnboardingClose />
      <CoachSettings next={{
        onDone: () => { if (suggest) { ps.accept(); finish() } else plain() },
        onSkip: () => (suggest ? router.push('/onboarding/suggestion') : plain()),
      }} />
    </>
  )
}
