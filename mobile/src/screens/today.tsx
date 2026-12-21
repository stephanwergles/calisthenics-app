/* Heute: Datum mit Serie, „Bereit für Lower.“, die Woche in der Tages-Sprache, das Workout des Tages
   als Karte (Figur oben rechts, Übungen als eine antippbare Zeile, Start, „Workout tauschen“), darunter
   die nächsten Skills mit Plan-Bezug und Stufen-Segmenten, am Ende die Challenge als eine Zeile.
   Ohne Plan (Onboarding übersprungen): „Noch kein Plan · Plan erstellen“. */
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, intl, t as tr, tn } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { useApp } from '@/state/app'
import { workoutSize } from '@/screens/plan/workouts'
import { Head, Line, MoreLink, RowGroup } from '@/screens/plan/rows'
import { dayHref } from '@/screens/log/params'
import { HeaderButton } from '@/navigation'
import { Button, Card, color, DayMark, EmptyLine, ExerciseStill, font, GUTTER, hasClip, Icon, type IconName, radius, space, StageBar, Text, Wordmark } from '@/ui'
import { activeSessionId } from '@lever/core/useTraining.ts'

export function Today() {
  const { t, slots, started, doneToday: done, start, startWorkout, openTraining } = useApp()
  const w = t.ix.workouts.get(t.workout)!
  const locale = getLocale()
  // ausgewählter Tag der Wochenleiste (wie im Log): zeigt ein Banner; heute = keins
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => setSel(null), [t.today])
  const running = t.active ? activeSessionId(t.active) : undefined
  const week = useMemo(() => L.weekStrip(t.ix, t.sessions, t.activities, t.today, { running, phases: t.state.phases }),
    [t.ix, t.sessions, t.activities, t.today, running, t.state.phases, locale])
  const streak = useMemo(() => L.streakWeeks(t.sessions, t.today, t.state.phases), [t.sessions, t.today, t.state.phases])
  const resting = L.restingPhase(t.state, t.today)
  const blocked = slots.filter(s => s.blockedBy)
  const subs = slots.filter(s => s.substituteFor).length
  const notice = resting ? tr('home.noticeResting', { phase: L.fmtPhase(resting) })
    : blocked.length ? tn('home.noticeBlocked', blocked.length, { reasons: [...new Set(blocked.map(s => s.blockedBy))].join(', ') })
      + (subs ? (subs === blocked.length ? tr('home.noticeSubsAll') : tr('home.noticeSubsSome', { n: subs })) : '.')
    : L.reentry(t.state, t.today) ? tr('home.noticeReentry') : null
  const noPlan = !t.plan
  const dateLabel = L.fmtLongDate(t.today)
  const syncError = !!t.sync.account && t.sync.phase === 'error'
  const title = done ? [tr('home.titleDone'), tr('home.titleDoneAccent')]
    : t.active ? [tr('home.titleActive'), `${w.name}.`]
    : t.restDay ? [tr('home.titleRest'), tr('home.titleRestAccent')]
    : [tr('home.titleReady'), `${w.name}.`]

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40, gap: space.lg }}>
        {/* Wortmarke auf Höhe des Profil-Buttons (in den transparenten Kopf hochgezogen), scrollt
            mit dem Inhalt weg – als Toolbar-Element war sie angeschnitten und blieb kleben */}
        <View style={{ marginTop: -44, height: 22, justifyContent: 'center', alignSelf: 'flex-start' }}><Wordmark height={20} /></View>
        {/* Kopf: Datum links, Serie leise rechts, darunter die Headline in voller Breite */}
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text variant="small" style={{ flexShrink: 1, fontFamily: font.bodySemi, textTransform: 'uppercase', letterSpacing: 1.6 }}>{dateLabel}</Text>
            {streak > 0 && (
              <Text variant="small" accessibilityLabel={`${streak} ${tn('home.streak', streak)}`}>
                <Text variant="small" style={{ fontFamily: font.bodyBold, color: color.text }}>{streak}</Text> {tn('home.streak', streak)}
              </Text>
            )}
          </View>
          {!noPlan && (
            <Text variant="hero" accessibilityRole="header">
              {title[0]}{'\n'}<Text variant="hero" style={{ color: color.accent }}>{title[1]}</Text>
            </Text>
          )}
        </View>

        {/* Woche in der gemeinsamen Tages-Sprache; Tipp wählt einen Tag, Tipp auf heute zurück */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessibilityLabel={tr('home.weekAria')}>
          {week.map(d => (
            <DayMark key={d.date} day={Number(d.date.slice(8))} weekday={d.label} state={d.state} today={d.today} cardio={d.cardio}
              selected={d.date === sel} label={L.WEEKDAY_LONG[L.weekdayOf(d.date)]}
              onPress={() => setSel(cur => (d.today || cur === d.date ? null : d.date))} />
          ))}
        </View>
        {notice && <Text variant="muted" accessibilityLiveRegion="polite" style={{ color: color.text, backgroundColor: color.card2, padding: 12, borderRadius: 14, overflow: 'hidden' }}>{notice}</Text>}

        {/* Workout des Tages – an Ruhetagen die Einladung zur Bewegung; gewählter Tag ersetzt die Karte */}
        {sel ? <DayBanner date={sel} onClose={() => setSel(null)} />
          : noPlan ? <EmptyLine text={tr('home.noPlan')} primary action={{ title: tr('home.createPlan'), icon: 'arrowRight', onPress: () => router.push('/onboarding') }} />
          : t.restDay ? <RestCard />
          : <WorkoutCard started={started} done={done}
              onStart={t.active ? () => openTraining(undefined) : start}
              onAgain={t.active ? () => openTraining(undefined) : () => startWorkout(t.workout, true)} />}

        {/* Nächste Skills: direkt unter der Karte, mit Bezug zum Plan */}
        <NextSkills />

        {/* Challenge: optionales Extra, einzeilig am Ende */}
        <ChallengeLine />
      </ScrollView>
      <HeaderButton icon={syncError ? 'warning' : 'user'} label={tr('app.profileButton', { status: '' })} onPress={() => router.push('/profile')} />
    </>
  )
}

