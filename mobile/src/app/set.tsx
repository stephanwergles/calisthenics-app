/* Satz erfassen oder korrigieren (Web: SetSheet) – Params pid, setNo, note=1 (Notiz direkt offen).
   Gleicher Aufbau wie das Erfassungs-Sheet: Zielzeile über dem großen Zähler, ggf. Zusatzgewicht,
   Halte-Timer bei Sekunden-Übungen, Notiz. Speichern startet Pause und Session (nur beim ersten
   Erfassen); Löschen entfernt den Satz. */
import { useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { useHoldTimer } from '@lever/core/useHoldTimer.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, ButtonRow, color, Counter, font, Stepper, Text } from '@/ui'
import { FormSheet, NoteInput } from '@/screens/training/parts'

export default function SetRoute() {
  const { pid, setNo, note } = useLocalSearchParams<{ pid: string; setNo: string; note?: string }>()
  const { slots } = useApp()
  const slot = slots.find(s => s.pid === pid)
  const n = Number(setNo)
  if (!slot || !n) return <FormSheet title={tr('training.focus.logSet')} />
  return <SetForm key={`${pid}-${n}`} slot={slot} setNo={n} withNote={note === '1'} />
}

function SetForm({ slot, setNo, withNote }: { slot: L.SlotView; setNo: number; withNote: boolean }) {
  const { t, rest, pick } = useApp()
  const ex = slot.step.exercise, target = slot.step.target
  const existing = slot.sets.find(x => x.set === setNo)
  const init = L.prefill(slot.sets, slot.last?.sets ?? [], setNo, target, ex, slot.goal)
  const [value, setValue] = useState(init.value)
  const [weight, setWeight] = useState(init.weightKg)
  const [note, setNote] = useState(existing?.note ?? '')
  const [noteOpen, setNoteOpen] = useState(withNote || !!existing?.note)
  const seconds = ex.unit === 'seconds'
  const stepBy = seconds ? 5 : 1
  const hold = useHoldTimer()
  const timing = hold.phase === 'prep' || hold.phase === 'hold'
  const parts = L.targetParts(target, ex, slot.planned)
  const reach = L.setReach(value, target)
  const lastSet = slot.last?.sets.find(x => x.set === setNo)
  const asLast = !existing && !!lastSet && value === lastSet.value && weight === (lastSet.weightKg ?? 0)

  const save = () => {
    const n = L.cleanNote(note)
    t.updateToday(s => L.withSet(s, { exercise: ex.id, progression: slot.pid, set: setNo, value, ...(weight ? { weightKg: weight } : {}), ...(n ? { note: n } : {}) }))
    platform().signals.haptic('success')
    // Korrektur eines erfassten Satzes: keine neue Pause
    if (!existing) {
      t.startSession()
      rest.start(target.restSec)
      // letzte offene Satz-Nummer erfasst → Fokus wandert zur nächsten offenen Übung
      if (slot.sets.length + 1 >= slot.planned) pick(undefined)
    }
    router.back()
  }
  const remove = () => { t.updateToday(s => L.withoutSet(s, ex.id, setNo)); router.back() }
  const weightLabel = tr('sheets.set.weight')
  const amount = L.fmtSetAmount({ value, weightKg: weight }, ex)

  return (
    <FormSheet title={tr('training.run.setN', { n: setNo })} sub={ex.name}
      footer={
        <ButtonRow>
          {existing && <Button variant="danger" size="lg" icon="trash" label={tr('sheets.set.delete')} onPress={remove} />}
          <Button variant="primary" size="lg" icon="check" style={{ flex: 1 }}
            title={existing ? tr('training.run.change', { set: setNo }) : tr('training.run.save', { value: amount })} onPress={save} />
        </ButtonRow>
      }>
      <View style={{ alignItems: 'center', gap: 2 }} accessible accessibilityLiveRegion="polite">
        <Text style={{ fontFamily: font.bodySemi, fontSize: 17, lineHeight: 22, color: color.text }}>{tr('training.target', { target: parts.perSet })}</Text>
        {reach === 'top' ? <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.accent }}>{tr('training.run.targetReached')}</Text> : null}
      </View>
      <Counter value={value} onChange={setValue} label={seconds ? tr('sheets.set.seconds') : tr('sheets.set.reps')} min={1} step={stepBy}
        size={84} buttonSize={64} unit={parts.unit} hint={asLast ? tr('training.run.asLast') : undefined} />
      {ex.weighted && (
        <Stepper label={weightLabel} value={`${L.fmtNum(weight)} kg`}
          minusLabel={tr('sheets.decrease', { label: weightLabel })} plusLabel={tr('sheets.increase', { label: weightLabel })}
          onMinus={() => setWeight(w => Math.max(0, +(w - 2.5).toFixed(1)))} onPlus={() => setWeight(w => +(w + 2.5).toFixed(1))} />
      )}
      {seconds && (
        timing
          ? <Button icon="close" block title={`${hold.left} s · ${tr('training.focus.cancelTimer')}`} onPress={hold.cancel} />
          : <Button icon="timer" block
              title={hold.phase === 'done' ? tr('training.focus.again', { n: value }) : tr('sheets.set.startTimer', { n: value })}
              onPress={() => hold.start(value)} />
      )}
      {noteOpen ? (
        <NoteInput label={tr('sheets.set.note')} value={note} onChangeText={setNote} autoFocus={withNote || !existing?.note}
          placeholder={tr('sheets.set.notePlaceholder')} />
      ) : (
        <View style={{ alignItems: 'center' }}>
          <Button icon="note" title={tr('training.focus.noteShort')} label={tr('sheets.set.addNote')} onPress={() => setNoteOpen(true)} />
        </View>
      )}
    </FormSheet>
  )
}
