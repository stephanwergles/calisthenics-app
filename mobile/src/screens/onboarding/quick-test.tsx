/* Onboarding-Schritt 3 – Kurztest „Was schaffst du schon?“: nur Übungen, die zu Zielen und Ausrüstung
   passen (L.quickTests), Antworten als Bereichs-Pillen ohne Vorauswahl (Wiederholungen 0 · 1–3 · …,
   Halten als Varianten, Pistol als Stufen). Ein Bereich zählt mit seiner unteren Grenze (konservativ)
   und geht in dieselbe Einstufung wie der genaue Test im Profil (placement → withPlacement).
   „Weitere Übungen“ klappt die übrigen machbaren Tests auf, „Deine Startstufen“ zeigt live, womit
   du startest. */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { placement } from '@lever/domain/assessment.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { Button, color, ExerciseStill, font, Icon, radius, RangePills, Segments, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { CardGroup, StepHead } from '@/screens/profile/parts'
import { blurb } from '@/screens/profile/shared'

const ART: Record<string, string> = {
  'pull-ups': 'pull-up', dips: 'dip', 'push-ups': 'push-up', hollow: 'hollow-hold', 'l-sit': 'l-sit-parallettes',
  handstand: 'handstand-wall', pistol: 'pistol-squat', 'leg-raise': 'hanging-leg-raise',
}
const SECTION: Record<L.QuickKind, 'reps' | 'hold' | 'level'> = { reps: 'reps', seconds: 'hold', hold: 'hold', level: 'level' }

export function QuickTestPage({ onNext }: { onNext: () => void }) {
  const { t } = useApp()
  const data = catalogData(t.ix.catalog)
  const A = data.assessment
  const { main, more } = L.quickTests(t.ix, t.state, A.tests, A.rules, data.skills, data.meta)
  // Antworten als Options-ID je Test (keine Vorauswahl)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [open, setOpen] = useState(false)
  const all = [...main, ...more]
  const values = Object.fromEntries(all.flatMap(q => {
    const o = q.options.find(x => x.id === answers[q.id])
    return o ? [[q.id, o.value]] : []
  })) as Record<string, number>
  const changes = L.placementChanges(t.ix, t.state, placement(A, t.ix.catalog, values))
  const answered = Object.keys(values).length
  const shown = open ? all : main

  const next = () => {
    if (answered) {
      if (changes.length) t.setState(st => L.withPlacement(t.ix, st, changes))
      t.setState(st => ({ ...st, profile: { ...L.profileOf(t.ix, st), assessment: { date: t.today, results: values } } }))
    }
    onNext()
  }

  const row = (q: L.QuickTest) => {
    const ex = t.ix.exercises.get(ART[q.id] ?? '') ?? t.ix.progressions.get(q.progressions[0])?.steps.map(s => t.ix.exercises.get(s.exercise)).find(Boolean)
    const how = blurb(`onboarding.test.how.${q.id}`)
    return (
      <View key={q.id} style={{ padding: 14, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {ex ? <ExerciseStill exercise={ex} size={20} style={{ width: 56, height: 56, borderRadius: radius.md }} /> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="label">{q.name}</Text>
            {how ? <Text variant="small">{how}</Text> : null}
          </View>
        </View>
        <RangePills label={q.name} value={answers[q.id] ?? null} columns={q.kind === 'reps' || q.kind === 'seconds' ? 5 : 2}
          onChange={id => setAnswers(a => ({ ...a, [q.id]: id }))} options={q.options.map(o => ({ id: o.id, title: o.title }))} />
      </View>
    )
  }
  const sections = (list: L.QuickTest[]) => (['reps', 'hold', 'level'] as const).map(sec => {
    const qs = list.filter(q => SECTION[q.kind] === sec)
    if (!qs.length) return null
    const note = sec === 'reps' ? tr('onboarding.test.note.reps')
      : sec === 'hold' ? (qs.every(q => q.kind === 'hold') ? tr('onboarding.test.note.hold') : qs.every(q => q.kind === 'seconds') ? tr('onboarding.test.note.seconds') : null)
      : null
    return (
      <View key={sec} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 14 }}>
          <Text variant="title" accessibilityRole="header">{tr(`onboarding.test.section.${sec}`)}</Text>
          {note ? <Text variant="small">{note}</Text> : null}
        </View>
        <CardGroup>{qs.map(row)}</CardGroup>
      </View>
    )
  })

  // Startstufen der beantworteten Tests (Hauptleiter = erste Regel)
  const starts = all.filter(q => q.id in values).flatMap(q => {
    const pid = q.progressions[0]
    const p = t.ix.progressions.get(pid)
    if (!p) return []
    const c = changes.find(x => x.pid === pid)
    const i = c ? c.to : L.currentStep(t.ix, t.state, pid).index
    return [{ id: q.id, name: q.name, i, total: p.steps.length, start: t.ix.exercises.get(p.steps[i]?.exercise)?.name }]
  })

  return (
    <SheetScreen footer={<>
      <Text variant="small" style={{ textAlign: 'center' }}>{answered ? tr('onboarding.test.open') : tr('onboarding.test.none')}</Text>
      {answered
        ? <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.test.next')} onPress={next} />
        : <Button variant="secondary" title={tr('onboarding.test.skip')} onPress={next} />}
    </>}>
      <StepHead eyebrow={tr('onboarding.step', { n: 3 })} title={tr('onboarding.test.title')} sub={tr('onboarding.test.sub')} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="small">{tr('onboarding.test.fitting')}</Text>
        <Text variant="small" style={{ color: color.text, fontFamily: font.bodySemi }} accessibilityLiveRegion="polite">
          {tr('onboarding.test.answered', { n: answered, total: shown.length })}
        </Text>
      </View>
      {sections(main)}
      {more.length > 0 && (
        open ? sections(more) : (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }}
            accessibilityLabel={`${tr('onboarding.test.more')}: ${more.map(q => q.name).join(', ')}`} onPress={() => setOpen(true)}
            style={({ pressed }) => ({ marginTop: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.card, borderCurve: 'continuous',
              borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? '#262626' : color.card })}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label">{tr('onboarding.test.more')}</Text>
              <Text variant="small">{more.map(q => q.name).join(', ')}</Text>
            </View>
            <Icon name="down" size={14} color={color.muted} />
          </Pressable>
        )
      )}
      {starts.length > 0 && (
        <View style={{ gap: 0, marginTop: 14 }}>
          <Text variant="title" accessibilityRole="header" style={{ marginBottom: 6 }}>{tr('onboarding.test.result')}</Text>
          {starts.map(s => (
            <View key={s.id} style={{ paddingVertical: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: color.line }}
              accessible accessibilityLabel={`${s.name}: ${tr('skills.stageOf', { i: s.i + 1, n: s.total })}. ${s.start ? tr('onboarding.test.startsWith', { name: s.start }) : ''}`}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="label">{s.name}</Text>
                <Text style={{ fontFamily: font.display, fontSize: 18, color: color.text, textTransform: 'uppercase' }}>{tr('logic.stage', { i: s.i + 1, n: s.total })}</Text>
              </View>
              <Segments total={s.total} done={s.i} />
              {s.start ? <Text variant="small">{tr('onboarding.test.startsWith', { name: s.start })}</Text> : null}
            </View>
          ))}
          <Text variant="small" style={{ marginTop: 12 }}>{tr('onboarding.test.rule')}</Text>
        </View>
      )}
    </SheetScreen>
  )
}
