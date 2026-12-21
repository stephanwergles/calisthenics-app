/* Erfassung im nativen Sheet (Route log-set): Satz-Kacheln, Zielzeile über dem großen Zähler,
   Zusatzgewicht, Halte-Timer, „6 Wdh. speichern“, Notiz als Pille. Vorbelegung wie im Satz-Sheet;
   Speichern startet die Pause. */
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Keyboard, ScrollView, View, type LayoutChangeEvent } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { useHoldTimer, type HoldTimer } from '@lever/core/useHoldTimer.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { setSheet, useSetSheet } from '@/state/set-sheet'
import { Button, ButtonRow, color, CountdownRing, Counter, font, GUTTER, Icon, radius, Text } from '@/ui'
import { NoteInput, SetTiles } from './parts'
import { lastSaved } from './rest'

const haptic = (k: 'tap' | 'success' = 'tap') => platform().signals.haptic(k)

/** Inhalt des nativen Erfassungs-Sheets, von oben nach unten so gestapelt, wie das Sheet beim
    Hochziehen aufgeht: Satz-Kacheln, Zähler und Aktionen (Erfassung) · Notiz zum Satz (hochgezogen).
    Die Höhen der Stufen misst es selbst. Die Notiz-Pille öffnet das Feld direkt in der Erfassung –
    dann gibt es nur noch eine (höhere) Stufe. */
export function SetSheetContent({ slot }: { slot: L.SlotView }) {
  const { t } = useApp()
  const { sel } = useSetSheet()
  const ex = slot.step.exercise
  const setNo = slot.state === 'open' ? L.nextSetNo(slot) : null
  const [note, setNote] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  useEffect(() => { setNote(''); setNoteOpen(false) }, [setNo, slot.pid])
  // Notiz zu einem früheren Satz heute – genau jetzt wichtig („Satz 1: Ellenbogen gezwickt“)
  const earlier = slot.sets.filter(x => x.note).sort((a, b) => b.set - a.set)[0]
  const undo = () => slot.state === 'skipped'
    ? t.updateToday(x => L.withSkip(x, ex.id, false))
    : t.setState(st => ({ ...st, paused: st.paused.filter(p => p !== slot.pid) }))

  // Unterkanten der Blöcke → Höhen des Sheets (plus Luft und den Abstand, um den das Sheet
  // über dem unteren Rand schwebt)
  const bottom = 14
  const [edges, setEdges] = useState<[number, number, number]>([0, 0, 0])
  const edge = (i: 1 | 2) => (e: LayoutChangeEvent) => {
    const y = Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height)
    setEdges(old => (Math.abs(old[i] - y) > 1 ? (old.map((v, j) => (j === i ? y : v)) as [number, number, number]) : old))
  }
  const withNote = setNo !== null && !noteOpen
  useEffect(() => {
    if (!edges[1] || (withNote && !edges[2])) return
    const d = [edges[1] + bottom, ...(withNote ? [edges[2] + 4 + bottom] : [])]
    const cur = setSheet.get().detents
    if (d.length !== cur.length || d.some((v, i) => Math.abs(v - cur[i]) > 1)) setSheet.set({ detents: d })
  }, [edges, withNote, bottom])

  // hochgezogen zeigt die Notiz, die Tastatur kommt erst mit Tipp ins Feld; wieder runter: Tastatur weg
  useEffect(() => { if (sel === 0 && !noteOpen) Keyboard.dismiss() }, [sel, noteOpen])

  // Tastatur für die Notiz: hebt iOS das Sheet nicht weit genug an (wenig Platz), rückt der Inhalt
  // das Notizfeld über die Tastatur; Tipps auf „Speichern“ gehen trotzdem durch
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const [kb, setKb] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { setKb(true); setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60) })
    const hide = Keyboard.addListener('keyboardDidHide', () => { setKb(false); scroll.current?.scrollTo({ y: 0, animated: true }) })
    return () => { show.remove(); hide.remove() }
  }, [])

  const noteField = (autoFocus: boolean) => setNo !== null && (
    <NoteInput label={tr('training.focus.noteSet', { set: setNo })} value={note} onChangeText={setNote} autoFocus={autoFocus}
      placeholder={tr('training.focus.noteSetPlaceholder')} />
  )

  return (
    <ScrollView ref={scroll} style={{ flex: 1 }} scrollEnabled={kb} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false} accessibilityLabel={tr('training.focus.logSet')}
      contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 22, paddingBottom: 4, gap: 14 }}>
      <SetTiles slot={slot} setNo={setNo} />
      <View onLayout={edge(1)} style={{ gap: 12 }}>
        {slot.state === 'skipped' || slot.state === 'paused' ? (
          <View style={{ gap: 10, paddingBottom: 6 }}>
            <Text variant="muted">{slot.state === 'skipped' ? tr('training.skippedToday') : tr('training.pausedUntil')}</Text>
            <Button icon="undo" block title={slot.state === 'skipped' ? tr('training.undoSkip') : tr('training.resume')} onPress={undo} />
          </View>
        ) : setNo === null ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10 }} accessible>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: color.done, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={12} color={color.onDone} weight="bold" />
            </View>
            <Text variant="label" style={{ flex: 1 }}>{tn('training.focus.allLogged', slot.planned, { sets: L.fmtSetValues(slot.sets, ex) })}</Text>
          </View>
        ) : (
          <SetInput key={`${slot.pid}-${setNo}`} slot={slot} setNo={setNo} note={note} />
        )}
        {setNo !== null && (noteOpen ? noteField(true) : (
          // Fuß: letzte Notiz von heute links, die Notiz-Pille rechts (hochgezogen ist das Feld schon da)
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
            <View style={{ flex: 1 }}>
              {earlier ? (
                <Text variant="small" numberOfLines={2} style={{ color: color.muted }}>
                  <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.text }}>{tr('training.run.noteOf', { set: earlier.set })} </Text>
                  {earlier.note}
                </Text>
              ) : null}
            </View>
            {sel === 0 && (
              <Button icon="note" title={tr('training.focus.noteShort')}
                label={tr('training.run.noteOpen', { set: setNo })} onPress={() => setNoteOpen(true)} />
            )}
          </View>
        ))}
      </View>
      {withNote && (
        <View onLayout={edge(2)} style={{ paddingTop: 2 }}>
          {noteField(false)}
        </View>
      )}
    </ScrollView>
  )
}

