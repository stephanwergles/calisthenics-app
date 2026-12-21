/* Profil › Rechtliches › Gesundheitshinweis (zum Nachlesen, ohne Knopf) */
import { HealthNotice } from '@/screens/onboarding/notice'
import { CloseIfRoot } from '@/navigation'

export default function Screen() {
  return <><CloseIfRoot /><HealthNotice /></>
}
