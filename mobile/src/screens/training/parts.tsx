/* Bausteine des Trainings-Bereichs (Fokus, Satz-Sheet, Übungsplan, Abschluss): Gerüst für
   Form-Sheets mit Glas-Hintergrund, Satz-Kacheln, Notizfeld, Checklisten-Gruppe, Übungszeile,
   Ziel-Anzeige und das ⋯-Menü im Inhalt (natives Aktionsblatt). */
import { useState, type ComponentRef, type Ref } from 'react'
import { ActionSheetIOS, Pressable, ScrollView, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { choose, color, ExerciseStill, font, GUTTER, hasClip, Icon, radius, space, Text, type IconName } from '@/ui'

const haptic = () => platform().signals.haptic('tap')

/** Inhalt eines Form-Sheets (Detents, Glas): Titel, Untertitel, Inhalt, Aktion am Ende des Inhalts.
    Die Aktion ist bewusst nicht unten angeheftet: in der halbhohen Detent-Stufe begrenzt iOS die
    Scrollfläche nicht, ein fester Fuß lag dann über langem Inhalt (Verletzungs-Sheet). Durchsichtig,
    damit der native Sheet-Hintergrund (Liquid Glass) bleibt. */
export function FormSheet({ title, sub, children, footer }: {
  title: string; sub?: string; children?: React.ReactNode; footer?: React.ReactNode
}) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
      contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 28, paddingBottom: Math.max(insets.bottom, 12) + 8, gap: space.md }}>
      <View style={{ gap: 4, marginBottom: space.xs }}>
        <Text variant="display" accessibilityRole="header">{title}</Text>
        {sub ? <Text variant="muted">{sub}</Text> : null}
      </View>
      {children}
      {footer ? <View style={{ gap: 10, marginTop: space.sm }}>{footer}</View> : null}
    </ScrollView>
  )
}

/** Mehrzeiliges Notizfeld (Satz, Einheit) */
export function NoteInput({ label, style, ...rest }: TextInputProps & { label: string; style?: StyleProp<ViewStyle>; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="note" size={14} color={color.muted} />
        <Text variant="small" style={{ fontFamily: font.bodySemi }}>{label}</Text>
      </View>
      <TextInput
        // Zeilenschalter = Fertig: mehrzeilig nur zum Umbrechen, sonst gäbe es keinen Weg, die Tastatur zu schließen
        multiline returnKeyType="done" submitBehavior="blurAndSubmit"
        maxLength={L.NOTE_MAX} keyboardAppearance="dark" placeholderTextColor={color.muted}
        selectionColor={color.accent} accessibilityLabel={label}
        style={{
          minHeight: 64, maxHeight: 140, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12,
          backgroundColor: color.card2, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line,
          color: color.text, fontFamily: font.body, fontSize: 16, lineHeight: 21, textAlignVertical: 'top',
        }}
        {...rest} />
    </View>
  )
}

export interface MenuAction { title: string; onPress: () => void; destructive?: boolean }
/** ⋯-Menü im Inhalt (Training): auf iOS das native Aktionsblatt, sonst die Auswahl als Dialog */
export function showMenu(title: string, actions: MenuAction[]) {
  haptic()
  if (process.env.EXPO_OS === 'ios') {
    const cancel = actions.length
    ActionSheetIOS.showActionSheetWithOptions({
      title, options: [...actions.map(a => a.title), tr('common.cancel')], cancelButtonIndex: cancel,
      destructiveButtonIndex: actions.flatMap((a, i) => (a.destructive ? [i] : [])), userInterfaceStyle: 'dark',
    }, i => { if (i !== cancel) actions[i]?.onPress() })
    return
  }
  void choose({ title, options: actions.map((a, i) => ({ id: String(i), title: a.title, destructive: a.destructive })) })
    .then(id => { if (id !== null) actions[Number(id)]?.onPress() })
}

/** Ziel rechts in Zeilen und auf der Technik-Seite: „3 × 4–6 Wdh.“ in Barlow Condensed, „je Seite“ klein darunter */
export function TargetFigure({ parts, size = 20, align = 'right' }: { parts: L.TargetParts; size?: number; align?: 'left' | 'right' }) {
  return (
    <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }} accessible accessibilityLabel={parts.full}>
      <Text style={{ fontFamily: font.display, fontSize: size, lineHeight: Math.round(size * 1.15), color: color.text, fontVariant: ['tabular-nums'] }}>
        {parts.main}<Text style={{ fontFamily: font.displaySemi, fontSize: Math.round(size * 0.7), color: color.text }}> {parts.unit}</Text>
      </Text>
      {parts.perSide ? <Text variant="small" style={{ fontSize: 12, lineHeight: 15 }}>{tr('training.perSide')}</Text> : null}
    </View>
  )
}

