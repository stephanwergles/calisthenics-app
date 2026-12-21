/* Onboarding › Schritt 5: Dein Plan – „Später“ und Schließen starten ohne Plan (Heute zeigt dann
   den Leerzustand), „Plan übernehmen“ schreibt den Vorschlag. */
import { router, type Href } from 'expo-router'
import { PlanResult } from '@/screens/onboarding/plan'
import { OnboardingClose } from '@/screens/onboarding/close'
import { useFinishOnboarding } from '@/screens/onboarding/state'

export default function Screen() {
  const finish = useFinishOnboarding()
  return (
    <>
      <OnboardingClose />
      <PlanResult onboarding onDone={() => finish()} onChange={() => router.dismissTo('/onboarding/goals')}
        go={step => router.dismissTo(`/onboarding/${step}` as Href)} />
    </>
  )
}
