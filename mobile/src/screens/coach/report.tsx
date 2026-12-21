/* Auswertung des KI-Coachs: Zusammenfassung, Beobachtungen, Tipps, Skills, was sich im Plan ändert.
   Wartet ein Plan auf Bestätigung, stehen Übernehmen/Nicht übernehmen in der Fußzeile. */
import { View } from 'react-native'
import { router } from 'expo-router'
import type { CoachObservation, CoachReport } from '@lever/domain/model.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn, type Key } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, Card, color, Icon, SheetScreen, Text, type IconName } from '@/ui'
import { DAY_NAME, Notice, Rows, Section } from '@/screens/plan/parts'
import { useGoalToggle } from '@/screens/skills/shared'
import { reportDate } from './card'

const KIND_ICON: Record<CoachObservation, IconName> = { progress: 'up', plateau: 'minus', pain: 'medical', recovery: 'bed', volume: 'dumbbell', note: 'note' }
const CHANGE: Record<string, Key> = { neu: 'plan.suggestion.kind.new', raus: 'plan.suggestion.kind.out', sätze: 'plan.suggestion.kind.sets' }

export function CoachReportPage() {
  const { coach } = useApp()
  const { report, pending } = coach
  const waiting = !!pending && coach.confirm && !coach.blocked
  const settings = <Button variant="ghost" icon="adjust" title={tr('coach.title')} onPress={() => router.push('/profile/coach')} />
  const replan = <Button icon="sync" title={coach.busy ? tr('coach.running') : tr('coach.replan')} busy={coach.busy} onPress={coach.run} />
  return (
    <SheetScreen title={tr('coach.title')} sub={report ? tr('coach.updated', { date: reportDate(report.at) }) : tr('coach.noPlan')}
      footer={waiting ? <>
        <Button variant="primary" size="lg" icon="check" title={tr('coach.accept')} onPress={() => { coach.accept(); router.back() }} />
        <Button title={tr('coach.reject')} onPress={() => { coach.reject(); router.back() }} />
      </> : undefined}>
      {coach.busy && <Notice text={`${tr('coach.running')} ${tr('coach.runningSub')}`} />}
      {coach.error && !coach.busy && <Notice tone="warn" text={`${tr('coach.failed')}: ${coach.error}`} />}
      {pending && coach.blocked && <Notice text={tr(coach.blocked === 'today' ? 'coach.tomorrow' : 'coach.afterSession')} />}
      {report && <Report report={report} />}
      {pending && pending.changes > 0 && (
        <View style={{ gap: 8 }}>
          <Section title={tr('coach.section.changes')} />
          {pending.diff.map(d => {
            const rows = d.changes.filter(c => c.kind !== 'bleibt')
            return rows.length > 0 && (
              <View key={d.day} style={{ gap: 6 }}>
                <Text variant="label">{`${DAY_NAME[d.day]} · ${d.after ?? tr('plan.restDay')}`}</Text>
                <Rows rows={rows.map(c => ({
                  key: `${c.kind}-${c.name}`, title: c.name, icon: c.kind === 'neu' ? 'plus' as const : c.kind === 'raus' ? 'minus' as const : 'adjust' as const,
                  subtitle: [tr(CHANGE[c.kind]), c.detail].filter(Boolean).join(' · '),
                }))} />
              </View>
            )
          })}
        </View>
      )}
      {replan}
      {settings}
      <Text variant="small">{tr('coach.disclaimer')}</Text>
    </SheetScreen>
  )
}

function Report({ report: r }: { report: CoachReport }) {
  const { t } = useApp()
  const { goals, full, toggle } = useGoalToggle(t)
  const { skills } = catalogData(t.ix.catalog)
  return (
    <>
      <Text variant="body" selectable style={{ fontSize: 17, lineHeight: 25 }}>{r.summary}</Text>
      {r.source === 'rules' ? <Notice tone="warn" text={tr('coach.fromRules')} /> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessible>
          <Icon name="checkCircle" size={16} color={color.accent} />
          <Text variant="small">{r.fixed ? tn('coach.checked', r.fixed) : tr('coach.checkedClean')}</Text>
        </View>
      )}

      {r.observations.length > 0 && <>
        <Section title={tr('coach.section.seen')} />
        <Rows rows={r.observations.map((o, i) => ({ key: String(i), icon: KIND_ICON[o.kind], title: tr(`coach.kind.${o.kind}`), subtitle: o.text }))} />
      </>}

      {r.tips.length > 0 && <>
        <Section title={tr('coach.section.tips')} />
        {r.tips.map(x => (
          <Card key={x.title} style={{ gap: 4 }}>
            <Text variant="label" style={{ fontSize: 16.5 }}>{x.title}</Text>
            <Text variant="muted">{x.text}</Text>
          </Card>
        ))}
      </>}

      {r.skills.length > 0 && <>
        <Section title={tr('coach.section.skills')} />
        {r.skills.map(x => {
          const skill = skills.find(s => s.id === x.skill)
          if (!skill) return null
          const isGoal = goals.includes(x.skill)
          return (
            <Card key={x.skill} style={{ gap: 6 }}>
              <Text variant="eyebrow" style={{ fontSize: 11, color: x.when === 'now' ? color.accent : color.muted }}>{tr(`coach.when.${x.when}`)}</Text>
              <Text variant="title">{skill.name}</Text>
              <Text variant="muted">{x.reason}</Text>
              <Button size="sm" variant="outline" icon={isGoal ? 'check' : 'plus'} disabled={isGoal || full}
                title={isGoal ? tr('coach.isGoal') : full ? tr('skills.goalsFull') : tr('coach.addGoal')} onPress={() => toggle(x.skill, true)} />
            </Card>
          )
        })}
      </>}

      {r.warnings.length > 0 && <>
        <Section title={tr('coach.section.open')} />
        {r.warnings.map(w => <Text key={w} variant="small">{w}</Text>)}
      </>}
    </>
  )
}
