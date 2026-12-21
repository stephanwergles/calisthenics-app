/* Tag im Verlauf (Route day/[id], Param-Format in ./params): eine Einheit – Datum als Eyebrow,
   Workout als Titel, Kennzahlen ohne Kacheln, Bestwerte als „7 → 8 Wdh.“, Übungen nach Block mit
   Sätzen, Vergleich zum letzten Mal und Stand der Stufe, Vor- und Nachbereitung – oder ein
   Cardio-Eintrag – oder ein leerer Tag mit „Cardio eintragen“. Löschen steht im ⋯-Menü (mit
   Rückfrage; Einheiten nur als Lösch-Markierung). (Web: DaySheet in HistoryView) */
import { Fragment, useMemo } from 'react'
import { View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { getLocale, t as tr, tn } from '@lever/core/i18n/index.ts'
import type { Activity, RoutineItem, Session, SetLog } from '@lever/domain/model.ts'
import type { Training } from '@lever/core/useTraining.ts'
import { useApp } from '@/state/app'
import { CloseButton, stackScreenOptions } from '@/navigation'
import { activityIcon, Button, color, font, Icon, ListGroup, SectionTitle, SheetScreen, Text, type ListRowProps } from '@/ui'
import { MoreMenu } from '@/screens/skills/shared'
import { parseDayParam } from './params'
import { NoteLine } from './parts'
import { confirmRemoveActivity, confirmRemoveSession } from './actions'

export function Day() {
  const { t } = useApp()
  const { id } = useLocalSearchParams<{ id: string }>()
  const item = parseDayParam(id)
  // leerer Tag: wurde inzwischen etwas eingetragen (Cardio nachgetragen), zeigt der Tag das
  const empty = item?.kind === 'empty' ? item.id : null
  const session = item?.kind === 'session' ? t.sessions.find(x => x.id === item.id)
    : empty ? t.sessions.find(x => x.date === empty && L.isTrained(x)) : undefined
  const activity = item?.kind === 'activity' ? t.activities.find(x => x.id === item.id)
    : empty ? t.activities.find(x => x.date === empty) : undefined
  const shown = session && L.isTrained(session) && !session.deleted ? 'session' : activity ? 'activity' : null
  const remove = async () => {
    const ok = shown === 'session' ? await confirmRemoveSession(t, session!) : await confirmRemoveActivity(t, activity!)
    if (ok) router.back()
  }
  return (
    <>
      <Stack.Screen options={{ ...stackScreenOptions, headerShown: true }} />
      {shown
        ? <MoreMenu label={tr('history.more')} close={() => router.dismiss()} items={[
            ...(shown === 'activity' && activity!.kind !== 'challenge'
              ? [{ title: tr('history.editActivity'), icon: 'edit' as const, onPress: () => router.push({ pathname: '/activity', params: { date: activity!.date, id: activity!.id, from: 'day' } }) }] : []),
            { title: shown === 'session' ? tr('history.deleteSession') : tr('history.deleteActivity'), icon: 'trash' as const, destructive: true, onPress: () => void remove() },
          ]} />
        : <CloseButton />}
      {shown === 'session' ? <SessionDetail t={t} s={session!} />
        : shown === 'activity' ? <ActivityDetail a={activity!} />
        : empty ? <EmptyDay date={empty} />
        : <SheetScreen><Text variant="muted" style={{ paddingTop: 24, textAlign: 'center' }}>{tr('history.notFound')}</Text></SheetScreen>}
    </>
  )
}

/** Tag ohne Eintrag: Ruhetag als Normalfall – aber zur Bewegung einladen (lockeres Cardio,
    Challenge, spontanes Workout). Heute: alles startbar; vergangen: Cardio nachtragen; künftig:
    nur der Hinweis, der Wochenplan ändert sich hier nie. */
function EmptyDay({ date }: { date: string }) {
  const { t } = useApp()
  const today = date === t.today, past = date < t.today
  const planned = t.ix.workouts.get(t.ix.catalog.weekplan[L.weekdayOf(date)] ?? '')
  const rows: ListRowProps[] = [
    ...(today || past ? [{ icon: 'walk' as const, title: past ? tr('history.restAddCardio') : tr('history.restCardio'), subtitle: tr('history.restCardioSub'),
      onPress: () => router.push({ pathname: '/activity', params: { date } }) }] : []),
    ...(today ? [
      { icon: 'flame' as const, title: tr('history.restChallenge'), subtitle: tr('history.restChallengeSub'), onPress: () => router.push('/challenges') },
      { icon: 'play' as const, title: tr('history.restWorkout'), subtitle: tr('history.restWorkoutSub'), onPress: () => router.push('/workouts') },
    ] : []),
  ]
  return (
    <SheetScreen>
      <Head eyebrow={L.fmtLongDate(date)} title={past ? tr('history.restNothing') : tr('history.restTitle')}
        sub={planned && past ? tr('history.missedPlanned', { name: planned.name }) : tr('history.restDay')} />
      <Text variant="muted">{today || !past ? tr('history.restText') : tr('history.restTextPast')}</Text>
      {rows.length > 0 && <ListGroup rows={rows} />}
    </SheetScreen>
  )
}

/** Kopf: Datum als Eyebrow, Titel groß */
function Head({ eyebrow, title, sub, icon }: { eyebrow: string; title: string; sub?: string; icon?: React.ComponentProps<typeof Icon>['name'] }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="eyebrow" style={{ fontSize: 11 }}>{eyebrow}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text variant="display" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</Text>
        {icon && <Icon name={icon} size={22} color={color.text} />}
      </View>
      {sub ? <Text variant="muted">{sub}</Text> : null}
    </View>
  )
}

