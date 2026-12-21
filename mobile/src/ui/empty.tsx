/* Leerzustand als Zeile: ein Satz, was fehlt, plus genau eine Aktion – nie „0“, „–“ oder eine leere
   Fläche („Noch kein Bestwert. Dein erster Versuch setzt ihn.“, „Noch kein Plan · Plan erstellen“).
   Ohne Karte: Text auf dem Hintergrund. `primary` macht die Aktion zur Hauptaktion der Ansicht (Volt). */
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { Button } from './button'
import type { IconName } from './icon'
import { Text } from './text'

export function EmptyLine({ text, action, primary, center, style }: {
  text: string
  action?: { title: string; onPress: () => void; icon?: IconName }
  /** Aktion als Hauptknopf (Volt, volle Breite) – nur, wenn sie die eine Hauptaktion der Ansicht ist */
  primary?: boolean
  center?: boolean
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View accessibilityLiveRegion="polite" style={[{ gap: 12, alignItems: primary ? 'stretch' : center ? 'center' : 'flex-start', paddingVertical: 4 }, style]}>
      <Text variant="muted" style={center ? { textAlign: 'center' } : undefined}>{text}</Text>
      {action && (primary
        ? <Button variant="primary" block icon={action.icon} title={action.title} onPress={action.onPress} />
        : <Button size="sm" variant="secondary" icon={action.icon} title={action.title} onPress={action.onPress} />)}
    </View>
  )
}
