/* Übungsplan des Tages (Web: PlanSheet in WorkoutView): vor dem Start Vorschau mit Start-Button,
   im Training Liste zum Springen. Warm-up/Cool-down als Checklisten (Cardio-Punkt öffnet das
   Cardio-Sheet), Notiz zur Einheit, Tagesanpassung (weglassen/hinzufügen, nur heute) und
   „Als neues Workout speichern“. Hinzufügen und Speichern sind Unterseiten im selben Modal. */
import { useEffect, useRef, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import type { RoutineItem } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { CloseButton } from '@/navigation'
import { Button, color, ExerciseStill, font, Icon, radius, SectionTitle, SheetScreen, space, Text } from '@/ui'
import { ChecklistGroup, ExerciseRow, NoteInput, ProgressBar, TargetFigure } from './parts'
import { CircuitCard } from './focus'

type Mode = 'list' | 'edit' | 'add' | 'save'

export function PlanScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const inTraining = from === 'training'
  const { t, slots, focus, pick, openTraining, start } = useApp()
  const [mode, setMode] = useState<Mode>('list')
  const w = t.ix.workouts.get(t.workout)!
  const today = t.todaySession

  // aus dem Training: Fokus setzen und zurück; läuft ein Training (Home), dorthin; sonst nur ansehen –
  // ein Tipp auf eine Übung darf kein Training starten
  const openFocus = (pid: string) => {
    if (inTraining) { pick(pid); router.back() }
    else if (t.active) { router.back(); openTraining(pid) }
    else router.push({ pathname: '/exercise', params: { pid } })
  }
  const onStart = t.active ? undefined : () => {
    if (inTraining) { t.startSession(); router.back() } else { router.back(); start() }
  }
  const back = () => setMode(m => (m === 'add' || m === 'save' ? 'edit' : 'list'))

  const counted = slots.filter(s => s.state !== 'skipped' && s.state !== 'paused')
  const planned = counted.reduce((n, s) => n + s.planned, 0)
  const done = counted.reduce((n, s) => n + Math.min(s.sets.length, s.planned), 0)
  const skipped = slots.filter(s => s.state === 'skipped').length
  const paused = slots.filter(s => s.state === 'paused').length
  const minutes = L.estimateMinutes(t.sessions, t.workout)
  const circuitsOnly = !counted.length && L.circuitsOf(w).length > 0
  const exercises = tn('training.plan.exercises', counted.length), sets = tn('training.plan.sets', planned)
  const meta = [
    circuitsOnly ? L.circuitsOf(w).map(L.fmtCircuitRule).join(' · ')
      : t.active ? tr('training.list.runningNoTime', { done: counted.filter(s => s.state === 'done').length, total: counted.length })
      : minutes ? tr('training.list.meta', { exercises, sets, min: minutes }) : tr('training.list.metaNoTime', { exercises, sets }),
    skipped ? tr('training.plan.skippedN', { n: skipped }) : null,
    paused ? tr('training.plan.pausedN', { n: paused }) : null,
  ].filter(Boolean).join(' · ')
  // Hauptaktion unten: vor dem Start „Training starten“, im Training „Weiter: <nächste offene Übung>“
  const nextOpen = slots.find(s => s.pid === focus && s.state === 'open') ?? slots.find(s => s.state === 'open')

  const header = (
    <>
      <Stack.Screen options={{ headerShown: true, headerTransparent: true, title: '', headerTitle: '', headerShadowVisible: false }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button icon="chevron.left" hidden={mode === 'list'} onPress={back} accessibilityLabel={tr('common.back')} />
      </Stack.Toolbar>
      <CloseButton />
    </>
  )

  if (mode === 'add') return (
    <>{header}<AddExercise exclude={slots.map(s => s.pid)} onPick={pid => { t.updateToday(x => L.withAdded(x, pid)); setMode('edit') }} /></>
  )
  if (mode === 'save') return (
    <>{header}<SaveAs initial={tr('training.plan.adjustedName', { name: w.name })} onSave={name => {
      const nw = L.workoutFromDay(t.ix, t.workout, today, name)
      t.editPlan(p => L.withWorkout(p, nw))
      setMode('list')
      router.back()
      router.push({ pathname: '/workouts/[id]', params: { id: nw.id } })
    }} /></>
  )

  if (mode === 'edit') return (
    <>
      {header}
      <SheetScreen title={tr('training.plan.adjust')} sub={w.name}
        footer={<Button variant="primary" size="lg" icon="check" block title={tr('training.done')} onPress={() => setMode('list')} />}>
        <Adjust onAdd={() => setMode('add')} onSave={() => setMode('save')} />
      </SheetScreen>
    </>
  )

  return (
    <>
      {header}
      <SheetScreen
        footer={onStart ? <Button variant="primary" size="lg" icon="play" block title={tr('training.list.start')} onPress={onStart} />
          : nextOpen ? <Button variant="primary" size="lg" icon="play" block title={tr('training.list.continueWith', { name: nextOpen.step.exercise.name })} onPress={() => openFocus(nextOpen.pid)} />
          : undefined}>
        {/* Kopf: Workout, Schwerpunkt, Umfang; „Heute anpassen“ rechts (betrifft nur Leiter-Übungen) */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="display" accessibilityRole="header">{w.name}</Text>
            <Text variant="muted">{L.workoutFocus(t.ix, w)}</Text>
            <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.text }}>{meta}</Text>
          </View>
          {slots.length > 0 && <Button size="sm" icon="adjust" title={tr('training.plan.adjust')} onPress={() => setMode('edit')} />}
        </View>
        {done > 0 && <ProgressBar done={done} total={planned} label={tr('training.plan.progress')} />}
        <Overview focus={focus} onOpen={openFocus} />
      </SheetScreen>
    </>
  )
}

