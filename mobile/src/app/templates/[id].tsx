/* Eine Vorlage (Push-Seite in der Bibliothek): Metazeile, Ausrüstung und Voraussetzung als Prüfzeilen,
   die Woche Tag für Tag (aufklappbar, Übungen auf deiner Stufe), Hinweis auf Trainingstage ohne Pause.
   Unten: was ersetzt wird, eine Warnung zur Belastung und „Plan übernehmen“ – ohne Rückfrage, rückgängig im
   Plan-Tab. Workout-Vorlage = Kopie unter „Meine Workouts“, auf Wunsch gleich für heute.
   Nach dem Übernehmen schließt die Bibliothek (im Onboarding: zurück dorthin). */
import { useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import type { Template, Weekday } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import { toast } from '@lever/core/toast.ts'
import { useApp } from '@/state/app'
import { Button, color, ExerciseStill, font, Icon, radius, SheetScreen, Text } from '@/ui'
import { Notice, useCloseModal } from '@/screens/plan/parts'
import { DayColumn, Head, Line, RowGroup, TargetText } from '@/screens/plan/rows'
import { templateMeta } from '@/screens/plan/templates'

const gearList = (list: string[]) => list.map(e => L.EQUIPMENT_LABEL[e as keyof typeof L.EQUIPMENT_LABEL] ?? e).join(', ')

export default function TemplateScreen() {
  const { t } = useApp()
  const { id } = useLocalSearchParams<{ id: string }>()
  const tpl = catalogData(t.ix.catalog).templates.find(x => x.id === id)
  if (!tpl) return <SheetScreen title={tr('plan.templates.title')} />
  return <TemplatePage tpl={tpl} />
}

/** Prüfzeile: Bezeichnung klein, Wert darunter; erfüllt mit Haken, sonst Warnsymbol (neutral) */
function Fact({ label, text, ok }: { label: string; text: string; ok: boolean }) {
  return (
    <View style={{ gap: 2 }} accessible accessibilityLabel={`${label}: ${text}`}>
      <Text variant="small">{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flexShrink: 1, fontFamily: font.bodySemi, fontSize: 15.5, lineHeight: 21, color: color.text }}>{text}</Text>
        <Icon name={ok ? 'check' : 'warning'} size={13} color={color.text} />
      </View>
    </View>
  )
}

