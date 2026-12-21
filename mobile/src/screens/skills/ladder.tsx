/* Progressions-Leiter (Modal, auch vom Heute-Screen): eine einzige Leiter als Zeitleiste in der
   gemeinsamen Zustands-Sprache (StepMark). Die aktuelle Stufe ist aufgeklappt: Vorgabe, „0 von 2
   Einheiten“ groß, die beste Einheit getrennt davon (was bis zum Ziel fehlt), Figur neben den
   Technikpunkten und die Freischalt-Regel als Satz. Wechsel stehen bei der jeweiligen Stufe
   („Wieder auf Stufe 1 trainieren“, „Stufe 3 vorziehen“ bzw. „Stufe 3 freischalten“).
   Andere Stufen klappen per Tipp auf (Figur, Vorgabe, Technik). `focus` klappt eine Stufe gleich auf. */
import { useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { platform } from '@lever/core/platform.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, t as tr, tn } from '@lever/core/i18n/index.ts'
import type { Exercise } from '@lever/domain/model.ts'
import { useApp } from '@/state/app'
import { Button, color, ExerciseMedia, font, Icon, radius, Segments, SheetScreen, StepMark, Text, type StepState } from '@/ui'
import { Pic, switchStep } from './shared'

export function Ladder({ pid, focus }: { pid: string; focus?: string }) {
  const { t } = useApp()
  const locale = getLocale()
  const tree = useMemo(() => L.skillTree(t.ix, t.state, t.sessions), [t.ix, t.state, t.sessions, locale])
  // mit Fokus (aus einer Voraussetzung) einmal zur aufgeklappten Stufe scrollen
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const scrolled = useRef(false)
  const toFocus = (y: number) => {
    if (scrolled.current) return
    scrolled.current = true
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y + 60), animated: true }), 250)
  }
  const [open, setOpen] = useState<string | null>(focus ?? null)
  const p = tree.find(x => x.pid === pid)
  if (!p) return <SheetScreen title={tr('skills.notFound')} />

  // Titel: Leiter ohne Skill-Namen („Zugkraft“), darunter „Leiter 1 von 2 · Muscle-up“
  const data = catalogData(t.ix.catalog)
  const skill = data.skills.find(sk => sk.targets.includes(p.pid))
  const full = L.progressionName(t.ix, p.pid)
  const title = skill && full.startsWith(`${skill.name} · `) ? full.slice(skill.name.length + 3) : full
  const targets = skill?.targets.filter(x => t.ix.progressions.has(x)) ?? []
  const pattern = data.meta[p.step.exercise.id]?.pattern
  const block = p.workout ? p.block : skill ? 'skill' : pattern === 'isolation' ? 'accessory' : pattern === 'core' ? 'core' : 'strength'
  const sub = (targets.length > 1 ? tr('skills.ladderOf', { i: targets.indexOf(p.pid) + 1, n: targets.length, skill: skill!.name })
    : [p.region ? L.regionLabel(p.region) : null, L.BLOCK_LABEL[block as keyof typeof L.BLOCK_LABEL], tn('skills.stepsN', p.step.total)].filter(Boolean).join(' · '))
    + (p.paused ? tr('skills.paused') : '')
  const act = (a: 'unlock' | 'force' | 'back') => void switchStep(t, p, a)
  const jump = (id: string) => { platform().signals.haptic('tap'); t.setState(st => ({ ...st, current: { ...st.current, [p.pid]: id } })) }
  const cur = p.step.index
  const status = L.stageStatus(t.sessions, p.step)

  return (
    <SheetScreen title={title} sub={sub} scrollRef={scroll}>
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, padding: 16 }}>
        {p.nodes.map((n, i) => {
          const last = i === p.nodes.length - 1
          const state: StepState = n.state === 'done' ? 'done' : n.state === 'current' ? 'current' : last ? 'goal' : 'locked'
          const isOpen = open === n.exercise.id && state !== 'current'
          return (
            <View key={n.exercise.id} style={{ flexDirection: 'row', gap: 14 }}
              onLayout={n.exercise.id === focus && state !== 'current' ? e => toFocus(e.nativeEvent.layout.y) : undefined}>
              {/* Zeitleiste: Marker, Linie zur nächsten Stufe (Kreideweiß, solange geschafft) */}
              <View style={{ width: 34, alignItems: 'center' }}>
                <View style={{ width: 2, height: 9, backgroundColor: i === 0 ? 'transparent' : i <= cur ? color.done : color.line }} />
                <StepMark state={state} n={i + 1} />
                {!last && <View style={{ width: 2, flex: 1, backgroundColor: i < cur ? color.done : color.line }} />}
              </View>
              <View style={{ flex: 1, paddingBottom: last ? 0 : 16, gap: 10 }}>
                {state === 'current'
                  ? <Current p={p} status={status} />
                  : <>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
                      accessibilityLabel={tr('skills.stepA11y', { i: i + 1, name: n.exercise.name, state: tr(`ui.step.${state}`) })}
                      onPress={() => { platform().signals.haptic('tap'); setOpen(o => (o === n.exercise.id ? null : n.exercise.id)) }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
                      <Pic exercise={n.exercise} size={52} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="title" style={{ fontSize: 19, lineHeight: 21 }}>{n.exercise.name}</Text>
                        {state === 'goal'
                          ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                              <Icon name="flag" size={12} color={color.muted} />
                              <Text variant="small">{tr('skills.goalLine', { target: n.target.label })}</Text>
                            </View>
                          : <Text variant="small">{state === 'done' ? (n.sessions ? tn('skills.done', n.sessions) : tr('skills.skippedByAssessment')) : n.target.label}</Text>}
                      </View>
                      <Icon name={isOpen ? 'collapse' : 'down'} size={13} color={color.muted} />
                    </Pressable>
                    {isOpen && <StageDetail ex={n.exercise} target={n.target.label} />}
                    {/* Wechsel bei der jeweiligen Stufe */}
                    {state === 'done' && (i === cur - 1 || isOpen) && (
                      <Button size="sm" variant="secondary" icon="undo" style={{ alignSelf: 'flex-start' }} title={tr('skills.backToStage', { i: i + 1 })}
                        onPress={() => (i === cur - 1 ? act('back') : jump(n.exercise.id))} />
                    )}
                    {i === cur + 1 && !p.paused && (status.ready
                      ? <Button variant="primary" icon="up" title={tr('skills.unlockNow', { i: i + 1 })} onPress={() => act('unlock')} />
                      : <Button size="sm" variant="secondary" icon="up" style={{ alignSelf: 'flex-start' }} title={tr('skills.pullForward', { i: i + 1 })} onPress={() => act('force')} />)}
                  </>}
              </View>
            </View>
          )
        })}
      </View>
    </SheetScreen>
  )
}