/** Satz-Kacheln: oben klein „Satz n“, darunter groß das Ergebnis (offen „–“ mit „zuletzt 6“).
    Aktiver Satz am stärksten (Volt-Rand), erledigte ruhig mit kleinem Haken, Notiz als Symbol.
    „+ Satz“ am Ende; langes Drücken auf den letzten offenen Satz nimmt ihn heraus.
    Tipp auf eine Kachel öffnet das Satz-Sheet (Korrigieren, Löschen, Notiz). */
export function SetTiles({ slot, setNo }: { slot: L.SlotView; setNo: number | null }) {
  const { t } = useApp()
  const ex = slot.step.exercise
  const bars = Math.max(slot.planned, ...slot.sets.map(x => x.set))
  const maxLogged = Math.max(0, ...slot.sets.map(x => x.set))
  const canRemove = slot.planned > Math.max(1, maxLogged)
  const open = (n: number) => router.push({ pathname: '/set', params: { pid: slot.pid, setNo: String(n) } })
  const remove = () => { haptic(); t.updateToday(x => L.withPlan(x, slot.pid, slot.planned - 1)) }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, gap: 8 }} accessibilityLabel={tr('training.focus.sets')}>
      {Array.from({ length: bars }, (_, i) => {
        const n = i + 1
        const v = slot.sets.find(x => x.set === n)
        const current = !v && n === setNo
        const last = slot.last?.sets.find(x => x.set === n)
        const removable = !v && n === slot.planned && canRemove
        return (
          <Pressable key={n} onPress={() => { haptic(); open(n) }} onLongPress={removable ? remove : undefined} accessibilityRole="button"
            accessibilityLabel={v ? tr('training.focus.setEdit', { set: n, value: L.fmtSet(v, ex) }) : tr('training.focus.setLog', { set: n })}
            accessibilityHint={!v && last ? tr('training.run.lastN', { value: L.fmtSet(last, ex) }) : undefined}
            accessibilityActions={removable ? [{ name: 'remove', label: tr('training.run.removeSet') }] : undefined}
            onAccessibilityAction={removable ? e => { if (e.nativeEvent.actionName === 'remove') remove() } : undefined}
            style={({ pressed }) => ({
              flex: 1, minWidth: 64, height: 58, paddingHorizontal: 10, paddingTop: 7, paddingBottom: 6, gap: 1,
              borderRadius: 14, borderCurve: 'continuous',
              backgroundColor: current ? color.accentDim : color.card2,
              borderWidth: current ? 2 : 1, borderColor: current ? color.accent : v ? 'transparent' : 'rgba(255,255,255,0.14)',
              opacity: pressed ? 0.75 : 1,
            })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 12, lineHeight: 15, color: current ? color.accent : color.muted }}>
                {tr('training.run.setN', { n })}
              </Text>
              {v ? <Icon name="check" size={11} color={color.text} weight="bold" /> : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <Text style={{ fontFamily: font.display, fontSize: 22, lineHeight: 26, color: v ? color.text : current ? color.text : color.muted, fontVariant: ['tabular-nums'] }}>
                {v ? String(v.value) : '–'}
              </Text>
              {v?.weightKg ? <Text style={{ fontFamily: font.bodySemi, fontSize: 11, color: color.muted }}>+{L.fmtNum(v.weightKg)} kg</Text> : null}
              {!v && last ? <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.body, fontSize: 11, color: color.muted }}>{tr('training.run.lastN', { value: last.value })}</Text> : null}
              {v?.note ? <View style={{ marginLeft: 'auto' }}><Icon name="note" size={12} color={color.muted} /></View> : null}
            </View>
          </Pressable>
        )
      })}
      <Pressable onPress={() => { haptic(); t.updateToday(x => L.withPlan(x, slot.pid, slot.planned + 1)) }}
        accessibilityRole="button" accessibilityLabel={tr('training.focus.setMore')}
        style={({ pressed }) => ({
          minWidth: 76, height: 58, paddingHorizontal: 12, borderRadius: 14, borderCurve: 'continuous', flexDirection: 'row', gap: 6,
          alignItems: 'center', justifyContent: 'center',
          backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : color.glass, borderWidth: 1, borderColor: color.glassLine,
        })}>
        <Icon name="plus" size={14} color={color.text} weight="bold" />
        <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.text }}>{tr('training.run.addSet')}</Text>
      </Pressable>
    </ScrollView>
  )
}

/** Aufklappbare Checkliste (Warm-up, Cool-down): Titel, Zeile darunter („6 Übungen“), Zähler erst im
    laufenden Training; `next` = Markierung „Als Nächstes“ (vor dem Start). Komplett = zu mit Haken. */
