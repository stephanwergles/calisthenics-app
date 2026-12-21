/* Onboarding › Schritt 2: Ausrüstung (dieselben Zeilen wie im Profil, mit Vorlagen) */
import { router } from 'expo-router'
import { EquipmentPage } from '@/screens/profile/equipment'
import { OnboardingClose } from '@/screens/onboarding/close'

export default function Screen() {
  return <><OnboardingClose /><EquipmentPage onboarding={{ onNext: () => router.push('/onboarding/assessment') }} /></>
}