/** aufgeklappte aktuelle Stufe: Vorgabe, „0 von 2 Einheiten“, beste Einheit, Technik mit Figur, Freischalt-Regel */
function Current({ p, status }: { p: L.SkillPath; status: L.StageStatus }) {
  const { t } = useApp()
  const ex = p.step.exercise
  const unit = ex.unit === 'seconds' ? 'seconds' : 'reps'
  const best = L.bestSessionGap(t.sessions, ex, p.step.target, p.step.nextTarget, L.baseLoad(t.ix, t.state, ex.id))
  const rule = p.step.next ? L.unlockRule(ex, p.step.target) : null
  const cues = ex.cues ?? []
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.nowTraining')} · {status.label}</Text>
        <Text variant="display" style={{ fontSize: 26, lineHeight: 27 }}>{ex.name}</Text>
        <Text variant="muted">{p.step.target.label}</Text>
      </View>

      {p.step.next && p.step.target.unlockAt != null && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }} accessible accessibilityLabel={status.detail ?? ''}>
          <Text style={{ fontFamily: font.display, fontSize: 44, lineHeight: 46, color: status.accent ? color.accent : color.text }}>
            {tr('skills.sessionsBig', { done: status.done, n: status.needed })}
          </Text>
          <View style={{ flex: 1, gap: 6 }}>
            <Text variant="small" style={{ color: color.text }}>{tr('skills.sessionsWord')}</Text>
            <Segments total={status.needed} done={status.done} current={false} height={8} gap={6} />
          </View>
        </View>
      )}

      {p.step.next && (
        <View style={{ gap: 8 }}>
          <Text variant="body">{!best ? tr('skills.bestNone') : best.gap > 0 ? tr('skills.bestGap', { amount: L.fmtAmount(best.gap, unit) }) : tr('skills.bestAll')}</Text>
          {best && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }} accessible
              accessibilityLabel={best.sets.map(x => `${x.value}${x.gap ? `, ${L.fmtAmount(x.gap, unit, { signed: true })}` : ''}`).join(' · ')}>
              {best.sets.map((x, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
                  <Text style={{ fontFamily: font.display, fontSize: 22, lineHeight: 24, color: x.gap ? color.muted : color.text }}>
                    {x.value}{x.weightKg ? `+${L.fmtNum(x.weightKg)}` : ''}
                  </Text>
                  {x.gap > 0 && <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.text }}>{`+${x.gap}`}</Text>}
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {cues.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.cuesTitle')}</Text>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <ExerciseMedia exercise={ex} label={ex.name} style={{ width: '45%', height: 190, borderRadius: 16 }} />
            <View style={{ flex: 1, gap: 10 }} accessibilityLabel={tr('skills.cuesLabel')}>
              {cues.map(c => (
                <View key={c} style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color.muted, marginTop: 9 }} />
                  <Text variant="body" style={{ flex: 1, fontSize: 15 }}>{c}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}

      {p.step.next ? (
        <View style={{ gap: 4, paddingTop: 14, borderTopWidth: 1, borderTopColor: color.line }}>
          <Text variant="label" style={{ fontSize: 15 }}>{tr('skills.unlockTitle', { i: p.step.index + 2 })}</Text>
          <Text variant="muted">{rule ?? tr('skills.noCriterionNext', { name: ex.name })}</Text>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: color.line }}>
          <Icon name="trophy" size={18} color={color.done} />
          <Text variant="label" style={{ flex: 1 }}>{tr('skills.topStep')}</Text>
        </View>
      )}
    </View>
  )
}

/** aufgeklappte andere Stufe: Figur, Vorgabe, Kernpunkte, Ausgangsposition und Ausführung */
function StageDetail({ ex, target }: { ex: Exercise; target: string }) {
  return (
    <View style={{ gap: 10 }}>
      <ExerciseMedia exercise={ex} label={ex.name} style={{ height: 190, borderRadius: 16 }} />
      <Text variant="muted">{target}</Text>
      {(ex.cues ?? []).map(c => (
        <View key={c} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color.muted, marginTop: 9 }} />
          <Text variant="body" style={{ flex: 1, fontSize: 15 }}>{c}</Text>
        </View>
      ))}
      {ex.technique.setup ? <View style={{ gap: 2 }}><Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.howSetup')}</Text><Text variant="body">{ex.technique.setup}</Text></View> : null}
      {ex.technique.execution ? <View style={{ gap: 2 }}><Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.howExec')}</Text><Text variant="body">{ex.technique.execution}</Text></View> : null}
    </View>
  )
}
