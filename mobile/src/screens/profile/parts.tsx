/* Bausteine der Profil- und Onboarding-Seiten: natives Textfeld, Kopf der Onboarding-Schritte,
   Auswahlkreis, Geräte-Zeilen (Ausrüstung), Radio-Zeilen (Sprache), ruhiger Textknopf,
   „Plan vorschlagen“ nach einer Änderung, Gruppen-Überschrift. */
import { Fragment } from 'react'
import { Pressable, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import type { Equipment, Exercise } from '@lever/domain/model.ts'
import { Button, color, ExerciseStill, font, Icon, radius, SectionTitle, TAP, Text } from '@/ui'
import { useApp } from '@/state/app'

/** Eingabefeld mit Beschriftung; optional rechts neben der Beschriftung ein Link (z. B. „Vergessen?“),
    darunter Hinweis (grau) bzw. Fehler (rot, Rand rot) – Rückmeldung direkt am Feld */
export function Field({ label, style, multiline, ref, trailing, hint, error, ...rest }: Omit<TextInputProps, 'ref'> & {
  label: string; ref?: React.Ref<TextInputInstance>; trailing?: React.ReactNode; hint?: string | null; error?: string | null
}) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text variant="small" style={{ fontFamily: font.bodyBold, textTransform: 'uppercase', letterSpacing: 0.6, fontSize: 12 }}>{label}</Text>
        {trailing}
      </View>
      <TextInput ref={ref} accessibilityLabel={label} accessibilityHint={error ?? hint ?? undefined} placeholderTextColor={color.muted} keyboardAppearance="dark"
        selectionColor={color.accent} multiline={multiline}
        style={[{
          minHeight: multiline ? 140 : 50, paddingHorizontal: 16, paddingVertical: multiline ? 14 : 0,
          backgroundColor: color.card, borderWidth: 1, borderColor: error ? color.danger : color.line, borderRadius: radius.lg, borderCurve: 'continuous',
          color: color.text, fontFamily: font.body, fontSize: 17, textAlignVertical: multiline ? 'top' : 'center',
        }, style]}
        {...rest} />
      {error ? <Text variant="small" style={{ color: color.danger }} accessibilityLiveRegion="polite">{error}</Text>
        : hint ? <Text variant="small">{hint}</Text> : null}
    </View>
  )
}

/** Kopf eines Onboarding-Schritts: Eyebrow („Schritt 2 von 5“), Titel als Frage, ein Satz */
export function StepHead({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string }) {
  return (
    <View style={{ gap: 6, marginBottom: 8 }}>
      {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
      <Text variant="display" accessibilityRole="header">{title}</Text>
      {sub ? <Text variant="muted">{sub}</Text> : null}
    </View>
  )
}

/** Auswahlkreis rechts (Ziele, Geräte): gewählt = Volt mit dunklem Haken, frei = grauer Ring */
export function CheckCircle({ on, size = 26 }: { on: boolean; size?: number }) {
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundColor: on ? color.accent : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: color.ringOpen,
    }}>
      {on && <Icon name="check" size={Math.round(size * 0.55)} color={color.onAccent} weight="bold" />}
    </View>
  )
}

/** Gruppe in einer Karte mit Trennlinien (Geräte, Tests) */
export function CardGroup({ children, style, inset = 0 }: { children: React.ReactNode[]; style?: StyleProp<ViewStyle>; /** Trennlinie eingerückt (ab dem Text) */ inset?: number }) {
  const items = children.filter(Boolean)
  return (
    <View style={[{ backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, overflow: 'hidden' }, style]}>
      {items.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={{ height: 1, marginLeft: inset, backgroundColor: 'rgba(255,255,255,0.08)' }} />}
          {c}
        </Fragment>
      ))}
    </View>
  )
}

/** Bild je Gerät: Übung, die es zeigt (bis es eigene Geräte-Bilder gibt) */
export const GEAR_ART: Partial<Record<Equipment, string>> = {
  bar: 'pull-up', rings: 'ring-push-up', parallettes: 'l-sit-parallettes', 'dip-bars': 'dip', band: 'nordic-curl-band',
  box: 'pike-push-up-elevated', weight: 'dip-weighted', pole: 'vertical-flag', 'ab-wheel': 'ab-wheel-rollout',
}
export const gearName = (id: Equipment) => tr(`profile.gear.name.${id as L.GearId}`)

/** Geräte als kompakte Zeilen in Gruppen (Grundausstattung, Extras): Bild, Name, „was zählt · wofür“,
    Auswahlkreis rechts. `afterBasic` steht unter der ersten Gruppe („Boden und Wand sind immer dabei.“) */
