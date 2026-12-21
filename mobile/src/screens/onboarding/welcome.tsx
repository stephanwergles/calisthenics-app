/* Onboarding – Willkommen: Versprechen in einem Satz („Stufe für Stufe zum Skill.“) mit der Muscle-up-
   Figur, darunter zwei Wege: „Plan für meine Ziele“ (empfohlen, fünf Schritte sichtbar, „Plan
   erstellen“) und „Fertiger Plan“ (Vorlagen). „Später einrichten“ startet ohne Plan – Heute zeigt
   dann den Leerzustand. Wird über die Vorlagen ein Plan übernommen, schließt sich das Onboarding,
   sobald es wieder sichtbar ist. (Web: Onboarding) */
import { useEffect } from 'react'
import { View } from 'react-native'
import { router, useIsFocused, type Href } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Button, Card, color, ExerciseMedia, font, hasClip, Icon, LeverMark, SheetScreen, Text, type IconName } from '@/ui'
import { useApp } from '@/state/app'
import { QuietLink } from '@/screens/profile/parts'
import { needsNotice, useFinishOnboarding } from './state'

const STEPS: { id: 'goals' | 'equipment' | 'test' | 'days' | 'plan'; icon: IconName }[] = [
  { id: 'goals', icon: 'flag' }, { id: 'equipment', icon: 'dumbbell' }, { id: 'test', icon: 'gauge' },
  { id: 'days', icon: 'calendar' }, { id: 'plan', icon: 'list' },
]

export function OnboardingWelcome() {
  const { t } = useApp()
  const finish = useFinishOnboarding()
  const focused = useIsFocused()
  // fertigen Plan gewählt (Vorlagen) → zurück hier = fertig
  useEffect(() => { if (focused && t.plan) finish() }, [focused, t.plan]) // eslint-disable-line react-hooks/exhaustive-deps
  const skill = catalogData(t.ix.catalog).skills.find(s => s.id === 'muscle-up')
  const figure = skill ? L.skillShowcase(t.ix, skill, hasClip) : undefined
  const start = () => {
    // Vorauswahl Mo/Mi/Fr, 60 min – im Schritt „Tage“ änderbar; legt zugleich das Profil an
    t.setState(st => st.profile ? st : ({ ...st, profile: { ...L.profileOf(t.ix, st), days: L.DEFAULT_DAYS, minutes: 60 } }))
    router.push(needsNotice(t) ? '/onboarding/notice' : '/onboarding/goals')
  }
  return (
    <SheetScreen contentStyle={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <LeverMark height={20} level={0} />
        <Text variant="eyebrow" style={{ color: color.text }}>{tr('onboarding.welcome.eyebrow')}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 220 }}>
        <Text variant="hero" accessibilityRole="header" style={{ flex: 1, fontFamily: font.display, fontSize: 50, lineHeight: 48, zIndex: 1 }}>
          {tr('onboarding.welcome.title')} <Text variant="hero" style={{ fontFamily: font.display, fontSize: 50, lineHeight: 48, color: color.accent }}>{tr('onboarding.welcome.titleAccent')}</Text>
        </Text>
        {figure && <ExerciseMedia exercise={figure} label={figure.name} style={{ width: 130, height: 240, marginLeft: -40, backgroundColor: 'transparent' }} />}
      </View>
      <Text variant="body">{tr('onboarding.welcome.intro')}</Text>

      <Card style={{ marginTop: 24, gap: 14, padding: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title">{tr('onboarding.welcome.goalsTitle')}</Text>
            <Text variant="muted">{tr('onboarding.welcome.goalsSub')}</Text>
          </View>
          <Text style={{ fontFamily: font.bodyBold, fontSize: 11.5, letterSpacing: 1.4, color: color.text, textTransform: 'uppercase', paddingTop: 4 }}>{tr('onboarding.welcome.recommended')}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessible accessibilityLabel={tr('onboarding.welcome.stepsA11y')}>
          {STEPS.map((s, i) => (
            <View key={s.id} style={{ alignItems: 'center', gap: 6 }}>
              <Icon name={s.icon} size={17} color={color.muted} />
              <Text variant="small" style={{ fontSize: 12.5 }}>{`${i + 1} ${tr(`onboarding.welcome.steps.${s.id}`)}`}</Text>
            </View>
          ))}
        </View>
        <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.welcome.create')} onPress={start} />
      </Card>

      <Card onPress={() => router.push('/templates?plansOnly=1&from=onboarding' as Href)}
        label={`${tr('onboarding.welcome.readyTitle')}. ${tr('onboarding.welcome.readySub')}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="title">{tr('onboarding.welcome.readyTitle')}</Text>
          <Text variant="muted">{tr('onboarding.welcome.readySub')}</Text>
        </View>
        <Icon name="right" size={14} color={color.muted} />
      </Card>
      {/* ohne Plan starten – kein Standardplan */}
      <QuietLink title={tr('onboarding.welcome.later')} onPress={finish} />
    </SheetScreen>
  )
}
