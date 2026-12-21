/* Bereichs-Pillen (Kurztest, Einstufung, „Worum geht’s?“): genau eine Option aus wenigen, ohne
   Vorauswahl (value null). Alle Pillen gleich breit, beim Wählen ändert sich nur Füllung und
   Textfarbe (kein Haken). Frei = Control-Fläche + Rand, gewählt = Volt. Sichtbar 44 pt hoch.
   Standard-Bereiche für Wiederholungen: L.REP_RANGES (0 / 1–3 / 4–7 / 8–12 / 13+). */
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import { Text } from './text'
import { color, font, TAP } from './theme'

export interface PillOption { id: string; title: string }

export function RangePills({ options, value, onChange, columns, label, style }: {
  options: PillOption[]
  /** gewählte Option, null = noch keine Antwort */
  value: string | null
  onChange: (id: string) => void
  /** Pillen je Zeile (Standard: alle in einer Zeile); z. B. 2 für längere Texte („Knie angezogen“) */
  columns?: number
  /** Name der Gruppe für VoiceOver („Klimmzüge“) */
  label?: string
  style?: StyleProp<ViewStyle>
}) {
  const per = columns ?? options.length
  const rows = Array.from({ length: Math.ceil(options.length / per) }, (_, i) => options.slice(i * per, i * per + per))
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ gap: 8 }, style]}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
          {row.map(o => {
            const on = o.id === value
            return (
              <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.title}
                onPress={() => { if (!on) { platform().signals.haptic('tap'); onChange(o.id) } }}
                style={({ pressed }) => ({
                  flex: 1, minHeight: TAP, borderRadius: 999, borderCurve: 'continuous', paddingHorizontal: 8,
                  alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? color.accent : pressed ? 'rgba(255,255,255,0.14)' : color.control,
                  borderWidth: 1, borderColor: on ? color.accent : color.controlLine,
                })}>
                <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 15, lineHeight: 20, color: on ? color.onAccent : color.text }}>{o.title}</Text>
              </Pressable>
            )
          })}
          {/* letzte Zeile auffüllen, damit alle Pillen gleich breit bleiben */}
          {row.length < per && Array.from({ length: per - row.length }, (_, i) => <View key={`f${i}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  )
}