/** Übersicht: Notiz vom letzten Mal, Warm-up, Übungen in Blöcken (Skill zuerst), Runden, Cool-down, Notiz */
function Overview({ focus, onOpen }: { focus: string | undefined; onOpen: (pid: string) => void }) {
  const { t, slots } = useApp()
  const w = t.ix.workouts.get(t.workout)!
  const today = t.todaySession
  const adjusted = L.isAdjusted(today)
  const adjustNote = adjusted ? tr('training.plan.adjusted', { list: [today?.added?.length ? tr('training.plan.addedN', { n: today.added.length }) : '', today?.removed?.length ? tr('training.plan.removedN', { n: today.removed.length }) : ''].filter(Boolean).join(', ') }) : undefined
  const cool = w.cooldown.some(i => i.cardio) ? tr('training.plan.cardioCooldown') : tr('training.plan.cooldown')
  const lastNote = L.lastWorkoutNote(t.sessions, t.workout, t.today)
  const started = !!t.active || slots.some(s => s.sets.length > 0)
  const warmDone = (today?.routineDone ?? []).filter(id => w.warmup.some(i => i.id === id)).length
  const groups = L.slotGroups(t.ix, slots)
  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ gap: space.md }}>
      {lastNote && (
        <View style={{ flexDirection: 'row', gap: 10 }} accessible>
          <Icon name="note" size={15} color={color.muted} />
          <Text variant="small" style={{ flex: 1 }}>
            <Text variant="small" style={{ fontFamily: font.bodySemi, color: color.text }}>{tr('training.list.lastNote')} </Text>{lastNote.note}
          </Text>
        </View>
      )}
      {adjustNote && <Text variant="small">{adjustNote}</Text>}
      {w.warmup.length > 0 && <Routine title={tr('training.plan.warmup')} items={w.warmup} next={!started && warmDone < w.warmup.length} />}
      {groups.map(g => (
        <View key={g.id} style={{ gap: 8 }}>
          <SectionTitle title={g.label} />
          {g.items.map(({ slot, n }) => <PlanRow key={slot.pid} slot={slot} n={n} next={slot.pid === focus && slot.state === 'open' && started} onPress={() => onOpen(slot.pid)} />)}
        </View>
      ))}
      {L.circuitsOf(w).length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle title={tr('circuit.section')} />
          {L.circuitsOf(w).map(c => <CircuitCard key={c.id} id={c.id} />)}
        </View>
      )}
      {w.cooldown.length > 0 && <Routine title={cool} items={w.cooldown} />}
      {/* Notiz zur Einheit erst, wenn es eine Einheit gibt (im Training) */}
      {today && <SessionNote key={`${t.today}-${t.workout}`} />}
    </Animated.View>
  )
}

