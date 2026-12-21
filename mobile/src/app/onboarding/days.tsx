/* Onboarding › Tage & Dauer – mit Zielen weiter zum Planvorschlag, sonst fertig: die Standard-Workouts
   auf die gewählten Tage verteilt */
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { DaysPage } from '@/screens/profile/days'
import { OnboardingClose } from '@/screens/onboarding/close'
import { useFinishOnboarding } from '@/screens/onboarding/state'

export default function Screen() {
  const { t, ps, coach } = useApp()
  const finish = useFinishOnboarding()
  const suggest = ps.hasGoals && !!ps.suggestion
  const done = () => {
    const days = t.state.profile?.days ?? []
    if (!t.plan && days.length) t.savePlan(L.planForDays(t.baseCatalog, days))
    finish()
  }
  return (
    <>
      <OnboardingClose />
      <DaysPage next={coach.possible && !coach.on
        ? { title: tr('common.next'), onNext: () => router.push('/onboarding/coach') }
        : suggest
        ? { title: tr('onboarding.suggest'), onNext: () => router.push('/onboarding/suggestion') }
        : { title: tr('common.done'), onNext: done }} />
    </>
  )
}
