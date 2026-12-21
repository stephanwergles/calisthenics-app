/* „Dein Plan“ – drei Zustände:
   1. Plan steht: Grundlage in einer Zeile, die Woche (Tag · Workout · Fokus · Übungen · Minuten, aufklappbar),
      „Plan übernehmen“, daneben „Angaben ändern“ und „Später“ (ohne Plan weiter).
   2. Angaben fehlen (kein Ziel / keine Tage): was fehlt, „Deine Angaben“ als Liste zum Zurückspringen,
      ein Knopf zum Fehlenden.
   3. Plan passt schon: mit diesen Angaben bleibt die Woche – „Zu Heute“.
   Genutzt als Onboarding-Schritt 5 und als Zustand von /suggestion, wenn es nichts Neues gibt. */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, type Href } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import type { Plan } from '@lever/domain/model.ts'
import { Button, color, font, Icon, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { CardGroup, CheckCircle, QuietLink } from '@/screens/profile/parts'
import { daysList, gearList, gearOf } from '@/screens/profile/shared'

type Step = 'goals' | 'equipment' | 'assessment' | 'days'

export function PlanResult({ onboarding, onDone, onChange, go }: {
  /** Onboarding-Schritt (Eyebrow „Letzter Schritt“) */
  onboarding?: boolean
  /** Schließen (Onboarding beenden bzw. Seite zu); mit `today` danach zu Heute */
  onDone: (today?: boolean) => void
  /** „Angaben ändern“ */
  onChange: () => void
  /** zu einer Angabe springen */
  go: (step: Step) => void
}) {
  const { t, ps } = useApp()
  const data = catalogData(t.ix.catalog)
  const p = L.profileOf(t.ix, t.state)
  const goals = p.goals.map(g => data.skills.find(s => s.id === g)?.name ?? g)
  const eyebrow = onboarding ? <Text variant="eyebrow">{tr('onboarding.lastStep')}</Text> : null
  const head = (title: string, sub?: string, sub2?: string) => (
    <View style={{ gap: 8, marginBottom: 12 }}>
      {eyebrow}
      <Text variant="hero" accessibilityRole="header" style={{ fontFamily: font.display, fontSize: 44, lineHeight: 42 }}>{title}</Text>
      {sub ? <Text variant="body">{sub}</Text> : null}
      {sub2 ? <Text variant="muted">{sub2}</Text> : null}
    </View>
  )

  // 2. Angaben fehlen
  if (!ps.hasGoals) {
    const noGoal = !p.goals.length
    const inputs: { id: Step; title: string; sub: string; done: boolean }[] = [
      { id: 'goals', title: tr('profile.row.goals'), sub: goals.length ? goals.join(', ') : tr('onboarding.plan.missing'), done: goals.length > 0 },
      { id: 'equipment', title: tr('profile.row.equipment'), sub: gearList(gearOf(p)), done: true },
      { id: 'assessment', title: tr('onboarding.welcome.steps.test'), sub: p.assessment ? tr('onboarding.plan.testDone') : tr('onboarding.plan.testSkipped'), done: !!p.assessment },
      { id: 'days', title: tr('profile.row.days'), sub: p.days.length ? `${daysList(p)} · ${p.minutes} min` : tr('onboarding.plan.missing'), done: p.days.length > 0 },
    ]
    return (
      <SheetScreen footer={<>
        <Button variant="primary" icon="arrowRight" iconAfter title={noGoal ? tr('onboarding.plan.pickGoals') : tr('onboarding.plan.pickDays')} onPress={() => go(noGoal ? 'goals' : 'days')} />
        <QuietLink title={tr('onboarding.plan.later')} onPress={() => onDone()} />
      </>}>
        {head(noGoal ? tr('onboarding.plan.noGoal') : tr('onboarding.plan.noDays'), undefined, noGoal ? tr('onboarding.plan.noGoalSub') : tr('onboarding.plan.noDaysSub'))}
        <Text variant="title" accessibilityRole="header">{tr('onboarding.plan.inputs')}</Text>
        <CardGroup>
          {inputs.map(x => (
            <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${x.title}: ${x.sub}`} onPress={() => go(x.id)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
              {x.done
                ? <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color.done, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={13} color={color.onDone} weight="bold" /></View>
                : <CheckCircle on={false} size={24} />}
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant="label">{x.title}</Text>
                <Text variant="small">{x.sub}</Text>
              </View>
              <Icon name="right" size={13} color={color.muted} />
            </Pressable>
          ))}
        </CardGroup>
      </SheetScreen>
    )
  }

  const s = ps.suggestion ?? ps.hidden
  const basis = [goals.length ? tr('onboarding.plan.basis', { goals: L.joinList(goals) }) : null, tn('onboarding.days.count', p.days.length),
    `${p.minutes} min`, gearList(gearOf(p), 3)].filter(Boolean).join(' · ')

  // 1. Plan steht
  if (s) return (
    <SheetScreen footer={<>
      <Text variant="small" style={{ textAlign: 'center' }}>{tr('onboarding.plan.undoHint')}</Text>
      <Button variant="primary" title={tr('onboarding.plan.accept')} onPress={() => { ps.accept(); onDone(true) }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        <QuietLink title={tr('onboarding.plan.change')} onPress={onChange} />
        <QuietLink title={tr('onboarding.plan.later')} onPress={() => { ps.dismiss(); onDone() }} />
      </View>
    </>}>
      {head(tr('onboarding.plan.ready'), basis)}
      {s.warnings.map(w => <Text key={w} variant="small" style={{ color: color.danger }}>{w}</Text>)}
      <Week plan={s.plan} />
    </SheetScreen>
  )

  // 3. passt schon
  return (
    <SheetScreen footer={<>
      <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.plan.toToday')} onPress={() => onDone(true)} />
      <QuietLink title={tr('onboarding.plan.change')} onPress={onChange} />
    </>}>
      {head(tr('onboarding.plan.fits'), basis, tr('onboarding.plan.fitsSub'))}
      {t.plan && <Week plan={t.plan} />}
    </SheetScreen>
  )
}

/** Die Woche als Karte: je Trainingstag Kürzel, Workout, Fokus, Umfang; aufklappbar zu den Übungen */
function Week({ plan }: { plan: Plan }) {
  const { t } = useApp()
  const [open, setOpen] = useState<string | null>(null)
  const days = L.planPreviewWeek(t.ix, t.state, plan, catalogData(t.ix.catalog).skills)
  return (
    <>
      <Text variant="title" accessibilityRole="header" style={{ marginTop: 8 }}>{tr('onboarding.plan.week')}</Text>
      <CardGroup>
        {days.map(d => {
          const on = open === d.day
          return (
            <Pressable key={d.day} accessibilityRole="button" accessibilityState={{ expanded: on }}
              accessibilityLabel={`${L.WEEKDAY_LONG[d.day]}: ${d.name}. ${d.focus}. ${tn('onboarding.plan.exercises', d.exercises.length)}, ${tr('onboarding.plan.about', { n: d.minutes })}`}
              accessibilityHint={tr(on ? 'onboarding.plan.hideDay' : 'onboarding.plan.showDay', { day: L.WEEKDAY_LONG[d.day] })}
              onPress={() => setOpen(on ? null : d.day)}
              style={({ pressed }) => ({ flexDirection: 'row', gap: 16, paddingVertical: 14, paddingLeft: 16, paddingRight: 14, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
              <Text style={{ width: 28, fontFamily: font.display, fontSize: 19, lineHeight: 22, color: color.text, textTransform: 'uppercase' }}>{L.WEEKDAY_SHORT[d.day]}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: font.display, fontSize: 19, lineHeight: 22, color: color.text, textTransform: 'uppercase' }}>{d.name}</Text>
                <Text variant="body" style={{ fontSize: 15 }}>{d.focus}</Text>
                <Text variant="small">{`${tn('onboarding.plan.exercises', d.exercises.length)} · ${tr('onboarding.plan.about', { n: d.minutes })}`}</Text>
                {on && <View style={{ gap: 4, marginTop: 8 }}>
                  {d.exercises.map((e, i) => <Text key={`${e}-${i}`} variant="muted" style={{ fontSize: 15 }}>{e}</Text>)}
                </View>}
              </View>
              <View style={{ alignSelf: 'center' }}><Icon name={on ? 'up' : 'down'} size={13} color={color.muted} /></View>
            </Pressable>
          )
        })}
      </CardGroup>
    </>
  )
}

/** Sprungziele außerhalb des Onboardings (Profil-Seiten bzw. Skills-Tab) */
export const goFromApp = (step: Step) => {
  if (step === 'goals') { router.dismissAll(); router.navigate('/skills'); return }
  router.push((step === 'assessment' ? '/profile/assessment' : step === 'days' ? '/profile/days' : '/profile/equipment') as Href)
}