/** Karte des heutigen Workouts: Titel = Name aus dem Plan, Unterzeile Skill vorn, Figur frei oben rechts */
function WorkoutCard({ started, done, onStart, onAgain }: { started: boolean; done: boolean; onStart: () => void; onAgain: () => void }) {
  const { t, slots } = useApp()
  const w = t.ix.workouts.get(t.workout)!
  const skills = catalogData(t.ix.catalog).skills
  const goals = L.profileOf(t.ix, t.state).goals
  const minutes = useMemo(() => L.estimateMinutes(t.sessions, t.workout), [t.sessions, t.workout])
  const active = slots.filter(s => s.state !== 'paused' && s.state !== 'skipped')
  const sets = active.reduce((n, s) => n + s.planned, 0)
  const doneSets = active.reduce((n, s) => n + Math.min(s.sets.length, s.planned), 0)
  const circuits = L.circuitsOf(w)
  const hero = (active.find(s => hasClip(s.step.exercise.id)) ?? active[0])?.step.exercise
  const size = [active.length || !circuits.length ? `${tn('home.meta.exercises', active.length)} · ${tn('home.meta.sets', sets)}` : null, ...circuits.map(L.fmtCircuitRule)].filter(Boolean).join(' · ')
  const names = active.map(s => s.step.exercise.name)
  const cta = t.active ? tr('home.ctaActive') : done ? tr('home.ctaAgain') : started ? tr('home.ctaResume') : tr('home.ctaStart')
  return (
    <Card style={{ padding: 0, overflow: 'hidden', gap: 0 }}>
      {/* Figur oben rechts neben Titel und Metazeile, läuft nach links weich in die Karte aus; hinter Text liegt nichts */}
      {hero && (
        <View style={{ position: 'absolute', right: 8, top: 8, width: 130, height: 130 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ExerciseStill exercise={hero} style={{ width: '100%', height: '100%', backgroundColor: 'transparent' }} />
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 48, experimental_backgroundImage: `linear-gradient(to right, ${color.card}, rgba(26,26,26,0))` }} />
        </View>
      )}
      <View style={{ padding: 20, gap: 16 }}>
        <View style={{ gap: 6, paddingRight: hero ? 120 : 0, minHeight: hero ? 118 : undefined }}>
          <Text variant="eyebrow">{tr('home.today')}{started ? tr('home.heroSets', { done: doneSets, total: sets }) : ''}</Text>
          <Text variant="display" style={{ fontSize: 34, lineHeight: 34 }} numberOfLines={2}>{w.name}</Text>
          <Text variant="label" style={{ fontFamily: font.bodySemi }}>{L.workoutLine(t.ix, w, skills, goals)}</Text>
          <Text variant="muted">{size}{minutes ? `\n${tr('home.metaSpan', { span: L.fmtSpan(minutes * 60) })}` : ''}</Text>
        </View>
        {/* Übungen als eine antippbare Zeile (öffnet die Übungsliste) */}
        {names.length > 0 && (
          <Pressable accessibilityRole="button" accessibilityLabel={tr('home.exercisesRow', { list: names.join(', ') })}
            onPress={() => { platform().signals.haptic('tap'); router.push('/exercises') }}
            style={({ pressed }) => ({ minHeight: 52, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line,
              backgroundColor: pressed ? 'rgba(255,255,255,0.1)' : color.card2, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 })}>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.bodySemi, fontSize: 15, lineHeight: 20, color: color.text }}>
              {names.slice(0, 2).join(', ')}
              {names.length > 2 ? <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.muted }}>{`  ${tr('home.more', { n: names.length - 2 })}`}</Text> : null}
            </Text>
            <Icon name="right" size={13} color={color.muted} />
          </Pressable>
        )}
        <View style={{ gap: 10 }}>
          {done && t.todaySession && !t.active
            ? <Button variant="primary" icon="trophy" title={tr('home.summary')} onPress={() => router.push({ pathname: '/summary/[id]', params: { id: t.todaySession!.id } })} />
            : <Button variant="primary" icon="play" title={cta} onPress={done && !t.active ? onAgain : onStart} />}
          {/* erledigt: dasselbe Workout als neue Einheit */}
          {done && t.todaySession && !t.active && <Button icon="play" title={tr('home.ctaAgain')} onPress={onAgain} />}
          <Button variant="secondary" icon="swap" title={tr('home.swapWorkout')} onPress={() => router.push('/swap')} />
          {/* am Ruhetag gewählt, noch nicht begonnen: zurück zum Ruhetag */}
          {t.restDayChosen && <Button variant="ghost" icon="undo" title={tr('home.backToRest')} onPress={t.clearChoice} />}
        </View>
      </View>
    </Card>
  )
}

