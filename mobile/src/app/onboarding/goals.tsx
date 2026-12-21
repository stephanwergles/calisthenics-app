/* Onboarding › Schritt 1: Ziele */
import { router } from 'expo-router'
import { OnboardingGoals } from '@/screens/onboarding/goals'
import { OnboardingClose } from '@/screens/onboarding/close'

export default function Screen() {
  return <><OnboardingClose /><OnboardingGoals onNext={() => router.push('/onboarding/equipment')} /></>
}