function TemplatePage({ tpl }: { tpl: Template }) {
  const { t, ps } = useApp()
  const close = useCloseModal()
  const [added, setAdded] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const data = catalogData(t.ix.catalog)
  const profile = L.profileOf(t.ix, t.state)
  const plan = useMemo(
    () => (tpl.kind === 'plan' ? L.planFromTemplate(t.ix, t.plan ?? L.planFromCatalog(t.baseCatalog), tpl, profile.days) : null),
    [tpl, t.ix, t.plan, t.baseCatalog, profile.days],
  )
  const gear = tpl.equipment.filter(e => e !== 'floor' && e !== 'wall')
  const missing = L.missingEquipment(tpl, profile.equipment)
  const prereq = tpl.kind === 'plan' ? L.templatePrereq(t.ix, t.state, tpl, data.skills) : null
  const stress = tpl.kind === 'plan' ? L.templateStress(t.ix, t.state, tpl, data.meta) : []
  const daysOf = (wid: string) => (plan ? L.WEEK_ORDER.filter(d => plan.weekplan[d] === `${tpl.id}-${wid}`) : [])
  const exercises = (w: Template['workouts'][number]) => w.slots.filter(s => t.ix.progressions.has(s.progression)).map(s => {
    const step = L.currentStep(t.ix, t.state, s.progression)
    return { pid: s.progression, step, sets: s.sets ?? step.target.sets, skill: s.block === 'skill' }
  })
  // Woche: Trainingstage in Wochenreihenfolge (ein Workout kann an mehreren Tagen liegen)
  const week = plan
    ? L.WEEK_ORDER.flatMap(d => { const w = tpl.workouts.find(x => plan.weekplan[d] === `${tpl.id}-${x.id}`); return w ? [{ key: d, day: d, w }] : [] })
    : tpl.workouts.map(w => ({ key: w.id, day: undefined, w }))
  const pairs = plan ? L.backToBackDays(plan.weekplan) : []
  const replaces = plan ? L.planReplaces(t.ix, plan) : null
  const dayList = (ds: Weekday[]) => L.fmtAnd(ds.map(d => L.WEEKDAY_SHORT[d]))

  const applyPlan = () => {
    if (!plan) return
    ps.apply(plan)
    toast(tr('plan.library.applied', { name: L.templateTitle(tpl.name) }), 'success')
    close()
  }
  const addWorkout = (today: boolean) => {
    const w = L.workoutFromTemplate(t.ix, tpl)
    t.editPlan(p => L.withWorkout(p, w))
    toast(tr('common.toast.workoutAdded'), 'success')
    if (today) { t.chooseWorkout(w.id); close() } else setAdded(w.name)
  }

  return (
    <SheetScreen title={L.templateTitle(tpl.name)} sub={templateMeta(tpl)}
      footer={tpl.kind === 'plan'
        ? <View style={{ gap: 10 }}>
            {replaces && (
              <View style={{ gap: 2 }}>
                <Text variant="label" style={{ fontFamily: font.bodySemi, fontSize: 15 }}>
                  {replaces.names.length
                    ? tr('plan.library.replaces', { names: L.fmtAnd(replaces.names), days: dayList(replaces.days) })
                    : tr('plan.library.replacesNew', { n: replaces.days.length, days: dayList(replaces.days) })}
                </Text>
                {replaces.names.length > 0 && <Text variant="small">{tr('plan.library.undoable')}</Text>}
              </View>
            )}
            {/* Warnung neutral mit Symbol, direkt über der Hauptaktion */}
            {(stress.length > 0 || (prereq?.missing.length ?? 0) > 0) && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: color.card2 }}
                accessibilityRole="alert">
                <Icon name="warning" size={14} color={color.text} />
                <Text variant="small" style={{ flex: 1, color: color.text }}>
                  {[stress.length ? tr('plan.library.stress', { list: L.fmtAnd(stress.map(s => L.TENDON_LABEL[s])) }) : null,
                    prereq?.missing.length ? tr('plan.library.stressPrereq', { list: L.fmtAnd(prereq.missing) }) : null].filter(Boolean).join(' ')}
                </Text>
              </View>
            )}
            <Button variant="primary" icon="check" title={tr('plan.templates.applyPlan')} onPress={applyPlan} />
          </View>
        : <View style={{ gap: 10 }}>
            <Button variant="primary" icon="play" title={tr('plan.templates.trainToday')} onPress={() => addWorkout(true)} />
            <Button variant="secondary" icon="plus" title={tr('plan.templates.addToMine')} onPress={() => addWorkout(false)} />
          </View>}>
      <Text variant="body">{tpl.description}</Text>
      {added && <Notice text={tr('plan.templates.added', { name: added })} />}

      {/* Prüfzeilen: Ausrüstung, Voraussetzung – Haken, wenn erfüllt */}
      <View style={{ gap: 12 }}>
        <Fact label={tr('plan.library.equipmentHead')} ok={!missing.length}
          text={!gear.length ? tr('plan.templates.noGear')
            : missing.length ? tr('plan.library.gearMissing', { list: gearList(gear), missing: gearList(missing) })
            : tr('plan.library.gearAll', { list: gearList(gear) })} />
        {prereq && (
          <Fact label={tr('plan.library.prereq')} ok={!prereq.missing.length}
            text={prereq.names.join(', ')} />
        )}
      </View>

      {/* Woche: je Tag eine aufklappbare Karte (der erste offen), Übungen auf deiner Stufe */}
      <Head title={tpl.kind === 'plan' ? tr('plan.library.weekHead') : tr('plan.templates.exercises')} />
      <View style={{ gap: 10 }}>
        {week.map(({ key, day, w }) => {
          const list = exercises(w)
          const sets = list.reduce((n, x) => n + x.sets, 0)
          const isOpen = tpl.kind === 'workout' || (open ?? week[0]?.key) === key
          const dayName = day ? L.WEEKDAY_LONG[day] : w.name
          return (
            <RowGroup key={key} inset={16}>
              {tpl.kind === 'plan' && (
                <Line display title={w.name} subtitle={tr('plan.library.daySize', { exercises: tn('editor.exercises', list.length), sets: tn('plan.library.sets', sets) })}
                  accessory={isOpen ? 'up' : 'down'} label={`${dayName}: ${w.name}, ${isOpen ? tr('plan.library.collapse', { day: dayName }) : tr('plan.library.expand', { day: dayName })}`}
                  leading={day ? <DayColumn text={L.WEEKDAY_SHORT[day]} /> : undefined}
                  onPress={() => { platform().signals.haptic('tap'); setOpen(isOpen ? '' : key) }} />
              )}
              {isOpen && list.map(x => {
                const target = L.targetParts(x.step.target, x.step.exercise, x.sets)
                return (
                  <Pressable key={x.pid} accessibilityRole="button"
                    accessibilityLabel={[x.skill ? tr('plan.library.skill') : null, x.step.exercise.name, x.step.total > 1 ? tr('editor.stage', { stage: x.step.index + 1, total: x.step.total }) : null, `${target.main} ${target.unit}`].filter(Boolean).join(', ')}
                    onPress={() => router.push({ pathname: '/progression/[pid]', params: { pid: x.pid } })}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8,
                      paddingLeft: 16, paddingRight: 16, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
                    <ExerciseStill exercise={x.step.exercise} size={18} style={{ width: 44, height: 44, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: color.card2 }} />
                    <View style={{ flex: 1, gap: 2 }}>
                      {x.skill && <Text variant="eyebrow" style={{ fontSize: 10.5 }}>{tr('plan.library.skill')}</Text>}
                      <Text style={{ fontFamily: font.bodySemi, fontSize: 15, lineHeight: 19, color: color.text }}>{x.step.exercise.name}</Text>
                      {x.step.total > 1 && <Text variant="small">{tr('editor.stage', { stage: x.step.index + 1, total: x.step.total })}</Text>}
                    </View>
                    <TargetText {...target} />
                  </Pressable>
                )
              })}
            </RowGroup>
          )
        })}
      </View>

      {/* Trainingstage ohne Pause dazwischen: Hinweis mit Weg zu den Trainingstagen */}
      {pairs.length > 0 && (
        <Line title={pairs.map(([a, b]) => tr('plan.library.backToBack', { a: L.WEEKDAY_SHORT[a], b: L.WEEKDAY_SHORT[b] })).join(' · ')}
          subtitle={tr('plan.library.changeDays')} onPress={() => router.push('/profile/days')} />
      )}
    </SheetScreen>
  )
}
