/* Gesundheits-Hinweis „Bevor du startest“: Titel als Regel, drei Punkte mit Symbol, Kleingedrucktes,
   ein Knopf. Inhalt = DISCLAIMER (profile.disclaimer.text), nur gegliedert – darum gilt dieselbe
   DISCLAIMER_VERSION. Genutzt im Onboarding (nach „Plan erstellen“), als /consent für bestehende
   Konten ohne Hinweis und im Profil unter Rechtliches. */
import { View } from 'react-native'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Button, color, font, Icon, SheetScreen, Text, type IconName } from '@/ui'

const POINTS: { id: 'pain' | 'healthy' | 'doctor'; icon: IconName }[] = [
  { id: 'pain', icon: 'hand' }, { id: 'healthy', icon: 'heart' }, { id: 'doctor', icon: 'stethoscope' },
]

export function HealthNotice({ onOk, ok, headerSpace = true }: { onOk?: () => void; ok?: string; headerSpace?: boolean }) {
  return (
    <SheetScreen headerSpace={headerSpace} contentStyle={{ flexGrow: 1, justifyContent: 'flex-end', gap: 22 }}
      footer={onOk ? <Button variant="primary" icon="arrowRight" iconAfter title={ok ?? tr('onboarding.notice.ok')} onPress={onOk} /> : undefined}>
      <View style={{ gap: 10 }}>
        <Text variant="eyebrow">{tr('onboarding.notice.eyebrow')}</Text>
        <Text variant="hero" accessibilityRole="header" style={{ fontFamily: font.display, fontSize: 46, lineHeight: 44 }}>{tr('onboarding.notice.title')}</Text>
      </View>
      {POINTS.map(p => (
        <View key={p.id} style={{ flexDirection: 'row', gap: 16 }} accessible
          accessibilityLabel={`${tr(`onboarding.notice.${p.id}.title`)}. ${tr(`onboarding.notice.${p.id}.text`)}`}>
          <View style={{ width: 24, paddingTop: 1 }}><Icon name={p.icon} size={21} color={color.text} /></View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: font.bodyBold, fontSize: 16.5, lineHeight: 22, color: color.text }}>{tr(`onboarding.notice.${p.id}.title`)}</Text>
            <Text variant="muted">{tr(`onboarding.notice.${p.id}.text`)}</Text>
          </View>
        </View>
      ))}
      <Text variant="small">{tr('onboarding.notice.small')}</Text>
    </SheetScreen>
  )
}
