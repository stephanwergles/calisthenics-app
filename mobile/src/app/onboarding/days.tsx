/* Onboarding › Schritt 4: Tage und Dauer, weiter zu „Dein Plan“ */
import { router, type Href } from 'expo-router'
import { OnboardingDaysPage } from '@/screens/profile/days'
import { OnboardingClose } from '@/screens/onboarding/close'

export default function Screen() {
  return (
    <>
      <OnboardingClose />
      <OnboardingDaysPage onNext={() => router.push('/onboarding/suggestion')} onSplit={() => router.push('/onboarding/split' as Href)} />
    </>
  )
}
