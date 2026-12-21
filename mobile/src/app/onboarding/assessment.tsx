/* Onboarding › Schritt 3: Kurztest (Bereiche statt genauer Werte; genau testen im Profil) */
import { router } from 'expo-router'
import { QuickTestPage } from '@/screens/onboarding/quick-test'
import { OnboardingClose } from '@/screens/onboarding/close'

export default function Screen() {
  return <><OnboardingClose /><QuickTestPage onNext={() => router.push('/onboarding/days')} /></>
}
