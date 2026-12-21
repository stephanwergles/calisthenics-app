/* Workout: Eyebrow „Heute“ bzw. die Plantage, Name, Schwerpunkt, „11 Übungen · 33 Sätze · ca. 1 h 30 min“.
   Übungen nummeriert in Blöcken (Skill zuerst, nur Anzeige), Ziel rechts groß, Stufen-Segmente; „Bearbeiten“
   neben „Übungen“ (dann Tipp auf eine Übung → Sätze/Reihenfolge), ein „Hinzufügen“ (Übung oder Runden-Block),
   Tage-Wähler „Im Plan am“. Umbenennen und Löschen im ⋯-Menü. Änderungen nur über t.editPlan, Löschen =
   archived. id = „new“: erst den Namen, dann weiter in das neue Workout. */
import { useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import type { Weekday, Workout } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { useApp } from '@/state/app'
import { Button, color, DayPicker, EmptyLine, ExerciseStill, font, radius, Segments, SheetScreen, Text } from '@/ui'
import { ModalToolbar, NameForm, useIsFirst } from '@/screens/plan/parts'
import { BlockHead, Head, Line, RowGroup, TargetText } from '@/screens/plan/rows'
import { dayItems, deleteWorkout, lineOf, renameWorkout, setWorkoutDay } from '@/screens/plan/workouts'

export default function WorkoutScreen() {
  const { t } = useApp()
  // view (aus dem Start-Flow) bleibt nur aus Kompatibilität: bearbeitet wird immer erst nach „Bearbeiten“
  const { id } = useLocalSearchParams<{ id: string; view?: string }>()
  const first = useIsFirst()
  if (id === 'new') {
    return (
      <>
        <ModalToolbar close={first} />
        <SheetScreen title={tr('editor.newWorkout')} sub={tr('editor.newSub')}>
          <NameForm ok={tr('editor.create')} onSave={name => {
            const w = L.newWorkout(t.ix, name, [])
            t.editPlan(p => L.withWorkout(p, w))
            router.replace({ pathname: '/workouts/[id]', params: { id: w.id } })
          }} />
        </SheetScreen>
      </>
    )
  }
  const w = t.ix.workouts.get(id)
  if (!w || w.archived) return <><ModalToolbar close={first} /><SheetScreen title={tr('editor.myWorkouts')} /></>
  return <Editor w={w} first={first} />
}

/** Ansicht und Bearbeitung eines Workouts */
function Editor({ w, first }: { w: Workout; first: boolean }) {
  const { t, startWorkout } = useApp()
  const [editing, setEditing] = useState(false)
  // heute schon erledigt (und nicht mehr laufend): Zusammenfassung statt erneut starten
  const todayId = L.latestSessionId(t.sessions, t.today, w.id).id
  const todayS = L.live(t.sessions.find(s => s.id === todayId))
  const doneToday = !!todayS && L.isTrained(todayS) && t.active?.workout !== w.id
    && !L.upNext(L.workoutSlots(t.ix, w.id, t.state, todayS, t.sessions, t.today), undefined)
    && L.circuitsOf(w).every(c => L.circuitResultOf(todayS, c.id))
  // ganz schließen (auch die Liste darunter, z. B. aus „Doch trainieren“), dann weiter
  const summary = () => { router.dismissTo('/'); router.push({ pathname: '/summary/[id]', params: { id: todayId } }) }
  // Training direkt aus der Übersicht starten: Modal schließen, dann starten (läuft schon eins: Hinweis)
  const busy = !!t.active && t.active.workout !== w.id
  const start = (again = false) => {
    if (busy) { toast(tr('home.workoutBusy')); return }
    router.dismissTo('/')
    startWorkout(w.id, again)
  }
  const skills = catalogData(t.ix.catalog).skills
  const goals = L.profileOf(t.ix, t.state).goals
  const blocks = L.workoutBlocks(t.ix, t.state, w, skills, goals)
  const count = blocks.reduce((n, b) => n + b.slots.length, 0)
  const sets = blocks.reduce((n, b) => n + b.sets, 0)
  const minutes = L.estimateMinutes(t.sessions, w.id)
  const days = L.plannedDays(t.ix, w.id)
  const isToday = !t.restDay && t.workout === w.id
  const eyebrow = isToday ? tr('editor.today') : days.map(d => L.WEEKDAY_LONG[d]).join(' · ')
  const circuits = L.circuitsOf(w)
  const size = [count || !circuits.length ? `${tn('home.meta.exercises', count)} · ${tn('home.meta.sets', sets)}` : null, ...circuits.map(L.fmtCircuitRule)].filter(Boolean).join(' · ')
  const openSlot = (pid: string) => (editing
    ? router.push({ pathname: '/workouts/slot', params: { id: w.id, pid } })
    : router.push({ pathname: '/progression/[pid]', params: { pid } }))

  return (
    <>
      <ModalToolbar close={first} menuLabel={tr('editor.more')} menu={[
        { title: tr('editor.rename'), icon: 'edit', onPress: () => renameWorkout(w) },
        // erst zurück, dann löschen – sonst zeigt die Seite kurz ein leeres Workout
        { title: tr('editor.delete'), icon: 'trash', destructive: true, onPress: () => void deleteWorkout(t, w, () => router.back()) },
      ]} />
      <SheetScreen
        footer={doneToday
          ? <View style={{ gap: 10 }}>
            <Button variant="primary" icon="play" disabled={busy} title={tr('home.ctaAgain')} onPress={() => start(true)} />
            <Button variant="secondary" icon="trophy" title={tr('editor.doneToday')} onPress={summary} />
          </View>
          : count > 0 || circuits.length > 0 ? <Button variant="primary" icon="play" disabled={busy}
            title={t.active?.workout === w.id ? tr('home.ctaActive') : tr('editor.startNow')} onPress={() => start()} /> : undefined}>
        {/* Kopf: wann, was, wie lange (Dauer am hellsten) */}
        <View style={{ gap: 4, marginBottom: 8 }}>
          {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
          <Text variant="display" accessibilityRole="header" style={{ fontSize: 34, lineHeight: 36 }}>{w.name}</Text>
          <Text variant="muted">{lineOf(t, w)}</Text>
          <Text variant="muted">
            {size}
            {minutes ? <Text variant="muted" style={{ fontFamily: font.bodyBold, color: color.text }}>{` · ${tr('editor.span', { span: L.fmtSpan(minutes * 60) })}`}</Text> : null}
          </Text>
        </View>

        <Head first title={tr('editor.exercisesTitle')}
          right={count > 0 || circuits.length > 0 ? <Button size="sm" variant={editing ? 'outline' : 'secondary'} title={editing ? tr('editor.editDone') : tr('editor.edit')} onPress={() => setEditing(e => !e)} /> : undefined} />
        {editing && <Text variant="small">{tr('editor.exercisesHint')}</Text>}
        {!count && !circuits.length && <EmptyLine text={tr('editor.empty')} />}
        {blocks.map(b => (
          <View key={b.id} style={{ gap: 8 }}>
            <BlockHead title={b.label} right={tn('editor.setsN', b.sets)} />
            <RowGroup inset={16}>
              {b.slots.map(({ slot, step, sets: n, n: no }) => {
                const st = L.stageStatus(t.sessions, step)
                const target = L.targetParts(step.target, step.exercise, n)
                return (
                  <Line key={slot.progression} title={step.exercise.name} onPress={() => openSlot(slot.progression)} minHeight={76}
                    label={[tr('editor.number', { n: no }), step.exercise.name, `${target.main} ${target.unit}`, target.perSide ? tr('plan.perSide') : null,
                      step.fixed ? tr('editor.fixed') : step.total > 1 ? st.label : null, st.accent ? st.detail : null].filter(Boolean).join(', ')}
                    leading={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text style={{ width: 20, textAlign: 'center', fontFamily: font.display, fontSize: 17, color: color.muted, fontVariant: ['tabular-nums'] }}>{no}</Text>
                      <ExerciseStill exercise={step.exercise} size={22} style={{ width: 52, height: 52, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: color.card2 }} />
                    </View>}
                    below={step.fixed ? <Text variant="small">{tr('editor.fixed')}</Text>
                      : step.total > 1 ? <View style={{ gap: 2, marginTop: 4 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Segments total={step.total} done={step.index} height={4} gap={3} style={{ width: Math.min(64, step.total * 13) }} />
                          <Text variant="small">{st.label}</Text>
                        </View>
                        {st.accent && st.detail ? <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.accent }}>{st.detail}</Text> : null}
                      </View> : undefined}
                    right={<TargetText {...target} />} />
                )
              })}
            </RowGroup>
          </View>
        ))}

        {/* Runden-Blöcke (z. B. Cindy) erst, wenn es einen gibt */}
        {circuits.length > 0 && (
          <View style={{ gap: 8 }}>
            <BlockHead title={tr('editor.circuits')} />
            <RowGroup>
              {circuits.map(c => (
                <Line key={c.id} icon="sync" title={L.fmtCircuitRule(c)} subtitle={L.fmtCircuitItems(t.ix, c)}
                  accessory={editing ? 'right' : null}
                  onPress={editing ? () => router.push({ pathname: '/workouts/circuit', params: { id: w.id, cid: c.id } }) : undefined} />
              ))}
            </RowGroup>
          </View>
        )}
        <Button variant="secondary" icon="plus" title={tr('editor.add')} style={{ marginTop: 4 }}
          onPress={() => router.push({ pathname: '/workouts/add-kind', params: { id: w.id } })} />

        {/* Tage-Wähler: fremde Tage zeigen ihr Workout, Ersetzen nur nach Rückfrage */}
        <Head title={tr('editor.inPlanOn')} />
        <DayPicker items={dayItems(t, w)} onToggle={(d, on) => void setWorkoutDay(t, w, d as Weekday, on)} />
      </SheetScreen>
    </>
  )
}