/** Zeile im Übungsplan: Nummer, Standbild, Name, Stufe („Noch 1× bis Stufe 3“ in Volt), letztes Mal;
    rechts groß das Ziel („3 × 4–6 Wdh.“), erledigt mit den Werten von heute als Zeile */
function PlanRow({ slot: s, n, next, onPress }: { slot: L.SlotView; n: number; next: boolean; onPress: () => void }) {
  const { t } = useApp()
  const ex = s.step.exercise
  const status = L.stageStatus(t.sessions, s.step)
  const dim = s.state === 'skipped' || s.state === 'paused'
  const mark = s.state === 'done' ? 'check' : s.state === 'skipped' ? 'minus' : s.state === 'paused' ? 'pause' : null
  const stageLine = s.ready ? { text: tr('training.plan.ready'), accent: true }
    : status.oneMore && status.detail ? { text: status.detail, accent: true }
    : s.step.total > 1 ? { text: status.label, accent: false } : null
  const lines = [
    ...(s.substituteFor ? [{ text: tr('training.plan.substitute', { name: s.substituteFor }), accent: false }] : []),
    ...(s.added ? [{ text: tr('training.plan.onlyTodayLabel'), accent: false }] : []),
    ...(stageLine && !dim ? [stageLine] : []),
    ...(s.state === 'skipped' ? [{ text: tr('training.plan.skipped'), accent: false }]
      : s.state === 'paused' ? [{ text: s.blockedBy ?? tr('training.plan.paused'), accent: false }]
      : s.state === 'done' ? [{ text: L.fmtSetValues(s.sets, ex), accent: false }]
      : s.sets.length ? [{ text: `${s.sets.length}/${s.planned} · ${L.fmtSetValues(s.sets, ex)}`, accent: false }]
      : s.last ? [{ text: tr('training.plan.last', { sets: L.fmtSetValues(s.last.sets, ex) }), accent: false }] : []),
  ]
  const parts = L.targetParts(s.step.target, ex, s.planned)
  return (
    <Pressable onPress={() => { platform().signals.haptic('tap'); onPress() }} accessibilityRole="button"
      accessibilityLabel={[next ? tr('training.plan.next') : null, `${n}. ${ex.name}`, ...lines.map(l => l.text), s.state === 'done' ? tr('training.plan.stateDone') : parts.full].filter(Boolean).join(', ')}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingVertical: 10, paddingLeft: 8, paddingRight: 12,
        borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1,
        borderColor: next ? color.accentLine : 'transparent',
        backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : next ? color.accentDim : color.card,
      })}>
      <Text style={{ width: 18, textAlign: 'center', fontFamily: font.display, fontSize: 15, color: color.muted }}>{n}</Text>
      <View style={{ width: 56, height: 56 }}>
        <ExerciseStill exercise={ex} style={{ width: 56, height: 56, borderRadius: 12, opacity: dim ? 0.4 : 1 }} />
        {mark && (
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: s.state === 'done' ? color.done : color.card2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color.bg }}>
            <Icon name={mark} size={10} color={s.state === 'done' ? color.onDone : color.muted} weight="bold" />
          </View>
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        {next ? <Text variant="eyebrow" style={{ fontSize: 11, lineHeight: 14, color: color.text }}>{tr('training.plan.next')}</Text> : null}
        <Text variant="label" numberOfLines={2} style={{ color: dim ? color.muted : color.text }}>{ex.name}</Text>
        {lines.map(l => <Text key={l.text} variant="small" numberOfLines={1} style={l.accent ? { color: color.accent, fontFamily: font.bodySemi } : undefined}>{l.text}</Text>)}
      </View>
      {!dim && s.state !== 'done' ? <TargetFigure parts={parts} /> : null}
      <Icon name="right" size={12} color={color.muted} />
    </Pressable>
  )
}

