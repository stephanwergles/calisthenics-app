/* Training im Fokus (Web: FocusView): eine Übung füllt den Screen – Figur frei oben, darunter Stufe
   und Muskeln als graue Zeile mit „Technik“ und ⋯, der Name und als größte Zeile, was jetzt zu tun
   ist („Satz 1 von 3 · 4–6 Wdh.“) mit „Letztes Mal“; dann die Kernpunkte. Darunter liegt das native
   Erfassungs-Sheet. Oben: minimieren (auch per Wischen nach unten), Dauer leise mit Uhr, Übungsliste,
   Fortschritt je Übung als eine 44-pt-Zeile. Wischen nach links/rechts wechselt die Übung. */
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { router, Stack } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { useNow } from '@lever/core/useNow.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, ButtonRow, color, ExerciseMedia, ExerciseStill, font, GUTTER, Icon, radius, sf, space, Text } from '@/ui'
import { setSheet, useSetSheet } from '@/state/set-sheet'
import { showMenu } from './parts'

const haptic = (k: 'tap' | 'success' = 'tap') => platform().signals.haptic(k)
/** Höhe der nativen Navigationsleiste unter der Statusleiste (Inhalt beginnt darunter) */
const NAV_BAR = 50

// mit offenem Erfassungs-Sheet beides schließen (Sheet und Training)
export const minimize = () => { if (setSheet.get().open) router.dismiss(2); else if (router.canGoBack()) router.back(); else router.replace('/') }
export const openList = () => router.push({ pathname: '/exercises', params: { from: 'training' } })

/** Kopf: Minimieren, Dauer (leise, mit Uhr) bzw. laufende Pause, Übungsliste, Fortschritt je Übung */
export function FocusTop({ restShown }: { restShown: boolean }) {
  const { t, rest, slots, focusSlot, pick, setRestView, askEnd } = useApp()
  const now = useNow(!!t.active)
  const insets = useSafeAreaInsets()
  const resting = rest.running || rest.ringing
  const index = focusSlot ? slots.findIndex(s => s.pid === focusSlot.pid) : -1
  const go = (by: 1 | -1) => { const n = slots[index + by]; if (n) { haptic(); pick(n.pid) } }
  // nach unten wischen = minimieren (Session läuft im Mini-Player weiter)
  const pan = usePanGesture({
    activeOffsetY: 24, failOffsetX: [-24, 24], runOnJS: true,
    onDeactivate: e => { if (e.translationY > 70 || e.velocityY > 700) minimize() },
  })
  const duration = t.active ? L.fmtDuration(Math.max(0, now - t.active.start) / 1000) : ''
  // laufende Pause als eigener nativer Toolbar-Knopf (Glas): antippbar – die Toolbar liegt über
  // dem Inhalt und nimmt sonst jeden Tipp in ihrer Zeile ab
  const restLabel = rest.ringing ? '0:00' : L.fmtClock(rest.remaining)

  return (
    <GestureDetector gesture={pan}>
      {/* Kopf als native iOS-Toolbar (Glas): links minimieren, rechts Übungen | Stopp als Kapsel */}
      <View style={{ paddingTop: insets.top + NAV_BAR, paddingHorizontal: GUTTER }}>
        {/* Pausen-Screen offen: native Toolbar ausblenden, sonst liegt sie darüber */}
        <Stack.Screen options={{ headerShown: !restShown }} />
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon={sf('down') as never} onPress={minimize} accessibilityLabel={tr('training.focus.minimize')} />
        </Stack.Toolbar>
        <Stack.Toolbar placement="right">
          {resting && !restShown ? (
            // nur Text: mit Symbol zeigt iOS den Titel nicht an
            <Stack.Toolbar.Button onPress={() => { haptic(); setRestView('') }} separateBackground
              tintColor={color.accent} accessibilityLabel={tr('training.focus.openRest')} style={{ fontFamily: font.display, fontSize: 18 }}>
              {restLabel}
            </Stack.Toolbar.Button>
          ) : null}
          <Stack.Toolbar.Button icon={sf('list') as never} onPress={openList} accessibilityLabel={tr('training.focus.allExercises')} />
          {t.active ? <Stack.Toolbar.Button icon={sf('stop') as never} onPress={() => void askEnd()} accessibilityLabel={tr('training.bar.stop')} /> : null}
        </Stack.Toolbar>
        {/* Trainingsdauer leise in der Zeile der Toolbar-Knöpfe (grau, mit Uhr) – große helle Zeiten
            bleiben Pause und Haltezeit; während der Pause links neben Minimieren, rechts steht die Pause */}
        {duration ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top, left: resting ? 76 : 0, right: resting ? undefined : 0, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: resting ? 'flex-start' : 'center', gap: 5, zIndex: 10 }}
            accessible accessibilityLabel={tr('training.focus.duration', { time: duration })}>
            <Icon name="clock" size={14} color={color.muted} />
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.muted, fontVariant: ['tabular-nums'] }}>{duration}</Text>
          </View>
        ) : null}
        {/* Fortschritt je Übung: eine 44-pt-Zeile, die die Übungsliste öffnet; die Balken sind nur Anzeige.
            VoiceOver: wischen hoch/runter wechselt die Übung */}
        <Pressable onPress={() => { haptic(); openList() }} accessibilityRole="adjustable"
          accessibilityLabel={tr('training.run.openList')}
          accessibilityValue={{ text: focusSlot ? tr('training.focus.position', { i: index + 1, n: slots.length, name: focusSlot.step.exercise.name }) : tr('training.strong') }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
          onAccessibilityAction={e => { const a = e.nativeEvent.actionName; if (a === 'activate') openList(); else go(a === 'increment' ? 1 : -1) }}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', gap: 8, opacity: pressed ? 0.7 : 1 })}>
          {index >= 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontFamily: font.bodySemi, fontSize: 14, lineHeight: 18, color: color.text }}>{tr('training.run.exerciseOf', { i: index + 1, n: slots.length })}</Text>
              <Icon name="right" size={11} color={color.muted} />
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {slots.map(s => {
              const cur = s.pid === focusSlot?.pid
              return (
                <View key={s.pid} style={{
                  flex: 1, height: 4, borderRadius: 2,
                  backgroundColor: cur ? color.accent : s.state === 'done' ? color.done : s.state === 'open' ? color.track : 'rgba(255,255,255,0.07)',
                }} />
              )
            })}
          </View>
        </Pressable>
      </View>
    </GestureDetector>
  )
}

