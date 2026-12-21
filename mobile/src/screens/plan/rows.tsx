/* Zeilen-Bausteine für Heute und Plan (Woche, Meine Workouts, Workout, Vorlagen) nach den Entwürfen:
   gruppierte Karte mit Trennlinien, Zeile mit fester linker Spalte (Tag, Nummer, Bild), rechts eigenes
   Element (Ziel, Badge, Knopf) und Chevron bzw. Plus hinter dem Text. Listen-Icons grau, Volt nur für
   „Heute“/„Aktiv“. Antippbar = Fläche der Karte + Chevron („Fläche oder Rand = anfassbar“). */
import { Children, Fragment, isValidElement, type ReactNode } from 'react'
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { color, font, Icon, type IconName, radius, Text, TAP } from '@/ui'

const tap = () => platform().signals.haptic('tap')

/** Karte mit Zeilen und Trennlinien; `inset` = Einzug der Trennlinie (Spalte links) */
export function RowGroup({ children, inset = 16, style }: { children: ReactNode; inset?: number; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement)
  return (
    <View style={[{ backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, overflow: 'hidden' }, style]}>
      {items.map((c, i) => (
        <Fragment key={c.key ?? i}>
          {i > 0 && <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: inset }} />}
          {c}
        </Fragment>
      ))}
    </View>
  )
}

/** Volt-Badge für den aktuellen Fokus („Heute“, „Aktiv“) – kein Bedienelement */
export function Badge({ text }: { text: string }) {
  return (
    <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: color.accent }}>
      <Text style={{ fontFamily: font.bodyBold, fontSize: 11, lineHeight: 14, color: color.onAccent, textTransform: 'uppercase', letterSpacing: 0.8 }}>{text}</Text>
    </View>
  )
}

export interface LineProps {
  title: string
  /** grauer Zusatz in derselben Zeile („Plan wechseln · Vorlagen“) */
  titleExtra?: string
  /** Titel in Display-Schrift (Workout-, Skill-Namen) statt Barlow */
  display?: boolean
  subtitle?: string
  /** eigenes Element unter dem Untertitel (z. B. Stufen-Segmente) */
  below?: ReactNode
  /** feste linke Spalte (Tag, Nummer, Bild) */
  leading?: ReactNode
  /** rechts vor dem Chevron (Ziel, Badge, Knopf) */
  right?: ReactNode
  /** Symbol links (grau) */
  icon?: IconName
  /** Pfeil hinter dem Text: Chevron (Standard bei onPress), Plus (anlegen) oder keiner */
  accessory?: 'right' | 'plus' | 'down' | 'up' | null
  /** gedimmter Titel (Ruhetag) */
  muted?: boolean
  minHeight?: number
  onPress?: () => void
  label?: string
}

/** Inhalt einer Zeile (ohne Pressable) – auch für Link-Trigger mit Kontextmenü */
export function LineBody({ title, titleExtra, display, subtitle, below, leading, right, icon, accessory, muted, minHeight = 56, onPress }: LineProps) {
  const arrow = accessory === undefined ? (onPress ? 'right' : null) : accessory
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 16, paddingRight: 14, minHeight }}>
      {leading}
      {icon ? <View style={{ width: 24, alignItems: 'center' }}><Icon name={icon} size={19} color={color.muted} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={2} variant={display ? 'title' : 'label'}
          style={display ? { fontSize: 20, lineHeight: 22, color: muted ? color.muted : color.text } : { fontSize: 16.5, color: muted ? color.muted : color.text }}>
          {title}
          {titleExtra ? <Text style={{ fontFamily: font.body, color: color.muted }}>{` · ${titleExtra}`}</Text> : null}
        </Text>
        {subtitle ? <Text variant="small" numberOfLines={2}>{subtitle}</Text> : null}
        {below}
      </View>
      {right}
      {arrow === 'plus' ? <Icon name="plus" size={18} color={color.text} />
        : arrow === 'down' ? <Icon name="down" size={14} color={color.muted} />
        : arrow === 'up' ? <Icon name="collapse" size={14} color={color.muted} />
        : arrow === 'right' ? <Icon name="right" size={13} color={color.muted} /> : null}
    </View>
  )
}

/** Zeile in einer RowGroup; mit onPress antippbar */
export function Line(p: LineProps) {
  const label = p.label ?? [p.title, p.titleExtra, p.subtitle].filter(Boolean).join(', ')
  if (!p.onPress) return <View accessible accessibilityLabel={label}><LineBody {...p} /></View>
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      onPress={() => { tap(); p.onPress!() }}
      style={({ pressed }) => ({ backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
      <LineBody {...p} />
    </Pressable>
  )
}

/** Pressable, das die Props eines Link-Triggers (asChild) durchreicht – fester Style, keine Funktion */
export function LinkTap({ style, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="button" {...rest} style={[{ backgroundColor: 'transparent' }, style]} />
}

/** Feste Tagesspalte links („MO“ in Barlow Condensed, darunter optional mehr) */
export function DayColumn({ text, muted, width = 34 }: { text: string; muted?: boolean; width?: number }) {
  return (
    <Text style={{ width, fontFamily: font.display, fontSize: 18, lineHeight: 20, textTransform: 'uppercase', color: muted ? color.muted : color.text }}>
      {text}
    </Text>
  )
}

/** Link-Pille „Alle Skills ›“: Chevron hinter dem Text, sichtbar 36 pt, Tippfläche 44 pt */
export function MoreLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} hitSlop={(TAP - 36) / 2}
      onPress={() => { tap(); onPress() }}
      style={({ pressed }) => ({
        height: 36, paddingLeft: 14, paddingRight: 10, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : color.glass, borderWidth: 1, borderColor: color.glassLine,
      })}>
      <Text style={{ fontFamily: font.bodySemi, fontSize: 13, lineHeight: 18, color: color.text }}>{title}</Text>
      <Icon name="right" size={12} color={color.text} />
    </Pressable>
  )
}

/** Abschnitts-Überschrift in Display-Schrift mit optionalem Element rechts (Zähler, Link);
    32 pt Abstand zum vorigen Abschnitt, 12 pt zum eigenen Inhalt */
export function Head({ title, right, first }: { title: string; right?: ReactNode; first?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32, marginTop: first ? 0 : 20, marginBottom: 0 }}>
      <Text variant="title" accessibilityRole="header">{title}</Text>
      {right}
    </View>
  )
}

/** Kleine Überschrift über einem Block (Eyebrow grau) mit Wert rechts („SKILL · 3 Sätze“) */
export function BlockHead({ title, right }: { title: string; right?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
      <Text variant="eyebrow" accessibilityRole="header">{title}</Text>
      {right ? <Text variant="small">{right}</Text> : null}
    </View>
  )
}

/** Ziel rechts in Übungszeilen: „3 × 8–10“ groß in Barlow Condensed, Einheit klein, „je Seite“ darunter */
export function TargetText({ main, unit, perSide }: { main: string; unit: string; perSide: boolean }) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text style={{ fontFamily: font.display, fontSize: 20, lineHeight: 22, color: color.text, fontVariant: ['tabular-nums'] }}>
        {main}<Text style={{ fontFamily: font.displaySemi, fontSize: 14, lineHeight: 22, color: color.text }}>{` ${unit}`}</Text>
      </Text>
      {perSide ? <Text variant="small" style={{ fontSize: 12, lineHeight: 15 }}>{tr('plan.perSide')}</Text> : null}
    </View>
  )
}
