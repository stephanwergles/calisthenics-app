/* Fortschritt einer Leiter in der gemeinsamen Zustands-Sprache – ersetzt den Prozent-Ring.
   Segments: ein Balken je Stufe (geschafft = Kreideweiß, aktuell = Volt, offen = grau).
   StageBar: Segmente + Zeile „Stufe 2/3 · 0 von 2 Einheiten“ bzw. „Noch 1× bis Stufe 3“ (Volt).
   StepMark: Marker einer Stufe in Leiter-Listen (geschafft/aktuell/offen/gesperrt/Ziel).
   Alles statisch (kein Bedienelement) – antippbar wird die Zeile/Karte drumherum. */
import { View, type StyleProp, type ViewStyle } from 'react-native'
import type { StageStatus } from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Icon } from './icon'
import { Text } from './text'
import { color, font } from './theme'

/** Segmentbalken: `done` geschaffte Segmente (Kreideweiß), danach – wenn `current` – eins in Volt,
    der Rest grau. Auch für „x von 2 Einheiten“ (total 2, done x, ohne current). */
export function Segments({ total, done, current = true, height = 5, gap = 4, style }: {
  total: number; done: number; current?: boolean; height?: number; gap?: number; style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[{ flexDirection: 'row', gap }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: Math.max(1, total) }, (_, i) => (
        <View key={i} style={{
          flex: 1, height, borderRadius: height / 2,
          backgroundColor: i < done ? color.done : current && i === done ? color.accent : color.track,
        }} />
      ))}
    </View>
  )
}

/** Stufen-Segmente mit Zeile darunter. Entweder `status` aus L.stageStatus(sessions, step) – dann
    stehen Stufe und Satz („0 von 2 Einheiten“ / „Noch 1× bis Stufe 3“) automatisch darunter –
    oder `stage`/`total` direkt (1-basiert). `reached` = Leiter geschafft (alle Segmente Kreideweiß).
    `hideText` zeigt nur die Segmente. */
export function StageBar({ status, stage, total, reached, hideText, detail, accent, height = 5, style }: {
  status?: StageStatus
  stage?: number; total?: number
  reached?: boolean
  hideText?: boolean
  /** eigener Satz statt status.detail */
  detail?: string | null
  /** Satz in Volt statt grau (Standard: status.accent) */
  accent?: boolean
  height?: number
  style?: StyleProp<ViewStyle>
}) {
  const s = status?.stage ?? stage ?? 1, n = status?.total ?? total ?? 1
  const line = detail !== undefined ? detail : status?.detail ?? null
  const hot = accent ?? status?.accent ?? false
  const label = status?.label ?? tr('logic.stage', { i: s, n })
  const a11y = [tr('ui.stage', { i: s, n }), line].filter(Boolean).join(', ')
  return (
    <View style={[{ gap: 8 }, style]} accessible accessibilityLabel={a11y}>
      <Segments total={n} done={reached ? n : s - 1} current={!reached} height={height} />
      {!hideText && (
        <Text variant="small">
          {label}
          {line ? <Text variant="small" style={hot ? { fontFamily: font.bodySemi, color: color.accent } : undefined}>{` · ${line}`}</Text> : null}
        </Text>
      )}
    </View>
  )
}

export type StepState = 'done' | 'current' | 'open' | 'locked' | 'goal'

/** Marker einer Stufe (Leiter, Skill-Seite): geschafft = Kreideweiß + dunkler Haken · aktuell = Volt
    gefüllt mit Stufennummer · offen = grauer Ring mit Nummer · gesperrt = grauer Ring + Schloss ·
    Ziel = heller Ring + Flagge (volle Deckkraft, „Dein Ziel“ steht daneben). */
export function StepMark({ state, n, size = 34 }: { state: StepState; n?: number; size?: number }) {
  const ring = state === 'open' || state === 'locked' || state === 'goal'
  const icon = Math.round(size * 0.5)
  return (
    <View accessible accessibilityLabel={[n != null ? tr('ui.stepN', { n }) : null, tr(`ui.step.${state}`)].filter(Boolean).join(', ')}
      style={{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: state === 'done' ? color.done : state === 'current' ? color.accent : 'transparent',
        borderWidth: ring ? 1.5 : 0,
        borderColor: state === 'goal' ? color.done : color.ringOpen,
      }}>
      {state === 'done' ? <Icon name="check" size={icon} color={color.onDone} weight="bold" />
        : state === 'locked' ? <Icon name="lock" size={Math.round(size * 0.42)} color={color.muted} />
        : state === 'goal' ? <Icon name="flag" size={icon} color={color.done} />
        : n != null ? <Text style={{ fontFamily: font.display, fontSize: Math.round(size * 0.53), lineHeight: Math.round(size * 0.6),
            color: state === 'current' ? color.onAccent : color.muted }}>{n}</Text>
        : null}
    </View>
  )
}