/** Kennzahl ohne Kachel: große Zahl (Einheit klein dahinter), Beschriftung, optional Zusatz */
function Fact({ parts, label, extra, flex = 1 }: { parts: [string, string?][]; label: string; extra?: React.ReactNode; flex?: number }) {
  return (
    <View style={{ flex, gap: 2 }} accessible accessibilityLabel={`${parts.map(p => p.join(' ')).join(' ')} ${label}`}>
      <Text>
        {parts.map(([n, u], i) => (
          <Fragment key={i}>
            <Text style={{ fontFamily: font.display, fontSize: 34, lineHeight: 38, color: color.text }}>{n}</Text>
            {u ? <Text style={{ fontFamily: font.display, fontSize: 18, color: color.text }}>{` ${u}${i < parts.length - 1 ? ' ' : ''}`}</Text> : null}
          </Fragment>
        ))}
      </Text>
      <Text variant="small" style={{ fontSize: 13 }}>{label}</Text>
      {extra}
    </View>
  )
}

function ActivityDetail({ a }: { a: Activity }) {
  const facts = L.fmtActivity(a)
  return (
    <SheetScreen footer={a.kind === 'challenge' && a.challenge
      // Challenge-Versuche bearbeitet man nicht im Cardio-Sheet – stattdessen zur Challenge
      ? <Button icon="flame" block title={tr('challenge.title')} onPress={() => router.push({ pathname: '/challenges/[id]', params: { id: a.challenge! } })} />
      : undefined}>
      <Head eyebrow={L.fmtLongDate(a.date)} title={L.activityTitle(a)} icon={activityIcon(a.kind)} />
      {facts ? <Text variant="title" style={{ fontSize: 24, lineHeight: 26 }}>{facts}</Text> : null}
      {a.note ? <NoteLine text={a.note} /> : null}
    </SheetScreen>
  )
}

/** Trennlinie zwischen Zeilen (ohne Karten, wie im Entwurf) */
const Rule = () => <View style={{ height: 1, backgroundColor: color.line }} />