export function ChecklistGroup({ title, sub, items, onToggle, showCount = true, next }: {
  title: string
  sub?: string
  items: { id: string; title: string; sub?: string; on: boolean }[]
  onToggle: (id: string, on: boolean) => void
  showCount?: boolean
  next?: boolean
}) {
  const [open, setOpen] = useState(false)
  const n = items.filter(x => x.on).length
  const complete = n === items.length && items.length > 0
  return (
    <View style={{ backgroundColor: next ? color.accentDim : color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: next ? color.accentLine : color.line, overflow: 'hidden' }}>
      <Pressable onPress={() => { haptic(); setOpen(o => !o) }} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={[next ? tr('training.list.nextMark') : null, title, sub, showCount ? `${n}/${items.length}` : null].filter(Boolean).join(', ')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: pressed ? 'rgba(255,255,255,0.05)' : 'transparent' })}>
        <View style={{ flex: 1, gap: 2 }}>
          {next ? <Text variant="eyebrow" style={{ fontSize: 11, lineHeight: 14, color: color.text }}>{tr('training.list.nextMark')}</Text> : null}
          <Text variant="title" style={{ fontSize: 19 }}>{title}</Text>
          {sub ? <Text variant="small">{sub}</Text> : null}
        </View>
        {complete ? <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color.done, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={13} color={color.onDone} weight="bold" /></View>
          : showCount ? <Text style={{ fontFamily: font.display, fontSize: 17, color: color.muted, fontVariant: ['tabular-nums'] }}>{n}/{items.length}</Text> : null}
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="down" size={14} color={color.muted} /></View>
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
          {items.map(x => (
            <Pressable key={x.id} accessibilityRole="checkbox" accessibilityState={{ checked: x.on }}
              accessibilityLabel={[x.title, x.sub].filter(Boolean).join(', ')}
              onPress={() => { haptic(); onToggle(x.id, !x.on) }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
              <View style={{
                width: 24, height: 24, borderRadius: 7, borderCurve: 'continuous', borderWidth: x.on ? 0 : 1.5, borderColor: color.controlLine,
                backgroundColor: x.on ? color.done : 'transparent', alignItems: 'center', justifyContent: 'center',
              }}>
                {x.on && <Icon name="check" size={14} color={color.onDone} weight="bold" />}
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant="label" style={{ color: x.on ? color.muted : color.text }}>{x.title}</Text>
                {x.sub ? <Text variant="small">{x.sub}</Text> : null}
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  )
}

/** Zeile mit Übung: Standbild (oder Zustandsmarke), Name, Zusatzzeilen, rechts Wert */
export function ExerciseRow({ exercise, eyebrow, title, lines, trailing, mark, highlight, dim, onPress, label }: {
  exercise: L.SlotView['step']['exercise']
  eyebrow?: string
  title: string
  lines?: { text: string; accent?: boolean }[]
  trailing?: string
  mark?: 'done' | 'skipped' | 'paused' | 'add' | null
  highlight?: boolean
  dim?: boolean
  onPress: () => void
  label?: string
}) {
  const markIcon: IconName | null = mark === 'done' ? 'check' : mark === 'skipped' ? 'minus' : mark === 'paused' ? 'pause' : mark === 'add' ? 'plus' : null
  const clip = hasClip(exercise.id)
  return (
    <Pressable onPress={() => { haptic(); onPress() }} accessibilityRole="button"
      accessibilityLabel={label ?? [eyebrow, title, ...(lines ?? []).map(l => l.text), trailing].filter(Boolean).join(', ')}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 12,
        borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1,
        borderColor: highlight ? color.accentLine : 'transparent',
        backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : highlight ? color.accentDim : color.card,
      })}>
      <View style={{ width: 48, height: 48 }}>
        {clip
          ? <ExerciseStill exercise={exercise} style={{ width: 48, height: 48, borderRadius: 12, opacity: dim ? 0.45 : 1 }} />
          : <View style={{ width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center' }}>
              {markIcon && <Icon name={markIcon} size={16} color={mark === 'done' ? color.chalk : color.muted} />}
            </View>}
        {clip && markIcon && (
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: mark === 'done' ? color.chalk : color.card2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color.bg }}>
            <Icon name={markIcon} size={10} color={mark === 'done' ? color.onAccent : color.muted} weight="bold" />
          </View>
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {eyebrow ? <Text variant="eyebrow" style={{ fontSize: 11, lineHeight: 14 }}>{eyebrow}</Text> : null}
        <Text variant="label" numberOfLines={2} style={{ color: dim ? color.muted : color.text }}>{title}</Text>
        {lines?.map(l => <Text key={l.text} variant="small" style={l.accent ? { color: color.accent, fontFamily: font.bodySemi } : undefined}>{l.text}</Text>)}
      </View>
      {trailing ? <Text variant="small" numberOfLines={1} style={{ maxWidth: 120, textAlign: 'right', fontFamily: font.bodySemi, color: mark === 'done' ? color.text : color.muted }}>{trailing}</Text> : null}
    </Pressable>
  )
}

/** dünner Fortschrittsbalken (Sätze erledigt) */
export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const share = total ? Math.min(1, done / total) : 0
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: done }}
      style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
      <View style={{ width: `${share * 100}%`, height: '100%', borderRadius: 3, backgroundColor: color.done }} />
    </View>
  )
}
