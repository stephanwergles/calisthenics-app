/* Tab „Plan“: die Woche zuerst (Tagesspalte, Tages-Sprache, „1 von 3“, Ruhetage einzeilig mit Plus),
   darunter „Plan anpassen“, Auszeit & Einschränkungen (laufende Phase ganz oben), Meine Workouts und
   „Neues Workout“, Vorlagen als Zeile am Ende. Ohne Plan: „Noch kein Plan · Plan erstellen“ und die
   Vorlagen groß. Bearbeitet wird in Modals (workouts/*, templates/*, suggestion, phase). */
import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import type { Phase, PhaseKind } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, intl, t as tr, tn } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { activeSessionId } from '@lever/core/useTraining.ts'
import { useApp } from '@/state/app'
import { TabHeader } from '@/navigation'
import { ask, Button, Card, color, DayMark, EmptyLine, font, GUTTER, Icon, space, Text, type IconName } from '@/ui'
import { CoachCard } from '@/screens/coach/card'
import { DAY_NAME } from './parts'
import { Badge, DayColumn, Head, Line, RowGroup } from './rows'

const PHASE_ICON: Record<PhaseKind, IconName> = { pause: 'bed', vacation: 'airplane', injury: 'medical', equipment: 'dumbbell' }
const KINDS: PhaseKind[] = ['pause', 'vacation', 'injury', 'equipment']
const longDate = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(intl(), { day: 'numeric', month: 'long' })