/** Erfassung des nächsten Satzes – Vorbelegung wie im Satz-Sheet; Halteübungen mit Timer */
function SetInput({ slot, setNo, note }: { slot: L.SlotView; setNo: number; note: string }) {
  const { t, rest, pick, setRestView } = useApp()
  const ex = slot.step.exercise, target = slot.step.target
  const seconds = ex.unit === 'seconds'
  const parts = L.targetParts(target, ex, slot.planned)
  const init = L.prefill(slot.sets, slot.last?.sets ?? [], setNo, target, ex, slot.goal)
  const [value, setValue] = useState(init.value)
  const [weight, setWeight] = useState(init.weightKg)
  const stepBy = seconds ? 5 : 1
  // Halteübungen: Timer mit Vorlauf; bis er durch ist, ist „Timer starten“ die Hauptaktion
  const hold = useHoldTimer()
  const timing = hold.phase === 'prep' || hold.phase === 'hold'
  const timerFirst = seconds && hold.phase !== 'done'
  const lastSet = slot.last?.sets.find(x => x.set === setNo)
  // vorbelegt mit dem Wert vom letzten Mal: als solcher gekennzeichnet, bis man ihn ändert
  const asLast = !!lastSet && value === lastSet.value && weight === (lastSet.weightKg ?? 0)
  const reach = L.setReach(value, target)
  const valueText = L.fmtSetAmount({ value, weightKg: weight }, ex)

  const save = () => {
    Keyboard.dismiss()
    const n = L.cleanNote(note)
    t.updateToday(s => L.withSet(s, { exercise: ex.id, progression: slot.pid, set: setNo, value, ...(weight ? { weightKg: weight } : {}), ...(n ? { note: n } : {}) }))
    t.startSession()
    haptic('success')
    rest.start(target.restSec)
    // Rückmeldung für den Pausen-Screen: Satz und Wert (antippbar zum Korrigieren)
    const summary = tr('training.pause.lastSet', { set: setNo, value: valueText })
    lastSaved.current = { pid: slot.pid, set: setNo }
    // letzter geplanter Satz → nach der Pause geht es mit der nächsten offenen Übung weiter
    if (L.nextSetNo({ sets: [...slot.sets, { exercise: ex.id, progression: slot.pid, set: setNo, value: 0 }], planned: slot.planned }) === null) pick(undefined)
    if (target.restSec > 0) setRestView(summary)
  }

  return (
    <View style={{ gap: 14 }}>
      {/* Ziel über der Zahl – entscheidet, ob der Satz gut war; „Ziel erreicht“, sobald die Schwelle steht */}
      <View style={{ alignItems: 'center', gap: 2 }} accessible accessibilityLiveRegion="polite">
        <Text style={{ fontFamily: font.bodySemi, fontSize: 17, lineHeight: 22, color: color.text }}>{tr('training.target', { target: parts.perSet })}</Text>
        {reach === 'top' ? <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.accent }}>{tr('training.run.targetReached')}</Text> : null}
      </View>
      {timing ? <HoldRing hold={hold} /> : (
        <Counter value={value} onChange={setValue} label={seconds ? tr('sheets.set.seconds') : tr('sheets.set.reps')} min={1} step={stepBy}
          size={88} buttonSize={68} unit={parts.unit} hint={asLast ? tr('training.run.asLast') : undefined} style={{ paddingHorizontal: 6 }} />
      )}
      {/* Zusatzgewicht als eine zusammenhängende Steuerung unter dem Zähler – zurückhaltender als die Wiederholungen */}
      {ex.weighted && (
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 4, borderRadius: radius.pill, backgroundColor: color.card2, borderWidth: 1, borderColor: color.line }}>
          <Button icon="minus" variant="ghost" label={tr('training.focus.weightLess')} disabled={weight <= 0} onPress={() => setWeight(w => Math.max(0, +(w - 2.5).toFixed(1)))} />
          <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${tr('training.focus.weight')}: ${L.fmtNum(weight)} kg`}>
            <Text style={{ fontFamily: font.bodyBold, fontSize: 11, lineHeight: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: color.muted }}>{tr('training.focus.weight')}</Text>
            <Text style={{ fontFamily: font.display, fontSize: 22, lineHeight: 26, color: weight ? color.text : color.muted, fontVariant: ['tabular-nums'] }}>
              {weight ? `+${L.fmtNum(weight)}` : '0'}<Text style={{ fontFamily: font.displaySemi, fontSize: 14, color: color.muted }}> kg</Text>
            </Text>
          </View>
          <Button icon="plus" variant="ghost" label={tr('training.focus.weightMore')} onPress={() => setWeight(w => +(w + 2.5).toFixed(1))} />
        </View>
      )}
      {hold.phase === 'done' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }} accessible accessibilityLiveRegion="polite">
          <Icon name="check" size={15} color={color.text} />
          <Text variant="small" style={{ color: color.text, fontFamily: font.bodySemi }}>{tr('training.focus.held', { n: value })}</Text>
        </View>
      )}
      {/* Abstand zum Zähler, damit ein Tipp daneben nicht speichert */}
      <ButtonRow style={{ marginTop: 8 }}>
        {seconds && (timing
          ? <Button size="lg" icon="close" title={tr('training.focus.cancelTimer')} onPress={hold.cancel} style={{ flex: 1 }} />
          : <Button variant={timerFirst ? 'primary' : 'secondary'} size="lg" icon="timer" style={{ flex: 1 }}
              title={hold.phase === 'done' ? tr('training.focus.againShort') : tr('training.focus.timerShort')}
              onPress={() => hold.start(value)} />)}
        <Button variant={timerFirst ? 'secondary' : 'primary'} size="lg" icon="check" style={{ flex: 1 }}
          title={tr('training.run.save', { value: valueText })} onPress={save} />
      </ButtonRow>
    </View>
  )
}

/** Großer Ring während des Halte-Timers: erst Vorlauf zum Positionieren, dann Halten */
function HoldRing({ hold }: { hold: HoldTimer }) {
  const prep = hold.phase === 'prep'
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityRole="timer"
      accessibilityLabel={`${hold.left} s, ${prep ? tr('training.focus.inPosition') : tr('training.focus.hold')}`}>
      <CountdownRing size={170} stroke={10} end={hold.end} totalMs={hold.spanMs} tint={prep ? color.muted : color.accent}>
        <Text style={{ fontFamily: font.displayBlack, fontSize: 64, lineHeight: 66, color: prep ? color.text : color.accent, fontVariant: ['tabular-nums'] }}>{hold.left}</Text>
        <Text variant="small" style={{ fontFamily: font.bodyBold, textTransform: 'uppercase', letterSpacing: 1 }}>
          {prep ? tr('training.focus.inPosition') : tr('training.focus.hold')}
        </Text>
      </CountdownRing>
    </View>
  )
}
