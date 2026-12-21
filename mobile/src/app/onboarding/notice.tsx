/* Onboarding › Hinweis vor dem Start (nur, wenn er noch nicht bestätigt ist) */
import { router } from 'expo-router'
import { useApp } from '@/state/app'
import { HealthNotice } from '@/screens/onboarding/notice'
import { OnboardingClose } from '@/screens/onboarding/close'

export default function Screen() {
  const { t } = useApp()
  return <><OnboardingClose /><HealthNotice onOk={() => { t.acceptDisclaimer(); router.replace('/onboarding/goals') }} /></>
}
