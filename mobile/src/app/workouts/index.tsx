/* Meine Workouts: die Liste als Woche (Tagesspalte links, „Heute“, Schwerpunkt und Dauer), darunter
   „Ohne Tag“ mit „Tag wählen“. Lange drücken: Kontextmenü (Tage ändern, Umbenennen, Löschen).
   „Neues Workout“ öffnet das Sheet „Aus Vorlage / Leer beginnen“. Jede Änderung gilt sofort (t.editPlan).
   pick: aus dem Start-Flow (Ruhetag „Doch trainieren“) – Workout wählen und starten, Workouts öffnen
   nur zum Ansehen, kein Menü und kein „Neues Workout“. */
import { Link, router, useLocalSearchParams } from 'expo-router'
import type { Workout } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { useApp } from '@/state/app'
import { Button, MenuLink, SheetScreen, sf } from '@/ui'
import { ModalToolbar, useIsFirst } from '@/screens/plan/parts'
import { Badge, BlockHead, DayColumn, LineBody, LinkTap, RowGroup } from '@/screens/plan/rows'
import { changeDays, deleteWorkout, lineOf, renameWorkout } from '@/screens/plan/workouts'

export default function WorkoutsScreen() {
  const { t } = useApp()
  const first = useIsFirst()
  const pick = useLocalSearchParams<{ pick?: string }>().pick === '1'
  const list = L.workoutsInWeekOrder(t.ix)
  const inPlan = list.filter(w => L.plannedDays(t.ix, w.id).length)
  const noDay = list.filter(w => !L.plannedDays(t.ix, w.id).length)

  return (
    <>
      <ModalToolbar close={first} />
      <SheetScreen title={pick ? tr('editor.pickTitle') : tr('editor.myWorkouts')} sub={pick ? tr('editor.pickSub') : undefined}>
        {inPlan.length > 0 && <>
          <BlockHead title={tr('editor.inPlan')} />
          <RowGroup inset={16}>{inPlan.map(w => <WorkoutRow key={w.id} w={w} pick={pick} />)}</RowGroup>
        </>}
        {noDay.length > 0 && <>
          <BlockHead title={tr('editor.noDayGroup')} />
          <RowGroup inset={16}>{noDay.map(w => <WorkoutRow key={w.id} w={w} pick={pick} />)}</RowGroup>
        </>}
        {!pick && <Button variant="secondary" icon="plus" title={tr('editor.newWorkout')} style={{ marginTop: 12 }} onPress={() => router.push('/new-workout')} />}
      </SheetScreen>
    </>
  )
}

/** Zeile: Tage links, Name, „Drücken · Rumpf · ca. 85 min“, „Heute“ bzw. „Tag wählen“ */
function WorkoutRow({ w, pick }: { w: Workout; pick: boolean }) {
  const { t } = useApp()
  const days = L.plannedDays(t.ix, w.id)
  const today = !t.restDay && t.workout === w.id
  const minutes = L.estimateMinutes(t.sessions, w.id)
  const sub = [lineOf(t, w), minutes ? tr('editor.span', { span: L.fmtSpan(minutes * 60) }) : null].filter(Boolean).join(' · ')
  const href = { pathname: '/workouts/[id]' as const, params: { id: w.id, ...(pick ? { view: '1' } : {}) } }
  const label = [days.map(d => L.WEEKDAY_LONG[d]).join(', '), w.name, sub, today ? tr('plan.view.today') : null].filter(Boolean).join(', ')
  const body = (
    <LineBody title={w.name} subtitle={sub} accessory="right" minHeight={64}
      leading={days.length ? <DayColumn text={days.map(d => L.WEEKDAY_SHORT[d]).join('\n')} /> : undefined}
      right={today ? <Badge text={tr('plan.view.today')} />
        : !days.length && !pick ? <Button size="sm" variant="secondary" title={tr('editor.pickDay')} onPress={() => changeDays(w)} /> : undefined} />
  )
  if (pick) {
    return <LinkTap accessibilityLabel={label} onPress={() => { platform().signals.haptic('tap'); router.push(href) }}>{body}</LinkTap>
  }
  return (
    <MenuLink href={href} onPress={() => platform().signals.haptic('tap')} menu={
      <Link.Menu>
        <Link.MenuAction icon={sf('calendar') as never} onPress={() => changeDays(w)}>{tr('editor.changeDays')}</Link.MenuAction>
        <Link.MenuAction icon={sf('edit') as never} onPress={() => renameWorkout(w)}>{tr('editor.rename')}</Link.MenuAction>
        <Link.MenuAction icon={sf('trash') as never} destructive onPress={() => void deleteWorkout(t, w)}>{tr('editor.delete')}</Link.MenuAction>
      </Link.Menu>}>
      <LinkTap accessibilityLabel={label}>{body}</LinkTap>
    </MenuLink>
  )
}

