/* Ein Kalendertag in der gemeinsamen Tages-Sprache (Woche auf Heute, Plan-Woche, Log-Kalender):
   trainiert = Kreideweiß gefüllt mit Haken · heute = Volt-Ring + helle fette Zahl · geplant = heller
   neutraler Ring · verpasst = dünner grauer Ring · leer/Ruhetag = nur Zahl · Cardio = kleines
   Lauf-Icon unter der Zahl. Zustand aus L.dayStates / L.weekStrip. Mit onPress ist die ganze Zelle
   antippbar (Ausnahme von „Fläche oder Rand“: leere Tage zeigen nur die Zahl). */
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import type { DayState } from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Icon } from './icon'
import { Text } from './text'
import { color, font } from './theme'

export interface DayMarkProps {
  /** Tag im Monat („21“) */
  day: number | string
  state: DayState
  today?: boolean
  cardio?: boolean
  /** ausgewählt (Log/Heute): heller Ring außen */
  selected?: boolean
  /** Wochentag-Kürzel über dem Kreis („Mo“) – für Wochenleisten */
  weekday?: string
  /** Name für VoiceOver („Mo, 21.12.“); der Zustand wird angehängt */
  label?: string
  /** Kreisdurchmesser (Standard 44; im Monatskalender 40) */
  size?: number
  onPress?: () => void
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}

export function DayMark({ day, state, today, cardio, selected, weekday, label, size = 44, onPress, disabled, style }: DayMarkProps) {
  const trained = state === 'trained'
  const num = trained ? color.onDone : today ? '#ffffff' : state === 'planned' ? color.text : color.muted
  const a11y = `${label ?? `${weekday ? `${weekday} ` : ''}${day}`}${trained ? tr('ui.day.trained') : state === 'planned' ? tr('ui.day.planned') : state === 'missed' ? tr('ui.day.missed') : ''}${cardio ? tr('ui.day.cardio') : ''}${today ? tr('ui.day.today') : ''}`
  const circle = (
    <View style={{
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundColor: trained ? color.done : 'transparent',
      borderWidth: today ? 2.5 : state === 'planned' ? 1.5 : state === 'missed' ? 1 : 0,
      borderColor: today ? color.accent : state === 'planned' ? color.ringPlanned : color.ringMissed,
      boxShadow: selected ? `0 0 0 2px ${color.bg}, 0 0 0 4px ${color.text}` : undefined,
    }}>
      <Text style={{
        fontFamily: today ? font.displayBlack : trained || state === 'planned' ? font.display : font.displaySemi,
        fontSize: today ? 19 : 17, lineHeight: 19, color: num, fontVariant: ['tabular-nums'],
      }}>{day}</Text>
      {/* Haken bzw. Lauf-Icon unter der Zahl; an Trainingstagen hat der Haken Vorrang (Cardio steht im Label) */}
      {trained ? <Icon name="check" size={10} color={color.onDone} weight="heavy" />
        : cardio ? <Icon name="run" size={11} color={today ? color.text : color.muted} /> : null}
    </View>
  )
  const body = weekday ? (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Text style={{ fontFamily: today ? font.bodyBold : font.bodySemi, fontSize: 13, lineHeight: 18, textTransform: 'uppercase', color: today || selected ? color.text : color.muted }}>{weekday}</Text>
      {circle}
    </View>
  ) : circle
  if (!onPress) return <View style={style} accessible accessibilityLabel={a11y}>{body}</View>
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ selected: !!selected, disabled: !!disabled }} disabled={disabled}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      onPress={() => { platform().signals.haptic('tap'); onPress() }}
      style={({ pressed }) => [{ alignItems: 'center', opacity: pressed ? 0.7 : 1 }, style]}>
      {body}
    </Pressable>
  )
}
