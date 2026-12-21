/* Zähler (Satz, Einstufung, Cardio, Dauer): große Zahl mit −/+ als große runde Knöpfe.
   Tipp auf die Zahl öffnet den Ziffernblock (number-pad bzw. decimal-pad), −/+ justieren nach,
   Gedrückthalten zählt schneller. An der Untergrenze ist Minus gesperrt: ohne Fläche und für
   VoiceOver deaktiviert. Für VoiceOver ist die Zahl „anpassbar“ (Wischen hoch/runter). */
import { useEffect, useRef, useState } from 'react'
import { Pressable, TextInput, View, type StyleProp, type ViewStyle } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import { getLocale, t as tr } from '@lever/core/i18n/index.ts'
import { fmtNum } from '@lever/core/logic.ts'
import { Icon } from './icon'
import { Text } from './text'
import { color, font } from './theme'

export interface CounterProps {
  value: number
  onChange: (n: number) => void
  /** Name für VoiceOver („Wiederholungen“) */
  label: string
  min?: number
  max?: number
  /** Schritt für −/+ (Standard 1) */
  step?: number
  /** Kommazahlen erlauben (km, kg) → decimal-pad */
  decimal?: boolean
  /** Schriftgröße der Zahl (Standard 88; Satz 80–96, Cardio-Dauer ~72, Einstufung ~48) */
  size?: number
  /** Durchmesser der −/+ Knöpfe (Standard 64) */
  buttonSize?: number
  /** Einheit unter der Zahl („Wdh.“, „s“, „min“) */
  unit?: string
  /** kleine Zeile darunter, z. B. „wie letztes Mal“ (vorbelegter Wert) */
  hint?: string
  /** eigene Anzeige der Zahl (Standard: fmtNum) */
  format?: (n: number) => string
  style?: StyleProp<ViewStyle>
}

const clampTo = (n: number, min: number, max?: number) => Math.min(max ?? Infinity, Math.max(min, n))
const round = (n: number) => Math.round(n * 100) / 100

export function Counter({ value, onChange, label, min = 0, max, step = 1, decimal, size = 88, buttonSize = 64, unit, hint, format, style }: CounterProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // aktueller Wert für die Wiederholung beim Gedrückthalten (die Closure des Timers sieht sonst den alten)
  const valueRef = useRef(value)
  useEffect(() => { valueRef.current = value }, [value])
  const show = (format ?? fmtNum)(value)

  const bump = (dir: -1 | 1) => {
    const next = clampTo(round(valueRef.current + dir * step), min, max)
    if (next === valueRef.current) return false
    valueRef.current = next
    onChange(next)
    return true
  }
  const startEdit = () => {
    platform().signals.haptic('tap')
    setDraft(String(value).replace('.', getLocale() === 'de' ? ',' : '.'))
    setEditing(true)
  }
  const commit = () => {
    const n = Number(draft.replace(',', '.').replace(/[^\d.]/g, ''))
    if (draft.trim() && Number.isFinite(n)) onChange(clampTo(decimal ? round(n) : Math.round(n), min, max))
    setEditing(false)
  }

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, style]}>
      <RoundStep icon="minus" size={buttonSize} disabled={value <= min} label={tr('ui.counter.less', { label })} onStep={() => bump(-1)} />
      <View style={{ flex: 1, alignItems: 'center' }}>
        {editing ? (
          <TextInput value={draft} onChangeText={setDraft} autoFocus selectTextOnFocus
            keyboardType={decimal ? 'decimal-pad' : 'number-pad'} returnKeyType="done"
            onBlur={commit} onSubmitEditing={commit} accessibilityLabel={label}
            style={{ fontFamily: font.display, fontSize: size, lineHeight: size * 1.05, color: color.text, textAlign: 'center',
              minWidth: size, padding: 0, fontVariant: ['tabular-nums'], borderBottomWidth: 2, borderColor: color.accent }} />
        ) : (
          <Pressable onPress={startEdit} hitSlop={8}
            accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: `${show}${unit ? ` ${unit}` : ''}` }}
            accessibilityHint={tr('ui.counter.editHint')}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
            onAccessibilityAction={e => { if (e.nativeEvent.actionName === 'increment') bump(1); else if (e.nativeEvent.actionName === 'decrement') bump(-1); else startEdit() }}>
            <Text style={{ fontFamily: font.display, fontSize: size, lineHeight: size * 1.05, color: color.text, fontVariant: ['tabular-nums'], textAlign: 'center' }}>{show}</Text>
          </Pressable>
        )}
        {unit ? <Text style={{ fontFamily: font.bodySemi, fontSize: 15, lineHeight: 20, color: color.text }}>{unit}</Text> : null}
        {hint ? <Text variant="small">{hint}</Text> : null}
      </View>
      <RoundStep icon="plus" size={buttonSize} disabled={max != null && value >= max} label={tr('ui.counter.more', { label })} onStep={() => bump(1)} />
    </View>
  )
}

/** Runder −/+ Knopf mit Wiederholung beim Gedrückthalten (erst langsam, dann schneller) */
function RoundStep({ icon, size, disabled, label, onStep }: { icon: 'minus' | 'plus'; size: number; disabled: boolean; label: string; onStep: () => boolean }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => stop, [])
  useEffect(() => { if (disabled) stop() }, [disabled])
  const repeat = (n: number) => {
    timer.current = setTimeout(() => { if (onStep()) repeat(n + 1); else stop() }, n < 6 ? 140 : n < 20 ? 70 : 35)
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => { platform().signals.haptic('tap'); onStep() }}
      delayLongPress={350}
      onLongPress={() => { platform().signals.haptic('tap'); if (onStep()) repeat(0) }}
      onPressOut={stop}
      style={({ pressed }) => ({
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        // gesperrt: keine Fläche, kein Rand – nur ein blasses Zeichen
        backgroundColor: disabled ? 'transparent' : pressed ? 'rgba(255,255,255,0.14)' : color.glass,
        borderWidth: disabled ? 0 : 1, borderColor: color.glassLine,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}>
      <Icon name={icon} size={Math.round(size * 0.4)} color={disabled ? color.ringMissed : color.text} weight="bold" />
    </Pressable>
  )
}