/** Alles erledigt: Training beenden (oder verwerfen) oder zurück zur Übersicht */
export function AllDone() {
  const { t, finish, askDiscard } = useApp()
  const insets = useSafeAreaInsets()
  // Runden-Blöcke kommen nach den Leiter-Übungen: offene zuerst anbieten
  const circuits = L.circuitsOf(t.ix.workouts.get(t.workout))
  const open = circuits.filter(c => !L.circuitResultOf(t.todaySession, c.id))
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: GUTTER, paddingBottom: insets.bottom + 16, gap: space.lg }}>
      <Text variant="hero" style={{ fontSize: 72, lineHeight: 68 }} accessibilityRole="header">
        {open.length ? t.ix.workouts.get(t.workout)?.name ?? tr('circuit.section') : tr('training.strong')}<Text variant="hero" style={{ fontSize: 72, lineHeight: 68, color: color.accent }}>.</Text>
      </Text>
      {open.length
        ? open.map(c => <CircuitCard key={c.id} id={c.id} />)
        : <Text variant="muted" style={{ fontSize: 17, lineHeight: 24 }}>{tr('training.focus.allDone')}</Text>}
      {/* alles erledigt: Beenden ist die Hauptaktion, darunter Übungen | Verwerfen nebeneinander.
          Offene Runden: die Runden-Karte ist die Hauptaktion, Beenden | Verwerfen als Nebenaktionen */}
      <View style={{ gap: 10, marginTop: space.md }}>
        {t.active && !open.length && <Button variant="primary" size="lg" icon="check" title={tr('training.focus.finish')} onPress={finish} />}
        {!t.active && !open.length && <Button variant="primary" size="lg" icon="list" title={tr('training.focus.allExercises')} onPress={openList} />}
        {t.active && (
          <ButtonRow>
            {open.length
              ? <Button variant="secondary" icon="check" title={tr('training.bar.stopOk')} onPress={finish} style={{ flex: 1 }} />
              : <Button variant="secondary" icon="list" title={tr('home.exercises')} onPress={openList} style={{ flex: 1 }} />}
            <Button variant="danger" icon="trash" title={tr('training.bar.stopDiscard')} onPress={() => void askDiscard()} style={{ flex: 1 }} />
          </ButtonRow>
        )}
      </View>
    </Animated.View>
  )
}

