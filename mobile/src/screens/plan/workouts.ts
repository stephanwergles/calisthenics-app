/* Meine Workouts: gemeinsame Helfer für Liste, Editor und Tagesbelegung */
import { router } from 'expo-router'
import type { Weekday, Workout, WorkoutId } from '@lever/domain/model.ts'
import type { Training } from '@lever/core/useTraining.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { ask, type DayItem } from '@/ui'

export const exerciseCount = (n: number) => tn('editor.exercises', n)
/** Umfang eines Workouts: „3 Übungen“, mit Runden-Block „3 Übungen · Max. Runden · 20 min“,
    nur Runden „Max. Runden · 20 min“ (statt „0 Übungen“) */
export function workoutSize(w: Workout): string {
  const circuits = L.circuitsOf(w).map(L.fmtCircuitRule)
  return [...(w.slots.length || !circuits.length ? [exerciseCount(w.slots.length)] : []), ...circuits].join(' · ')
}
export const daysOf = (t: Training, id: WorkoutId) => L.plannedDays(t.ix, id).map(d => L.WEEKDAY_SHORT[d]).join(' · ')

/** Unterzeile eines Workouts (Skill vorn, Schwerpunkt) mit den Zielen aus dem Profil */
export const lineOf = (t: Training, w: Workout) => L.workoutLine(t.ix, w, catalogData(t.ix.catalog).skills, L.profileOf(t.ix, t.state).goals)

/** Tage-Wähler „Im Plan am“: eigene Tage gewählt, fremde mit dem Workout-Namen darunter */
export function dayItems(t: Training, w: Workout): DayItem[] {
  const plan = t.ix.catalog.weekplan
  return L.WEEK_ORDER.map(d => {
    const other = plan[d] && plan[d] !== w.id ? t.ix.workouts.get(plan[d]!)?.name : undefined
    return { id: d, short: L.WEEKDAY_SHORT[d], long: L.WEEKDAY_LONG[d], on: plan[d] === w.id, note: other, taken: !!other, hint: other ? tr('editor.instead', { name: other }) : undefined }
  })
}

/** Tag belegen oder freigeben – einen belegten Tag nicht stillschweigend überschreiben */
export async function setWorkoutDay(t: Training, w: Workout, d: Weekday, on: boolean) {
  const old = on && t.ix.catalog.weekplan[d] && t.ix.catalog.weekplan[d] !== w.id ? t.ix.workouts.get(t.ix.catalog.weekplan[d]!)?.name : undefined
  if (old && !await ask({ title: tr('editor.replaceDayTitle', { day: L.WEEKDAY_LONG[d], old }), message: tr('editor.replaceDayMsg', { old, name: w.name }), ok: tr('editor.replaceDayOk') })) return
  t.editPlan(p => L.withDay(p, d, on ? w.id : undefined))
}

/** Workout löschen (bleibt als gelöscht markiert): mit Rückfrage, das letzte nie. `before` läuft vor dem Löschen (z. B. zurück). */
export async function deleteWorkout(t: Training, w: Workout, before?: () => void) {
  if (L.workoutsInWeekOrder(t.ix).length <= 1) {
    await ask({ title: tr('editor.lastTitle'), message: tr('editor.lastMessage'), ok: tr('editor.ok') })
    return
  }
  if (!await ask({ title: tr('editor.deleteTitle', { name: w.name }), message: tr('editor.deleteMessage'), ok: tr('editor.delete'), destructive: true })) return
  before?.()
  t.editPlan(p => L.withoutWorkout(p, w.id))
}

export const renameWorkout = (w: Workout) => router.push({ pathname: '/workouts/name', params: { id: w.id } })
export const changeDays = (w: Workout) => router.push({ pathname: '/workouts/days', params: { id: w.id } })