/** Warm-up/Cool-down: Haken in der Einheit; der Cardio-Punkt öffnet das Cardio-Sheet und gilt als
    erledigt, sobald heute Cardio eingetragen ist. Vor dem Start ist das Warm-up „Als Nächstes“. */
function Routine({ title, items, next }: { title: string; items: RoutineItem[]; next?: boolean }) {
  const { t } = useApp()
  const doneIds = t.todaySession?.routineDone ?? []
  const todays = L.cardioOnly(t.activities).filter(a => a.date === t.today)
  const isDone = (it: RoutineItem) => (it.cardio ? todays.length > 0 : doneIds.includes(it.id))
  return (
    <ChecklistGroup title={title} sub={tn('training.plan.exercises', items.length)} showCount={!!t.active} next={next}
      items={items.map(it => ({
        id: it.id, title: it.name, on: isDone(it),
        sub: it.cardio && todays.length ? todays.map(a => [L.activityTitle(a), L.fmtActivity(a)].filter(Boolean).join(' · ')).join(', ') : it.detail,
      }))}
      onToggle={(id, on) => {
        const it = items.find(x => x.id === id)
        if (it?.cardio) router.push({ pathname: '/activity', params: { date: t.today } })
        else t.updateToday(s => L.withRoutine(s, id, on))
      }} />
  )
}

/** Notiz zur Einheit – speichert 1,5 s nach der letzten Eingabe, beim Verlassen des Feldes und
    beim Schließen (jede Speicherung ist eine Sync-Änderung) */
function SessionNote() {
  const { t } = useApp()
  const saved = t.todaySession?.note ?? ''
  const [text, setText] = useState(saved)
  const [open, setOpen] = useState(!!saved)
  const commit = useRef(() => {})
  useEffect(() => {
    commit.current = () => { if ((L.cleanNote(text) ?? '') !== saved) t.updateToday(s => L.withNote(s, text)) }
  })
  useEffect(() => {
    if ((L.cleanNote(text) ?? '') === saved) return
    const id = setTimeout(() => commit.current(), 1500)
    return () => clearTimeout(id)
  }, [text, saved])
  useEffect(() => () => commit.current(), [])
  if (!open) return <Button variant="ghost" icon="note" block title={tr('training.noteSession')} onPress={() => setOpen(true)} />
  return (
    <NoteInput label={tr('training.noteSession')} value={text} onChangeText={setText} autoFocus={!saved}
      onBlur={() => commit.current()} placeholder={tr('training.plan.notePlaceholder')} />
  )
}

/** Tagesanpassung: Übungen nur für heute weglassen/hinzufügen; trainierte bleiben drin */
function Adjust({ onAdd, onSave }: { onAdd: () => void; onSave: () => void }) {
  const { t } = useApp()
  const w = t.ix.workouts.get(t.workout)!
  const today = t.todaySession
  const list = [
    ...w.slots.filter(sl => t.ix.progressions.has(sl.progression)).map(sl => ({ pid: sl.progression, added: false, on: !today?.removed?.includes(sl.progression) })),
    ...(today?.added ?? []).filter(pid => t.ix.progressions.has(pid) && !w.slots.some(sl => sl.progression === pid)).map(pid => ({ pid, added: true, on: true })),
  ].map(x => {
    const step = L.currentStep(t.ix, t.state, x.pid)
    return { ...x, step, trained: L.setsOf(today, step.exercise.id).length > 0 }
  })
  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ gap: space.md }}>
      <Text variant="muted">{tr('training.plan.adjustHint')}</Text>
      <View style={{ backgroundColor: color.card, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, paddingHorizontal: 16, paddingVertical: 4 }}>
        {list.map(x => (
          <AdjustRow key={x.pid} title={x.step.exercise.name} on={x.on} disabled={x.trained}
            sub={[x.added ? tr('training.plan.onlyToday') : null, x.trained ? tr('training.plan.trained') : x.step.target.label].filter(Boolean).join(' · ')}
            onToggle={() => t.updateToday(s => L.withRemoved(s, x.pid, x.on))} />
        ))}
      </View>
      <Button icon="plus" block title={tr('training.plan.addExercise')} onPress={onAdd} />
      {L.isAdjusted(today) && <Button variant="outline" icon="import" block title={tr('training.plan.saveAs')} onPress={onSave} />}
    </Animated.View>
  )
}

