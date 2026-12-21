/* Phase starten (Sheet mit Detents): Pause/krank, Urlaub, Verletzung, Equipment. Dauer als
   Auswahl; „offen“ = bis auf Weiteres, endet mit „Beenden“ im Plan-Tab. (Web: PhaseSheet)
   Verletzung: „Was tut weh?“ – Bereiche nach Körperregion (mehrere möglich), Dauer mit Enddatum,
   unten der Hinweis zur ärztlichen Abklärung und live, wie viele Übungen ruhen (Serie bleibt). */
import { useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import type { BodyArea, Equipment, PhaseKind } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, type Key } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { useApp } from '@/state/app'
import { Button, ChipChoices, color, font, Icon, Segmented, Text } from '@/ui'
import { Section } from '@/screens/plan/parts'
import { FormSheet } from '@/screens/training/parts'

const DURATIONS: { id: string; key: Key; days: number | null }[] = [
  { id: '3', key: 'plan.phase.dur.d3', days: 3 }, { id: '7', key: 'plan.phase.dur.d7', days: 7 },
  { id: '14', key: 'plan.phase.dur.d14', days: 14 }, { id: 'open', key: 'plan.phase.dur.open', days: null },
]
// Verletzung: in Wochen gedacht (heilt selten in drei Tagen)
const INJURY: { id: string; key: Key; days: number | null }[] = [
  { id: '7', key: 'training.phase.dur.w1', days: 7 }, { id: '14', key: 'training.phase.dur.w2', days: 14 },
  { id: '28', key: 'training.phase.dur.w4', days: 28 }, { id: 'open', key: 'training.phase.dur.open', days: null },
]
const KINDS: PhaseKind[] = ['pause', 'vacation', 'injury', 'equipment']

export default function PhaseScreen() {
  const param = useLocalSearchParams<{ kind?: string }>().kind
  const kind: PhaseKind = KINDS.includes(param as PhaseKind) ? (param as PhaseKind) : 'pause'
  return kind === 'injury' ? <InjuryPhase /> : <OtherPhase kind={kind} />
}

const toggle = <T,>(list: T[], x: T, on: boolean) => (on ? [...new Set([...list, x])] : list.filter(y => y !== x))

function InjuryPhase() {
  const { t } = useApp()
  const [dur, setDur] = useState('14')
  const [areas, setAreas] = useState<BodyArea[]>([])
  const days = INJURY.find(d => d.id === dur)!.days
  const phase = L.newPhase('injury', t.today, days, { tendons: areas })
  const valid = areas.length > 0
  const impact = valid ? L.phaseImpact(t.ix, t.state, catalogData(t.ix.catalog).meta, phase) : null

  const save = () => {
    if (!valid) return
    t.setState(st => L.withPhase(st, phase))
    toast(tr('common.toast.phaseStarted'), 'success')
    router.back()
  }

  return (
    <FormSheet title={tr('training.phase.title')} sub={tr('training.phase.intro')}
      footer={
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10 }} accessible>
            <Icon name="info" size={15} color={color.muted} />
            <Text variant="small" style={{ flex: 1 }}>{tr('training.phase.doctor')}</Text>
          </View>
          <Text variant="small" style={{ textAlign: 'center', fontFamily: font.bodySemi, color: valid ? color.text : color.muted }} accessibilityLiveRegion="polite">
            {impact ? `${tr('training.phase.impact', { n: impact.resting, total: impact.total })} · ${tr('training.phase.streak')}` : tr('training.phase.pick')}
          </Text>
          <Button variant="primary" size="lg" icon="check" disabled={!valid} title={tr('plan.phase.cta.injury')} onPress={save} />
        </View>
      }>
      <Text variant="small" style={{ marginTop: -6 }}>{tr('training.phase.multi')}</Text>
      {L.AREA_GROUPS.map(g => (
        <View key={g.id} style={{ gap: 8 }}>
          <Section title={tr(`training.phase.groups.${g.id}` as Key)} />
          <ChipChoices items={g.areas.map(a => ({ id: a as string, title: L.AREA_LABEL[a], on: areas.includes(a) }))}
            onToggle={(id, on) => setAreas(x => toggle(x, id as BodyArea, on))} />
        </View>
      ))}
      <Section title={tr('training.phase.duration')} />
      <Segmented label={tr('training.phase.duration')} value={dur} onChange={setDur}
        options={INJURY.map(d => ({ id: d.id, title: tr(d.key) }))} />
      <Text variant="small">{phase.to ? tr('training.phase.until', { date: L.fmtLongDate(phase.to) }) : tr('training.phase.open')}</Text>
    </FormSheet>
  )
}

function OtherPhase({ kind }: { kind: PhaseKind }) {
  const { t } = useApp()
  const [dur, setDur] = useState('7')
  const [equipment, setEquipment] = useState<Equipment[]>([])

  const save = () => {
    const days = DURATIONS.find(d => d.id === dur)!.days
    t.setState(st => L.withPhase(st, L.newPhase(kind, t.today, days, kind === 'equipment' ? { equipment } : {})))
    toast(tr('common.toast.phaseStarted'), 'success')
    router.back()
  }

  const choices = kind === 'equipment'
    ? (Object.entries(L.EQUIPMENT_LABEL) as [Equipment, string][]).map(([id, title]) => ({ id: id as string, title, on: equipment.includes(id) }))
    : []

  return (
    <FormSheet title={L.PHASE_LABEL[kind]} sub={tr(`plan.phase.intro.${kind}` as Key)}
      footer={<Button variant="primary" size="lg" icon="check" title={tr(`plan.phase.cta.${kind}` as Key)} onPress={save} />}>
      <Section title={tr('plan.phase.duration')} />
      <Segmented label={tr('plan.phase.duration')} value={dur} onChange={setDur}
        options={DURATIONS.map(d => ({ id: d.id, title: tr(d.key) }))} />
      {choices.length > 0 && <>
        <Section title={tr('plan.phase.available')} />
        <ChipChoices items={choices} onToggle={(id, on) => setEquipment(x => toggle(x, id as Equipment, on))} />
      </>}
    </FormSheet>
  )
}
