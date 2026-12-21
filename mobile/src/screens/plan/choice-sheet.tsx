/* Kurzes Auswahl-Sheet mit zwei bis drei Wegen (Neues Workout: Aus Vorlage / Leer beginnen; im Workout:
   Übung / Runden-Block). Jede Wahl als eigene Fläche mit Symbol, Titel, einem Satz und Chevron. */
import { Pressable, View } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import { color, Icon, type IconName, radius, Text } from '@/ui'
import { FormSheet } from '@/screens/training/parts'

export interface Choice { icon: IconName; title: string; sub: string; onPress: () => void }

export function ChoiceSheet({ title, sub, choices }: { title: string; sub?: string; choices: Choice[] }) {
  return (
    <FormSheet title={title} sub={sub}>
      <View style={{ gap: 10 }}>
        {choices.map(c => (
          <Pressable key={c.title} accessibilityRole="button" accessibilityLabel={`${c.title}, ${c.sub}`}
            onPress={() => { platform().signals.haptic('tap'); c.onPress() }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 12, paddingLeft: 16, paddingRight: 14,
              borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? 'rgba(255,255,255,0.1)' : color.card2 })}>
            <Icon name={c.icon} size={20} color={color.text} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label" style={{ fontSize: 16.5 }}>{c.title}</Text>
              <Text variant="small">{c.sub}</Text>
            </View>
            <Icon name="right" size={13} color={color.muted} />
          </Pressable>
        ))}
      </View>
    </FormSheet>
  )
}