/** Nächste Skills: Leiter, aktuelle Übung, Stufen-Segmente – rechts, wann sie wieder dran ist */
function NextSkills() {
  const { t } = useApp()
  const locale = getLocale()
  const todayW = t.restDay || !t.plan ? undefined : t.ix.workouts.get(t.workout)
  // was heute dran ist zuerst, sonst kürzester Weg zur nächsten Stufe (Skill-Block zuerst)
  const skills = useMemo(() => {
    const pool = L.nextSkills(t.ix, t.state, t.sessions, 8)
    const now = (pid: string) => Number(!!todayW?.slots.some(sl => sl.progression === pid))
    return pool.map((s, i) => ({ s, i })).sort((a, b) => now(b.s.pid) - now(a.s.pid) || a.i - b.i).slice(0, 3).map(x => x.s)
  }, [t.ix, t.state, t.sessions, todayW, locale]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!skills.length) return null
  return (
    <View style={{ gap: 12 }}>
      <Head title={tr('home.nextSkills')} right={<MoreLink title={tr('home.allSkills')} onPress={() => router.navigate('/skills')} />} />
      <RowGroup>
        {skills.map(s => {
          const st = L.stageStatus(t.sessions, s.step)
          const next = todayW?.slots.some(sl => sl.progression === s.pid) ? { today: true, day: L.weekdayOf(t.today) } : L.nextPlannedDay(t.ix, s.pid, t.today)
          const when = next ? (next.today ? tr('home.skillToday') : tr('home.skillAgain', { day: L.WEEKDAY_SHORT[next.day] })) : null
          const name = L.progressionName(t.ix, s.pid)
          return (
            <Line key={s.pid} display title={name} label={[name, s.step.exercise.name, when, st.label, st.detail].filter(Boolean).join(', ')}
              onPress={() => router.push({ pathname: '/progression/[pid]', params: { pid: s.pid } })}
              below={<View style={{ gap: 10, marginTop: 2 }}>
                <Text variant="body" style={{ fontSize: 15, lineHeight: 20 }}>{s.step.exercise.name}</Text>
                <StageBar status={st} />
              </View>}
              right={st.ready
                ? <Button size="sm" variant="outline" title={tr('home.unlock')}
                    onPress={() => t.setState(x => ({ ...x, current: { ...x.current, [s.pid]: s.step.next!.id } }))} />
                : when ? <Text variant="small" style={next?.today ? { fontFamily: font.bodyBold, color: color.text, alignSelf: 'flex-start', marginTop: 4 } : { alignSelf: 'flex-start', marginTop: 4 }}>{when}</Text> : null} />
          )
        })}
      </RowGroup>
    </View>
  )
}

