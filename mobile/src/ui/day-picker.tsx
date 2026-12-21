/* Tage-Wähler (Workout, Profil, Onboarding): eine Reihe runder Tagesknöpfe, Kürzel im Kreis.
   frei = Control-Fläche + durchgezogener Rand (≥ 3:1) · gewählt = Volt ohne Haken (Breite bleibt gleich)
   · belegt = Workout-Name klein darunter (`note`), Ersetzen mit Rückfrage macht der Aufrufer.
   Mehrfachauswahl, jeder Knopf 44 pt, meldet accessibilityState checked. */
import { Pressable, View } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import { Text } from './text'
import { color, font } from './theme'

export interface DayItem {
  id: string
  /** „Mo“ */
  short: string
  /** „Montag“ – für VoiceOver */
  long: string
  on: boolean
  /** von etwas anderem belegt (Anzeige: Punkt darunter, wenn kein `note` da ist) */
  taken?: boolean
  /** kurz unter dem Knopf, z. B. der Workout-Name, der den Tag belegt („Lower“) */
  note?: string
  /** Zusatz für VoiceOver, z. B. „statt Tag C“ */
  hint?: string
}

export function DayPicker({ items, onToggle }: { items: DayItem[]; onToggle: (id: string, on: boolean) => void }) {
  const notes = items.some(d => d.note || d.taken)
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {items.map(d => (
        <Pressable key={d.id} accessibilityRole="checkbox" accessibilityState={{ checked: d.on }}
          accessibilityLabel={[d.long, d.note, !d.on ? d.hint : undefined].filter(Boolean).join(', ')}
          onPress={() => { platform().signals.haptic('tap'); onToggle(d.id, !d.on) }} hitSlop={4}
          style={({ pressed }) => ({ alignItems: 'center', gap: 4, width: 44, opacity: pressed ? 0.75 : 1 })}>
          <View style={{
            width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
            backgroundColor: d.on ? color.accent : color.control,
            borderWidth: 1, borderColor: d.on ? color.accent : color.controlLine,
          }}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, lineHeight: 20, color: d.on ? color.onAccent : color.text }}>{d.short}</Text>
          </View>
          {notes && (d.note
            ? <Text numberOfLines={1} style={{ fontFamily: font.bodySemi, fontSize: 11, lineHeight: 14, color: color.muted, width: 52, textAlign: 'center' }}>{d.note}</Text>
            : <View style={{ height: 14, justifyContent: 'center' }}>{d.taken && <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color.muted }} />}</View>)}
        </Pressable>
      ))}
    </View>
  )
}
