/* Cardio anlegen, bearbeiten, löschen (Route activity, natives formSheet mit Liquid Glass).
   Datum als Pille (aufklappbar: die letzten 7 Tage), Arten als Kacheln mit Symbol, Dauer als großer
   Zähler mit „Letztes Mal: …“, Kilometer und Höhenmeter optional (Komma erlaubt), „Speichern“ über
   die volle Breite. Neue Einträge starten mit den Werten des letzten Eintrags dieser Art.
   Params: date (YYYY-MM-DD), optional id (bearbeiten), optional from=day (geöffnet aus dem Tag im
   Verlauf – nach dem Löschen schließen dann beide). (Web: ActivitySheet in Sheets.tsx) */
import { useMemo, useState } from 'react'
import { Platform, Pressable, ScrollView, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as L from '@lever/core/logic.ts'
import { intl, t as tr } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { CARDIO_FIELDS, CARDIO_KINDS, type Activity } from '@lever/domain/model.ts'
import { useApp } from '@/state/app'
import { activityIcon, Button, color, Counter, font, GUTTER, Icon, radius, space, Text, type IconName } from '@/ui'
import { confirmRemoveActivity } from './actions'

type Kind = Activity['kind']

const kindIcon = (k: Kind): IconName => (k === 'other' ? 'more' : activityIcon(k))

export function ActivityEditor() {
  const { t } = useApp()
  const insets = useSafeAreaInsets()
  const p = useLocalSearchParams<{ date?: string; id?: string; from?: string }>()
  const existing = p.id ? t.activities.find(a => a.id === p.id) : undefined
  // letzter Cardio-Eintrag je Art – Vorbelegung und „Letztes Mal“
  const lastOf = useMemo(() => {
    const m = new Map<Kind, Activity>()
    for (const a of [...t.activities].sort((x, y) => (x.date < y.date ? -1 : 1))) if (a.id !== existing?.id) m.set(a.kind, a)
    return m
  }, [t.activities, existing?.id])
  const latest = useMemo(() => [...lastOf.values()].filter(a => (CARDIO_KINDS as readonly string[]).includes(a.kind)).sort((x, y) => (x.date < y.date ? 1 : -1))[0], [lastOf])
  const start = existing ?? latest
  const [date, setDate] = useState(existing?.date ?? (p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : t.today))
  const [pickDate, setPickDate] = useState(false)
  const [kind, setKind] = useState<Kind>(start?.kind ?? 'run')
  const [min, setMin] = useState(start?.durationMin ?? 30)
  const [km, setKm] = useState(start?.distanceKm ?? 0)
  const [hm, setHm] = useState(start?.elevationM ?? 0)

  const kinds: Kind[] = [...CARDIO_KINDS, ...(existing?.kind === 'workout' ? ['workout' as const] : [])]
  // Distanz/Höhenmeter nur, wo sie zur Art passen (Klettern, Seilspringen: nur Minuten)
  const fields = (CARDIO_FIELDS as Record<string, { km?: boolean; hm?: boolean }>)[kind] ?? { km: true, hm: true }
  const last = lastOf.get(kind)
  const choose = (k: Kind) => {
    setKind(k)
    // neuer Eintrag: Werte vom letzten Mal dieser Art übernehmen
    const prev = lastOf.get(k)
    if (!existing && prev) { setMin(prev.durationMin ?? min); setKm(prev.distanceKm ?? 0); setHm(prev.elevationM ?? 0) }
  }

  const save = () => {
    // Zeitstempel statt laufender Nummer: nach dem Löschen eines Eintrags würde eine Nummer kollidieren
    const base: Activity = existing ?? { id: `${date}-${kind}-${Date.now().toString(36)}`, date, kind }
    const { distanceKm: _k, elevationM: _h, ...rest } = base
    t.addActivity({ ...rest, date, kind, durationMin: min, ...(km && fields.km ? { distanceKm: km } : {}), ...(hm && fields.hm ? { elevationM: hm } : {}) })
    platform().signals.haptic('success')
    router.back()
  }
  const remove = async () => {
    if (!existing || !(await confirmRemoveActivity(t, existing))) return
    if (p.from === 'day') router.dismiss(2)
    else router.back()
  }

  // „Heute, 21. Dezember“ / „Gestern, …“ / „Mo, 14. Dezember“
  const dayName = (d: string) => {
    const long = new Date(`${d}T12:00`).toLocaleDateString(intl(), { day: 'numeric', month: 'long' })
    const rel = d === t.today ? tr('history.today') : d === L.addDays(t.today, -1) ? tr('history.yesterday') : L.WEEKDAY_SHORT[L.weekdayOf(d)]
    return `${rel}, ${long}`
  }
  const recent = Array.from({ length: 7 }, (_, i) => L.addDays(t.today, -i))

  return (
    <View style={{ flex: 1, backgroundColor: Platform.OS === 'ios' ? 'transparent' : color.card }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 28, paddingBottom: 16, gap: space.md }} keyboardShouldPersistTaps="handled">
        <Text variant="display" accessibilityRole="header">{existing ? tr('history.cardioEdit') : tr('history.addCardio')}</Text>

        {/* Datum als Pille; aufgeklappt die letzten 7 Tage */}
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr('history.pickDate')}: ${dayName(date)}`} accessibilityState={{ expanded: pickDate }}
          onPress={() => { platform().signals.haptic('tap'); setPickDate(v => !v) }}
          style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 16, borderRadius: 22,
            borderWidth: 1, borderColor: color.controlLine, backgroundColor: pressed ? color.card2 : color.control })}>
          <Icon name="calendar" size={15} color={color.text} />
          <Text variant="label">{dayName(date)}</Text>
          <Icon name={pickDate ? 'collapse' : 'down'} size={12} color={color.text} />
        </Pressable>
        {pickDate && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -GUTTER }}>
            <View style={{ width: GUTTER - 8 }} />
            {recent.map(d => {
              const on = d === date
              return (
                <Pressable key={d} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={dayName(d)}
                  onPress={() => { platform().signals.haptic('tap'); setDate(d); setPickDate(false) }}
                  style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center', borderWidth: 1,
                    borderColor: on ? color.accent : color.controlLine, backgroundColor: on ? color.accent : color.control }}>
                  <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: on ? color.onAccent : color.text }}>
                    {d === t.today ? tr('history.today') : d === L.addDays(t.today, -1) ? tr('history.yesterday') : `${L.WEEKDAY_SHORT[L.weekdayOf(d)]} ${Number(d.slice(8))}.`}
                  </Text>
                </Pressable>
              )
            })}
            <View style={{ width: GUTTER - 8 }} />
          </ScrollView>
        )}

        {/* Arten als Kacheln mit Symbol, drei je Zeile */}
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {kinds.map(k => {
            const on = k === kind
            return (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={L.activityKindLabel(k)}
                onPress={() => { platform().signals.haptic('tap'); choose(k) }}
                style={({ pressed }) => ({ width: '31.8%', minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.lg, borderCurve: 'continuous',
                  borderWidth: 1, borderColor: on ? color.accent : color.controlLine, backgroundColor: on ? color.accent : pressed ? color.card2 : color.control })}>
                <Icon name={kindIcon(k)} size={18} color={on ? color.onAccent : color.text} />
                <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: on ? color.onAccent : color.text }}>{L.activityKindLabel(k)}</Text>
              </Pressable>
            )
          })}
        </View>

        {/* Dauer */}
        <View style={{ gap: 10, marginTop: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
            <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('history.duration')}</Text>
            {last && L.fmtActivity(last) ? <Text variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>{tr('history.lastTime', { facts: L.fmtActivity(last) })}</Text> : null}
          </View>
          <Counter label={tr('sheets.cardio.minutes')} value={min} onChange={setMin} min={1} step={5} size={72} unit="min" />
        </View>

        {/* Distanz und Höhenmeter, optional */}
        {(fields.km || fields.hm) && (
          <View style={{ borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, paddingHorizontal: 16 }}>
            {fields.km && <Field label={tr('sheets.cardio.km')} value={km} onChange={setKm} step={kind === 'swim' ? 0.1 : 0.5} decimal unit="km" />}
            {fields.km && fields.hm && <View style={{ height: 1, backgroundColor: color.line }} />}
            {fields.hm && <Field label={tr('sheets.cardio.elevation')} value={hm} onChange={setHm} step={10} unit="hm" />}
          </View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: GUTTER, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 12) + 4, gap: 10 }}>
        <Button variant="primary" icon="check" block title={tr('history.saveCardio')} onPress={save} />
        {existing && <Button variant="ghost" icon="trash" block title={tr('history.deleteActivity')} onPress={() => void remove()} />}
      </View>
    </View>
  )
}

/** optionale Zahl in einer Zeile: Beschriftung + „optional“ links, kleiner Zähler rechts („–“ bei 0) */
function Field({ label, value, onChange, step, decimal, unit }: { label: string; value: number; onChange: (n: number) => void; step: number; decimal?: boolean; unit: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64 }}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label">{label}</Text>
        <Text variant="small" style={{ fontSize: 12 }}>{tr('history.optional')}</Text>
      </View>
      <Counter label={label} value={value} onChange={onChange} step={step} decimal={decimal} size={22} buttonSize={44}
        format={n => (n ? `${L.fmtNum(n)} ${unit}` : '–')} style={{ width: 190, gap: 6 }} />
    </View>
  )
}