/** Challenge als eine Zeile: letzte Challenge mit Bestwert, sonst die Einladung */
function ChallengeLine() {
  const { t } = useApp()
  const challenges = L.allChallenges(catalogData(t.ix.catalog).challenges, t.state)
  const last = t.activities.filter(a => a.kind === 'challenge').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.updatedAt ?? 0) - (a.updatedAt ?? 0)))[0]
  const c = last && challenges.find(x => x.id === last.challenge)
  const best = c ? L.challengeBest(c, t.activities) : undefined
  const name = c && best?.value !== undefined ? c.name : tr('challenge.cardTitle')
  const meta = c && best?.value !== undefined ? tr('home.challengeBest', { value: L.fmtChallengeValue(c, best.value) }) : tr('home.challengeTry')
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${meta}`}
      onPress={() => { platform().signals.haptic('tap'); router.push(c ? { pathname: '/challenges/[id]', params: { id: c.id } } : '/challenges') }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, marginTop: space.sm,
        backgroundColor: pressed ? 'rgba(255,255,255,0.08)' : color.card, borderWidth: 1, borderColor: color.line, borderRadius: radius.card, borderCurve: 'continuous' })}>
      <Icon name="flame" size={18} color={color.muted} />
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.bodyBold, fontSize: 15.5, lineHeight: 20, color: color.text }}>
        {name}<Text style={{ fontFamily: font.body, fontSize: 15.5, color: color.muted }}>{` · ${meta}`}</Text>
      </Text>
      <Icon name="right" size={13} color={color.muted} />
    </Pressable>
  )
}

/** Banner zum ausgewählten Tag der Wochenleiste: erledigt, Cardio, geplant, verpasst oder Ruhetag –
    mit der passenden Aktion. Ruhetage laden zu lockerer Bewegung ein; der Wochenplan ändert sich hier nie. */
function DayBanner({ date, onClose }: { date: string; onClose: () => void }) {
  const { t } = useApp()
  const past = date < t.today
  const day = new Date(`${date}T12:00`).toLocaleDateString(intl(), { weekday: 'long', day: 'numeric', month: 'numeric' })
  const session = t.sessions.find(s => s.date === date && L.isTrained(s))
  const cardio = L.cardioOnly(t.activities).filter(a => a.date === date)
  const planned = t.ix.workouts.get(t.ix.catalog.weekplan[L.weekdayOf(date)] ?? '')
  const skills = catalogData(t.ix.catalog).skills
  const goals = L.profileOf(t.ix, t.state).goals
  type Action = { icon: IconName; title: string; onPress: () => void }
  const addCardio: Action = { icon: 'plus', title: tr('history.restAddCardio'), onPress: () => router.push({ pathname: '/activity', params: { date } }) }
  // „Workout machen“ heißt jetzt trainieren – die Liste der Workouts, gestartet wird dort
  const doWorkout: Action = { icon: 'play', title: tr('home.bannerWorkout'), onPress: () => router.push({ pathname: '/workouts', params: { pick: '1' } }) }
  let label: string, title: string, text: string | null, actions: Action[]
  if (session) {
    const w = t.ix.workouts.get(session.workout)
    label = tr('home.bannerDone'); title = w?.name ?? session.workout
    text = [w ? L.workoutLine(t.ix, w, skills, goals) : null, session.durationSec ? L.fmtSpan(session.durationSec) : null, session.sets.length ? tn('history.sets', session.sets.length) : null,
      ...L.sessionCircuits(t.ix, session).map(c => `${c.name} ${c.result}`), ...cardio.map(a => L.activityTitle(a))].filter(Boolean).join(' · ')
    actions = [{ icon: 'right', title: tr('home.bannerView'), onPress: () => router.push(dayHref({ kind: 'session', id: session.id })) }]
  } else if (cardio.length) {
    label = tr('home.bannerCardio'); title = cardio.map(a => L.activityTitle(a)).join(' · ')
    text = cardio.map(a => L.fmtActivity(a)).filter(Boolean).join(' · ') || null
    actions = [{ icon: 'right', title: tr('home.bannerView'), onPress: () => router.push(dayHref({ kind: 'activity', id: cardio[0].id })) }]
  } else if (planned && !past) {
    label = tr('home.bannerPlanned'); title = planned.name
    text = `${L.workoutLine(t.ix, planned, skills, goals)} · ${workoutSize(planned)}`
    actions = [{ icon: 'right', title: tr('home.bannerOverview'), onPress: () => router.push({ pathname: '/workouts/[id]', params: { id: planned.id, view: '1' } }) }]
  } else if (planned) {
    label = tr('home.bannerMissed'); title = planned.name; text = tr('history.restTextPast'); actions = [addCardio, doWorkout]
  } else {
    // Ruhetag: nur vergangene Tage laden zum Nachtragen ein; künftige sind einfach frei
    label = tr('history.restDay')
    title = past ? tr('history.restNothing') : tr('home.bannerFree')
    text = past ? tr('history.restTextPast') : null
    actions = past ? [addCardio, doWorkout] : []
  }
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: radius.card, borderCurve: 'continuous', padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="eyebrow" style={{ fontSize: 11 }}>{day} · {label}</Text>
          <Text variant="title" style={{ fontSize: 20, lineHeight: 22 }}>{title}</Text>
          {text ? <Text variant="small">{text}</Text> : null}
        </View>
        <Button size="sm" variant="ghost" icon="close" label={tr('common.close')} onPress={onClose} />
      </View>
      {actions.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {actions.map(a => <Button key={a.title} size="sm" icon={a.icon} title={a.title} onPress={a.onPress} />)}
        </View>
      )}
    </View>
  )
}

/** Ruhetag (heute nichts geplant): Erholung als Normalfall, aber zu Bewegung einladen – Cardio,
    Challenge oder doch trainieren (dann wird daraus die normale Trainingskarte) */
function RestCard() {
  const { t } = useApp()
  return (
    <Card style={{ gap: 12, padding: 20 }}>
      <Text variant="eyebrow">{tr('home.restLabel')}</Text>
      <Text variant="display" style={{ fontSize: 30, lineHeight: 30 }}>{tr('history.restTitle')}</Text>
      <Text variant="muted">{tr('history.restText')}</Text>
      <View style={{ gap: 10, marginTop: 6 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button style={{ flex: 1 }} icon="walk" title={tr('home.restCardio')} onPress={() => router.push({ pathname: '/activity', params: { date: t.today } })} />
          <Button style={{ flex: 1 }} icon="flame" title={tr('home.restChallenge')} onPress={() => router.push('/challenges')} />
        </View>
        {/* frei wählen: Liste der Workouts, gestartet wird in der Übersicht */}
        <Button icon="play" title={tr('home.restPick')} onPress={() => router.push({ pathname: '/workouts', params: { pick: '1' } })} />
      </View>
    </Card>
  )
}
