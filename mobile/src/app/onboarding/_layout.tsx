/* Onboarding: Modal mit eigenem Stack – Willkommen → (Hinweis) → Ziele (1) → Ausrüstung (2) →
   Kurztest (3) → Tage (4, Wochenaufbau als eigene Seite) → Dein Plan (5) als Push-Seiten
   (Zurück-Wischen geht einen Schritt zurück). Entsteht unterwegs ein Plan (Vorschlag oder Vorlage),
   gilt das Onboarding als erledigt. Der KI-Coach ist kein Schritt mehr – er bleibt im Profil. */
import { useEffect } from 'react'
import { Stack } from 'expo-router'
import { stackScreenOptions } from '@/navigation'
import { useApp } from '@/state/app'
import { markOnboarded } from '@/screens/onboarding/state'

export default function Layout() {
  const { t } = useApp()
  useEffect(() => { if (t.plan) markOnboarded(t) }, [t.plan]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Stack screenOptions={stackScreenOptions} />
}