function SessionDetail({ t, s }: { t: Training; s: Session }) {
  const locale = getLocale()
  const w = t.ix.workouts.get(s.workout)
  const sum = useMemo(() => L.sessionSummary(t.ix, t.sessions, s, t.state), [t.ix, t.sessions, s, t.state, locale])
  const groups = useMemo(() => L.sessionExerciseRows(t.ix, t.sessions, s, t.state), [t.ix, t.sessions, s, t.state, locale])
  const h = Math.floor(sum.durationSec / 3600), m = Math.round((sum.durationSec % 3600) / 60)
  const routine = (items: RoutineItem[]) => {
    const list = items.filter(it => !it.cardio)
    return list.length ? { done: list.filter(it => s.routineDone.includes(it.id)).length, n: list.length } : null
  }
  const prep = w ? [{ title: tr('history.warmupRow'), r: routine(w.warmup) }, { title: tr('history.cooldownRow'), r: routine(w.cooldown) }].filter(x => x.r) : []
  const skipped = s.skipped.map(id => t.ix.exercises.get(id)?.name).filter(Boolean)
  const records = sum.records

  return (
    <SheetScreen>
      <Head eyebrow={L.fmtLongDate(s.date)} title={w?.name ?? s.workout} />

      {/* Kennzahlen ohne Kacheln */}
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Fact flex={1.3} label={tr('history.duration')}
          parts={!sum.durationSec ? [['–']] : h ? [[String(h), 'h'], [String(m), 'min']] : [[String(m), 'min']]} />
        <Fact flex={0.8} label={tn('history.setsLabel', sum.sets)} parts={[[String(sum.sets)]]} />
        <Fact flex={1.2} label={tr('history.repsLong')} parts={[[String(sum.reps)]]}
          extra={sum.repsDelta ? <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.text }}>{tr('history.repsToLast', { delta: L.fmtAmount(sum.repsDelta, 'reps', { signed: true }).replace(/\s.*$/, '') })}</Text> : null} />
      </View>
      {s.note ? <NoteLine text={s.note} /> : null}

      {(s.circuits?.length ?? 0) > 0 && (
        <View>
          <SectionTitle title={tr('circuit.section')} />
          {L.sessionCircuits(t.ix, s).map(c => (
            <Fragment key={c.id}>
              <Rule />
              <View accessible accessibilityLabel={`${c.name}, ${c.result}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                <Icon name="sync" size={18} color={color.muted} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text variant="label">{c.name}</Text>
                  {c.items ? <Text variant="small">{c.items}</Text> : null}
                </View>
                <Text variant="num" style={{ fontSize: 22 }}>{c.result}</Text>
              </View>
            </Fragment>
          ))}
        </View>
      )}

      {/* Bestwerte: vorher → jetzt, der neue Wert in Volt */}
      {records.length > 0 && (
        <View>
          <Header title={tr('history.records')} right={tr('history.bestSetHead')} />
          {records.map(r => {
            const unit = r.kind === 'weight' ? 'kg' : r.exercise.unit === 'seconds' ? 's' : tr('logic.unitReps').trim()
            const fmt = (v: number) => (r.kind === 'weight' ? `+${L.fmtNum(v)}` : L.fmtNum(v))
            return (
              <Fragment key={`${r.exercise.id}-${r.kind}`}>
                <Rule />
                <View accessible accessibilityLabel={`${r.exercise.name}, ${fmt(r.value)} ${unit}, ${tr('history.recordA11y', { before: `${fmt(r.before)} ${unit}` })}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 10 }}>
                  <Text variant="label" style={{ flex: 1 }}>{r.exercise.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                    {r.before ? <>
                      <Text style={{ fontFamily: font.display, fontSize: 22, color: color.muted }}>{fmt(r.before)}</Text>
                      <Icon name="arrowRight" size={12} color={color.muted} />
                    </> : null}
                    <Text style={{ fontFamily: font.display, fontSize: 22, color: color.accent }}>{fmt(r.value)}</Text>
                    <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>{unit}</Text>
                  </View>
                </View>
              </Fragment>
            )
          })}
          <Rule />
        </View>
      )}

      {/* Übungen nach Block */}
      {groups.length > 0 ? (
        <View>
          <Header title={tr('history.exercises')} right={tr('history.sumToLast')} />
          {groups.map(g => (
            <View key={g.block} style={{ marginTop: 6 }}>
              <Text variant="eyebrow" style={{ fontSize: 11, paddingVertical: 8 }}>{L.BLOCK_LABEL[g.block]}</Text>
              {g.rows.map(r => <ExerciseRow key={r.exercise.id} r={r} />)}
              <Rule />
            </View>
          ))}
        </View>
      ) : (
        <Text variant="muted" style={{ textAlign: 'center', paddingVertical: 12 }}>{tr('history.noSets', { extra: sum.durationSec ? tr('history.noSetsTimeOnly') : '' })}</Text>
      )}

      {prep.length > 0 && (
        <View>
          <SectionTitle title={tr('history.prep')} />
          {prep.map(x => (
            <Fragment key={x.title}>
              <Rule />
              <View accessible accessibilityLabel={`${x.title}, ${tr('history.routineOf', { done: x.r!.done, n: x.r!.n })}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
                <Icon name={x.r!.done >= x.r!.n ? 'checkCircle' : 'circle'} size={20} color={x.r!.done >= x.r!.n ? color.done : color.muted} />
                <Text variant="label" style={{ flex: 1 }}>{x.title}</Text>
                <Text variant="small">{tr('history.routineOf', { done: x.r!.done, n: x.r!.n })}</Text>
              </View>
            </Fragment>
          ))}
          <Rule />
        </View>
      )}

      {skipped.length > 0 ? <Text variant="muted">{tr('history.skipped', { list: skipped.join(', ') })}</Text> : null}
    </SheetScreen>
  )
}

/** Abschnittskopf mit grauer Erklärung rechts („Bester Satz“, „Summe zum letzten Mal“) */
function Header({ title, right }: { title: string; right: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
      <SectionTitle title={title} />
      <Text variant="small" style={{ fontSize: 12 }}>{right}</Text>
    </View>
  )
}

/** Übung: Name + Vergleich, Sätze („15 · 15 · 15 s“, Pokal am Bestwert-Satz), Stufe mit Vorgabe + Stand */
function ExerciseRow({ r }: { r: L.SessionExerciseRow }) {
  const seconds = r.exercise.unit === 'seconds'
  const unit = seconds ? 's' : tr('logic.unitReps').trim()
  const delta = r.delta === null ? null : r.delta === 0 ? '±0' : L.fmtAmount(r.delta, seconds ? 'seconds' : 'reps', { signed: true })
  const setText = (x: SetLog) => `${x.value}${x.weightKg ? ` +${L.fmtNum(x.weightKg)} kg` : ''}`
  const line = r.stage ? tr('history.stageGoal', { stage: r.stage, target: r.goal }) : r.goal ? tr('history.goalOnly', { target: r.goal }) : ''
  const a11y = [r.exercise.name, tr('history.setsAria', { list: r.sets.map(x => `${setText(x)} ${unit}`).join(', ') }),
    delta ? `${tr('history.sinceLast')}: ${delta}` : null, line, r.status?.detail].filter(Boolean).join(', ')
  return (
    <>
      <Rule />
      <View accessible accessibilityLabel={a11y} style={{ paddingVertical: 12, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
          <Text variant="label" style={{ flex: 1 }}>{r.exercise.name}</Text>
          {delta ? <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: (r.delta ?? 0) > 0 ? color.text : color.muted }}>{delta}</Text> : null}
        </View>
        <Text>
          {r.sets.map((x, i) => (
            <Fragment key={i}>
              {i > 0 ? <Text style={{ fontFamily: font.display, fontSize: 20, color: color.muted }}>{' · '}</Text> : null}
              <Text style={{ fontFamily: font.display, fontSize: 22, color: color.text }}>{x.value}</Text>
              {x.weightKg ? <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>{` +${L.fmtNum(x.weightKg)} kg`}</Text> : null}
              {i === r.recordSet ? <Text>{' '}<Icon name="trophy" size={12} color={color.text} /></Text> : null}
            </Fragment>
          ))}
          <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>{` ${unit}`}</Text>
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
          <Text variant="small" style={{ flex: 1, fontSize: 13 }}>{line}</Text>
          {r.status?.detail ? <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: r.status.accent ? color.accent : color.muted }}>{r.status.detail}</Text> : null}
        </View>
        {L.notesOf(r.sets).map(n => <NoteLine key={n.set} size="sm" text={tr('history.setNote', { n: n.set, note: n.note })} />)}
      </View>
    </>
  )
}