export function GearGroups({ equipment, onToggle, exercise, afterBasic, caps }: {
  equipment: Equipment[]; onToggle: (id: Equipment, on: boolean) => void
  exercise: (id: string) => Exercise | undefined
  afterBasic?: React.ReactNode
  /** Namen in Versalien (Onboarding) */
  caps?: boolean
}) {
  return (
    <>
      {L.GEAR_GROUPS.map(g => {
        const n = g.items.filter(id => equipment.includes(id)).length
        return (
          <View key={g.id} style={{ gap: 12 }}>
            <SectionTitle title={tr(`profile.gear.group.${g.id}`)} style={{ marginBottom: 0 }}
              right={<Text variant="small" style={{ color: color.text, fontFamily: font.bodySemi }}>{tr('profile.gear.count', { n, total: g.items.length })}</Text>} />
            <CardGroup>
              {g.items.map(id => {
                const on = equipment.includes(id)
                const ex = exercise(GEAR_ART[id] ?? '')
                return (
                  <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                    accessibilityLabel={`${gearName(id)}, ${tr(`profile.gear.text.${id}`)}`}
                    onPress={() => { platform().signals.haptic('tap'); onToggle(id, !on) }}
                    style={({ pressed }) => ({
                      flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 8, paddingLeft: 10, paddingRight: 16,
                      backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : on ? color.accentDim : 'transparent',
                    })}>
                    {ex ? <ExerciseStill exercise={ex} size={24} style={{ width: 56, height: 56, borderRadius: radius.md }} />
                      : <View style={{ width: 56, height: 56, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' }}><Icon name="dumbbell" size={24} color={color.muted} /></View>}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={caps ? { fontFamily: font.display, fontSize: 18, lineHeight: 20, color: color.text, textTransform: 'uppercase' } : { fontFamily: font.bodySemi, fontSize: 16.5, lineHeight: 21, color: color.text }}>{gearName(id)}</Text>
                      <Text variant="small">{tr(`profile.gear.text.${id}`)}</Text>
                    </View>
                    <CheckCircle on={on} />
                  </Pressable>
                )
              })}
            </CardGroup>
            {g.id === 'basic' ? afterBasic : null}
          </View>
        )
      })}
    </>
  )
}

/** Auswahlzeilen (genau eine) mit Trennlinien, 56 pt, Kreis links (gewählt = Volt mit Haken) */
export function RadioRows({ items, onPick }: {
  items: { id: string; title: string; sub?: string; badge?: string; on: boolean }[]; onPick: (id: string) => void
}) {
  return (
    <CardGroup inset={54}>
      {items.map(x => (
        <Pressable key={x.id} accessibilityRole="radio" accessibilityState={{ checked: x.on }}
          accessibilityLabel={[x.title, x.badge, x.sub].filter(Boolean).join(', ')}
          onPress={() => { if (!x.on) { platform().signals.haptic('tap'); onPick(x.id) } }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
          <CheckCircle on={x.on} size={24} />
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text variant="label">{x.title}</Text>
              {x.badge ? <Text variant="small" style={{ fontFamily: font.bodySemi }}>{x.badge}</Text> : null}
            </View>
            {x.sub ? <Text variant="small">{x.sub}</Text> : null}
          </View>
        </Pressable>
      ))}
    </CardGroup>
  )
}

/** Ruhiger Textknopf ohne Fläche (Nebenweg im Fluss: „Später einrichten“, „Angaben ändern“) – Text hell,
    Tippfläche 44 pt */
export function QuietLink({ title, onPress, style }: { title: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { platform().signals.haptic('tap'); onPress() }}
      style={({ pressed }) => [{ minHeight: TAP, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}>
      <Text style={{ fontFamily: font.bodySemi, fontSize: 15.5, lineHeight: 20, color: color.ghostText }}>{title}</Text>
    </Pressable>
  )
}

/** Fußzeile der Plan-Grundlagen (Ausrüstung, Tage, Einstufung) nach einer Änderung: eine Zeile, dass
    gespeichert ist bzw. der Plan erst mit Bestätigung wechselt, darunter „Plan vorschlagen“ (Volt) */
export function SuggestFooter({ note }: { note?: string }) {
  const { ps } = useApp()
  const open = () => { if (!ps.suggestion && ps.hidden) ps.show(); router.push('/suggestion') }
  return (
    <>
      <Text variant="small" style={{ textAlign: 'center' }}>{note ?? tr('profile.home.basisHint')}</Text>
      <Button variant="primary" title={tr('profile.suggestPlan')} onPress={open} />
    </>
  )
}

/** Abschnitts-Überschrift klein (über Listen-Gruppen, wie iOS-Einstellungen) */
export function GroupLabel({ title }: { title: string }) {
  return (
    <Text variant="eyebrow" accessibilityRole="header" style={{ marginTop: 20, marginBottom: -2, marginLeft: 4 }}>
      {title}
    </Text>
  )
}