function AdjustRow({ title, sub, on, disabled, onToggle }: { title: string; sub: string; on: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <Pressable disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={`${title}, ${sub}`}
      onPress={() => { platform().signals.haptic('tap'); onToggle() }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingVertical: 8, opacity: disabled ? 0.55 : pressed ? 0.7 : 1 })}>
      <View style={{
        width: 24, height: 24, borderRadius: 7, borderCurve: 'continuous', borderWidth: on ? 0 : 1.5, borderColor: color.muted,
        backgroundColor: on ? color.accent : 'transparent', alignItems: 'center', justifyContent: 'center',
      }}>
        {on && <Icon name="check" size={14} color={color.onAccent} weight="bold" />}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label" style={{ color: on ? color.text : color.muted }}>{title}</Text>
        <Text variant="small">{sub}</Text>
      </View>
    </Pressable>
  )
}

/** Unterseite: Übung hinzufügen (nur heute) – Leitern nach Körperregion, mit aktueller Stufe */
function AddExercise({ exclude, onPick }: { exclude: string[]; onPick: (pid: string) => void }) {
  const { t } = useApp()
  const groups = L.ladderChoices(t.ix, t.state, exclude)
  return (
    <SheetScreen title={tr('editor.addExercise')} sub={tr('training.plan.addHint')}>
      <Animated.View entering={FadeIn.duration(160)}>
        {groups.map(g => (
          <View key={g.id}>
            <SectionTitle title={g.label} />
            <View style={{ gap: 8 }}>
              {g.items.map(x => (
                <ExerciseRow key={x.pid} exercise={x.exercise} title={x.name} lines={[{ text: x.sub }]} mark="add" onPress={() => onPick(x.pid)} />
              ))}
            </View>
          </View>
        ))}
      </Animated.View>
    </SheetScreen>
  )
}

/** Unterseite: Name für das neue Workout */
function SaveAs({ initial, onSave }: { initial: string; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial)
  const clean = name.replace(/\s+/g, ' ').trim()
  const save = () => { if (clean) onSave(clean.slice(0, 80)) }
  return (
    <SheetScreen title={tr('training.plan.saveAs')} sub={tr('training.plan.saveAsSub')}
      footer={<Button variant="primary" size="lg" icon="check" block disabled={!clean} title={tr('training.plan.save')} onPress={save} />}>
      <View style={{ gap: 6 }}>
        <Text variant="small" style={{ fontFamily: font.bodySemi }}>{tr('editor.name')}</Text>
        <TextInput value={name} onChangeText={setName} autoFocus maxLength={80} returnKeyType="done" onSubmitEditing={save}
          placeholder={tr('editor.namePlaceholder')} placeholderTextColor={color.muted} keyboardAppearance="dark" selectionColor={color.accent}
          accessibilityLabel={tr('editor.name')} clearButtonMode="while-editing"
          style={{ height: 52, paddingHorizontal: 16, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: color.card2, borderWidth: 1, borderColor: color.line, color: color.text, fontFamily: font.bodySemi, fontSize: 17 }} />
      </View>
    </SheetScreen>
  )
}