/** Übung im Fokus: Inhalt (scrollend, seitlich wischbar); das Erfassungs-Sheet liegt darunter */
export function FocusExercise({ slot, index }: { slot: L.SlotView; index: number; total: number }) {
  const { t, coach, slots, pick } = useApp()
  // Platz für das native Erfassungs-Sheet (app/log-set.tsx) unter dem Inhalt
  const sheetHeight = useSetSheet().height
  const { step } = slot, ex = step.exercise
  const muscles = ex.muscles ?? []
  const notes = L.pastNotes(t.sessions, ex.id, t.today)
  const go = (by: 1 | -1) => { const n = slots[index + by]; if (n) { haptic(); pick(n.pid) } }
  const swipe = usePanGesture({
    activeOffsetX: [-24, 24], failOffsetY: [-14, 14], runOnJS: true,
    onDeactivate: e => {
      if (e.translationX < -60 || e.velocityX < -600) go(1)
      else if (e.translationX > 60 || e.velocityX > 600) go(-1)
    },
  })
  const parts = L.targetParts(step.target, ex, slot.planned)
  const setNo = slot.state === 'open' ? L.nextSetNo(slot) : null
  const now = setNo !== null
    ? tr('training.run.setOf', { set: setNo, planned: slot.planned, target: parts.perSet })
    : tn('training.run.allSets', slot.planned, { target: parts.perSet })
  const last = slot.last?.sets.length ? L.fmtSetValues(slot.last.sets, ex) : null

  // ⋯: Später machen (nächste offene Übung vorziehen), Heute überspringen, Stufe wechseln
  const later = slots.slice(index + 1).concat(slots.slice(0, index)).find(s => s.state === 'open' && s.pid !== slot.pid)
  const more = () => showMenu(ex.name, [
    ...(later && slot.state === 'open' ? [{ title: tr('training.run.later'), onPress: () => pick(later.pid) }] : []),
    slot.state === 'skipped'
      ? { title: tr('training.run.undoSkip'), onPress: () => t.updateToday(x => L.withSkip(x, ex.id, false)) }
      : { title: tr('training.run.skip'), onPress: () => t.updateToday(x => L.withSkip(x, ex.id, true)) },
    ...(step.total > 1 ? [{ title: tr('training.run.changeStage'), onPress: () => router.push({ pathname: '/progression/[pid]', params: { pid: slot.pid, step: ex.id } }) }] : []),
  ])

  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <GestureDetector gesture={swipe}>
        <View style={{ flex: 1 }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: space.sm, paddingBottom: sheetHeight + space.xl, gap: space.lg }}>
            <Animated.View entering={FadeIn.duration(180)} style={{ gap: space.lg }}>
              {/* Figur frei, nichts darüber – Titel und Ziel stehen darunter */}
              <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: color.card }}>
                <ExerciseMedia exercise={ex} interactive={false} label={tr('training.focus.movement', { name: ex.name })} style={{ width: '100%', height: '100%', borderRadius: 0 }} />
              </View>

              {/* Stufe und Muskeln als graue Zeilen (nicht anfassbar), rechts Technik und ⋯ */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -4 }}>
                <View style={{ flex: 1, gap: 1 }}>
                  {step.total > 1 ? <Text variant="small" style={{ fontFamily: font.bodySemi }}>{tr('logic.stage', { i: step.index + 1, n: step.total })}</Text> : null}
                  {muscles.length > 0 && (
                    <Text variant="small" numberOfLines={1} accessibilityLabel={`${tr('training.focus.muscles')}: ${muscles.join(', ')}`}>{muscles.join(' · ')}</Text>
                  )}
                </View>
                <Button icon="info" title={tr('training.focus.technique')} onPress={() => router.push({ pathname: '/exercise', params: { pid: slot.pid } })} />
                <Button icon="more" label={tr('training.run.more')} onPress={more} />
              </View>

              {/* Name, darunter groß, was jetzt dran ist, und das letzte Mal */}
              <View style={{ gap: 4, marginTop: -4 }}>
                <Text variant="display" style={{ fontSize: 24, lineHeight: 25 }} accessibilityRole="header">{ex.name}</Text>
                <Text style={{ fontFamily: font.display, fontSize: 32, lineHeight: 36, color: color.text }}>
                  {now}{parts.perSide ? <Text style={{ fontFamily: font.displaySemi, fontSize: 18, color: color.text }}> {tr('training.perSide')}</Text> : null}
                </Text>
                {last ? <Text variant="muted">{tr('training.focus.lastTime', { sets: last })}</Text> : null}
              </View>

              {/* zuerst, was du dir gemerkt hast (Band, Griff, Schulter) – das ändert, wie du den Satz angehst */}
              {notes.length > 0 && (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="note" size={15} color={color.muted} />
                    <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('coach.notesTitle')}</Text>
                  </View>
                  {notes.map(n => (
                    <View key={`${n.date}-${n.set ?? 's'}`} style={{ gap: 1 }} accessible>
                      <Text variant="body" selectable>{n.note}</Text>
                      <Text variant="small">{n.set ? tr('coach.noteMeta', { date: L.fmtShortDate(n.date), set: n.set }) : tr('coach.noteMetaSession', { date: L.fmtShortDate(n.date) })}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Coach: Vorgabe und Begründung für heute */}
              {(slot.goal || (slot.reason && coach.leads)) && (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Icon name="target" size={17} color={color.muted} />
                  <View style={{ flex: 1, gap: 2 }}>
                    {slot.goal && <Text variant="label">{tr('coach.goal', { value: L.fmtSet({ exercise: ex.id, progression: slot.pid, set: 1, value: slot.goal.value, ...(slot.goal.weightKg ? { weightKg: slot.goal.weightKg } : {}) }, ex) })}</Text>}
                    {slot.reason ? <Text variant="muted">{slot.reason}</Text> : null}
                  </View>
                </View>
              )}

              {/* Kernpunkte: Ziffern grau ohne Kreis, je eine Zeile */}
              {ex.cues?.length ? (
                <View style={{ gap: 10 }} accessibilityLabel={tr('training.focus.cues')}>
                  {ex.cues.map((c, i) => (
                    <View key={i} style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
                      <Text style={{ width: 12, fontFamily: font.display, fontSize: 16, lineHeight: 22, color: color.muted }}>{i + 1}</Text>
                      <Text variant="body" style={{ flex: 1 }}>{c}</Text>
                    </View>
                  ))}
                </View>
              ) : <Text variant="body">{ex.technique.execution}</Text>}

              {slot.ready && step.next && (
                <Button variant="outline" icon="up" block title={tr('training.focus.readyFor', { name: step.next.name })}
                  onPress={() => t.setState(st => ({ ...st, current: { ...st.current, [slot.pid]: step.next!.id } }))} />
              )}
            </Animated.View>
          </ScrollView>
        </View>
      </GestureDetector>
    </KeyboardAvoidingView>
  )
}

/** Runden-Block im Training: Regel, Übungen, letztes Ergebnis; „Starten“ öffnet den Runden-Timer
    (startet die Einheit mit, falls sie noch nicht läuft) */
export function CircuitCard({ id }: { id: string }) {
  const { t } = useApp()
  const c = L.circuitsOf(t.ix.workouts.get(t.workout)).find(x => x.id === id)
  if (!c) return null
  const done = L.circuitResultOf(t.todaySession, c.id)
  const last = L.lastCircuitResult(t.sessions, c.id, t.today)
  const go = () => { if (!t.active) t.startSession(t.workout); router.push({ pathname: '/circuit-run', params: { cid: c.id } }) }
  return (
    <View style={{ backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, padding: 16, gap: 10 }}>
      <View style={{ gap: 3 }}>
        <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('circuit.section')}</Text>
        <Text variant="title" style={{ fontSize: 22 }}>{L.fmtCircuitRule(c)}</Text>
        {done ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="checkCircle" size={15} color={color.done} />
            <Text variant="label">{L.fmtCircuitResult(c, done)}</Text>
          </View>
        ) : last ? <Text variant="small">{tr('circuit.last', { value: L.fmtCircuitResult(c, last.r) })}</Text> : null}
      </View>
      {/* die Runde: jede Übung mit Bild und Zahl */}
      <View style={{ gap: 8 }} accessibilityLabel={`${tr('circuit.perRound')}: ${L.fmtCircuitItems(t.ix, c)}`}>
        {c.items.map((x, i) => {
          const e = t.ix.exercises.get(x.exercise)
          return (
            <View key={`${x.exercise}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {e ? <ExerciseStill exercise={e} size={18} style={{ width: 48, height: 48, borderRadius: radius.lg, borderCurve: 'continuous' }} /> : null}
              <Text variant="num" style={{ fontSize: 24, minWidth: 44 }}>{e?.unit === 'seconds' ? `${x.reps}s` : x.reps}</Text>
              <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>{e?.name ?? x.exercise}</Text>
            </View>
          )
        })}
      </View>
      {!done && <Button variant="primary" icon="play" title={tr('circuit.start')} onPress={go} />}
    </View>
  )
}