export function PlanTab() {
  const { t, ps, coach } = useApp()
  const locale = getLocale()
  const running = t.active ? activeSessionId(t.active) : undefined
  const week = useMemo(() => L.planWeek(t.ix, t.sessions, t.activities, t.today, { running, phases: t.state.phases }),
    [t.ix, t.sessions, t.activities, t.today, running, t.state.phases, locale]) // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => L.planSummary(t.ix, t.sessions), [t.ix, t.sessions])
  const skills = catalogData(t.ix.catalog).skills
  const goals = L.profileOf(t.ix, t.state).goals
  const phases = [...L.activePhases(t.state, t.today), ...(t.state.phases ?? []).filter(p => p.from > t.today)]
  const runningKinds = new Set(L.activePhases(t.state, t.today).map(p => p.kind))
  const workouts = L.workoutsInWeekOrder(t.ix)
  const noPlan = !t.plan
  const syncError = !!t.sync.account && t.sync.phase === 'error'

  const openWorkout = (id: string) => router.push({ pathname: '/workouts/[id]', params: { id } })
  const undo = async () => {
    if (await ask({ title: tr('plan.view.undoTitle'), message: tr('plan.view.undoMessage'), ok: tr('plan.view.undoOk') })) ps.undo()
  }
  const endPhase = async (p: Phase) => {
    if (!await ask({ title: tr('plan.view.endTitle', { phase: tr(`plan.week.phase.${p.kind}`) }), message: tr('plan.view.endMessage'), ok: tr('plan.view.end') })) return
    t.setState(st => L.withPhaseEnded(st, p.id, t.today))
    toast(tr('common.toast.phaseEnded'))
  }

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 56, gap: space.md }}>
        {/* Kopf: wie der Plan eingestellt ist */}
        {!noPlan && sum.days > 0 && (
          <Text variant="eyebrow" style={{ letterSpacing: 1.6 }}>
            {tn('plan.week.head', sum.days)}{sum.minutes ? tr('plan.week.minutes', { n: sum.minutes }) : ''}
          </Text>
        )}

        {/* laufende (und geplante) Auszeit oben, mit „Beenden“ */}
        {phases.map(p => {
          const areas = p.kind === 'injury' && p.tendons?.length ? p.tendons.map(a => L.AREA_LABEL[a]).join(', ') : null
          const name = tr(`plan.week.phase.${p.kind}`)
          const title = p.from > t.today ? tr('plan.week.phaseFrom', { phase: name, date: longDate(p.from) })
            : p.to ? tr('plan.week.phaseUntil', { phase: name, date: longDate(p.to) }) : tr('plan.week.phaseSince', { phase: name, date: longDate(p.from) })
          return (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }} accessibilityLiveRegion="polite">
              <Icon name={PHASE_ICON[p.kind]} size={20} color={color.text} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label">{title}</Text>
                <Text variant="small">{[areas, tr(`plan.week.phaseEffect.${p.kind}`)].filter(Boolean).join(' · ')}</Text>
              </View>
              <Button size="sm" variant="secondary" title={tr('plan.view.end')} onPress={() => void endPhase(p)} />
            </View>
          )
        })}

        {/* KI-Coach; führt er den Plan, entfällt der Vorschlag aus dem Regelwerk */}
        <CoachCard />

        {/* Vorschlag wartet / Ziele fehlen / ausgeblendet */}
        {coach.leads || coach.busy ? null : ps.suggestion ? (
          <Card active onPress={() => router.push('/suggestion')} label={`${tr('plan.view.suggestTitle')}, ${tn('plan.view.suggestChanges', ps.suggestion.changes)}`}
            style={{ backgroundColor: color.accentDim }}>
            <Text variant="eyebrow">{tr('plan.view.suggestLabel')}</Text>
            <Text variant="display" style={{ fontSize: 28 }}>{tr('plan.view.suggestTitle')}</Text>
            <Text variant="muted">{tn('plan.view.suggestChanges', ps.suggestion.changes)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
              <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: color.accent }}>{tr('plan.view.view')}</Text>
              <Icon name="right" size={12} color={color.accent} />
            </View>
          </Card>
        ) : !ps.hasGoals && !noPlan ? (
          <RowGroup>
            <Line icon="target" title={tr('plan.view.goalsTitle')} subtitle={tr('plan.view.goalsSub')} onPress={() => router.navigate('/skills')} />
          </RowGroup>
        ) : ps.hidden ? (
          <Button variant="ghost" icon="info" title={tr('plan.view.showHidden')} onPress={() => { ps.show(); router.push('/suggestion') }} />
        ) : null}
        {ps.canUndo && <Button variant="ghost" icon="undo" title={tr('plan.view.undo')} onPress={() => void undo()} />}

        {noPlan ? (
          <>
            {/* noch kein Plan: anlegen ist die eine Hauptaktion, Vorlagen groß darunter */}
            <EmptyLine text={tr('plan.week.noPlan')} primary action={{ title: tr('plan.week.noPlanAction'), icon: 'arrowRight', onPress: () => router.push('/onboarding') }} />
            <RowGroup>
              <Line icon="grid" title={tr('plan.view.templates')} subtitle={tr('plan.view.templatesSub')} onPress={() => router.push('/templates')} />
            </RowGroup>
          </>
        ) : (
          <>
            {/* Woche: Tagesspalte, Tagesmarke im Zustand, Ruhetage einzeilig mit Plus */}
            <Head first title={tr('plan.view.week')}
              right={week.total > 0 ? <Text variant="label" accessibilityLabel={tr('plan.week.doneAria', { done: week.done, total: week.total })}
                style={{ fontFamily: font.display, fontSize: 18 }}>{tr('plan.week.done', { done: week.done, total: week.total })}</Text> : undefined} />
            <RowGroup inset={16}>
              {week.days.map(d => {
                const dayNo = Number(d.date.slice(8))
                if (!d.workout) {
                  return (
                    <Line key={d.day} minHeight={44} title={tr('plan.restDay')} muted accessory="plus"
                      label={tr('plan.week.restAdd', { day: DAY_NAME[d.day] })}
                      leading={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <DayColumn text={L.WEEKDAY_SHORT[d.day]} muted={!d.today} />
                        <Text style={{ width: 40, textAlign: 'center', fontFamily: d.today ? font.displayBlack : font.displaySemi, fontSize: 17, color: d.today ? color.text : color.muted }}>{dayNo}</Text>
                      </View>}
                      onPress={() => router.push({ pathname: '/workouts/day', params: { day: d.day } })} />
                  )
                }
                const w = d.workout
                const line = L.workoutLine(t.ix, w, skills, goals)
                return (
                  <Line key={d.day} title={w.name} subtitle={line}
                    label={`${DAY_NAME[d.day]}: ${w.name}, ${line}${d.today ? tr('plan.view.todaySuffix') : ''}`}
                    leading={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <DayColumn text={L.WEEKDAY_SHORT[d.day]} />
                      <DayMark day={dayNo} state={d.state} today={d.today} cardio={d.cardio} size={40} />
                    </View>}
                    right={d.today ? <Badge text={tr('plan.view.today')} /> : undefined}
                    onPress={() => openWorkout(w.id)} />
                )
              })}
            </RowGroup>
            <RowGroup>
              <Line title={tr('plan.week.adjust')} subtitle={tr('plan.week.adjustSub')} onPress={() => router.push('/profile')} />
            </RowGroup>
          </>
        )}

        {/* Auszeit & Einschränkungen: eine Liste mit Folge je Zeile */}
        <Head title={tr('plan.week.breaks')} />
        <Text variant="muted" style={{ marginTop: -4 }}>{tr('plan.week.breaksText')}</Text>
        <RowGroup inset={52}>
          {KINDS.map(k => {
            const on = L.activePhases(t.state, t.today).find(p => p.kind === k)
            const sub = on ? (on.to ? tr('plan.week.runsUntil', { date: longDate(on.to) }) : tr('plan.week.runsOpen')) : tr(`plan.week.phaseSub.${k}`)
            return (
              <Line key={k} icon={PHASE_ICON[k]} title={tr(`plan.week.phase.${k}`)} subtitle={sub}
                onPress={() => (runningKinds.has(k) && on ? void endPhase(on) : router.push({ pathname: '/phase', params: { kind: k } }))} />
            )
          })}
        </RowGroup>

        {/* Workouts: alle über „Meine Workouts“, neu anlegen als eigener Knopf */}
        <Head title={tr('plan.week.workouts')} />
        {workouts.length > 0 && (
          <RowGroup>
            <Line title={tr('plan.week.myWorkouts')} onPress={() => router.push('/workouts')}
              subtitle={L.fmtAnd(workouts.length > 3 ? [...workouts.slice(0, 2).map(w => w.name), tn('plan.week.moreWorkouts', workouts.length - 2)] : workouts.map(w => w.name))} />
          </RowGroup>
        )}
        <Button variant="secondary" icon="plus" title={tr('plan.week.newWorkout')} onPress={() => router.push('/new-workout')} />

        {/* Vorlagen: Plan wechseln, selten gebraucht – als Zeile am Ende */}
        {!noPlan && (
          <RowGroup style={{ marginTop: 12 }}>
            <Line title={tr('plan.week.switchPlan')} titleExtra={tr('plan.week.switchPlanSub')} onPress={() => router.push('/templates')} />
          </RowGroup>
        )}
      </ScrollView>
      <TabHeader title={tr('plan.view.title')} syncError={syncError} />
    </>
  )
}
