/* Skill-Seite (Push im Skills-Tab). Zwei Zustände:
   – als Ziel gewählt: Bild klein oben („Das Ziel“), antippbare Stand-Karte („Stufe 2 von 3 · Aktuell: …“,
     „Aktuelle Stufe ansehen · Nächstes Mal: So“), die Leitern in der gemeinsamen Stufen-Sprache mit
     „0 von 2 Einheiten“, das gemeinsame Ziel als eigene Zeile darunter, Voraussetzungen, Ergänzung.
   – noch kein Ziel: größeres Bild, „Vorher sinnvoll: …“, „Als Ziel wählen“ (56 pt) mit Folge-Satz,
     „Dein Stand“ ohne Fläche, die Stufen mit „Dein Einstieg“ und Ziel rechts groß.
   Seltene Aktionen (Ziel entfernen, Als erreicht markieren / Kann ich schon) stehen im ⋯-Menü. */
import { Fragment, useMemo } from 'react'
import { Pressable, View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, t as tr, tn } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import type { Exercise, Skill, Target } from '@lever/domain/model.ts'
import { useApp } from '@/state/app'
import { ask, Button, color, ExerciseMedia, font, hasClip, hasStill, Icon, radius, SectionTitle, Segments, SheetScreen, StepMark, Text, type StepState } from '@/ui'
import { blurb } from '@/screens/profile/shared'
import { Group, MoreMenu, Pic, useGoalToggle } from './shared'
import { openLadder, ProgressionRow } from './rows'

type Mode = 'goal' | 'explore'

export function SkillPage({ id }: { id: string }) {
  const { t } = useApp()
  const locale = getLocale()
  const data = catalogData(t.ix.catalog)
  const card = useMemo(() => L.skillOverview(t.ix, t.state, t.sessions, data.skills, data.meta).find(c => c.skill.id === id),
    [t.ix, t.state, t.sessions, data, id, locale])
  const { full, toggle } = useGoalToggle(t)
  if (!card) return <SheetScreen title={tr('skills.notFound')} />

  const sk = card.skill
  const mode: Mode = card.goal ? 'goal' : 'explore'
  const has = (pid: string) => t.ix.progressions.has(pid)
  const preIds = new Set(sk.prerequisites.map(p => p.progression))
  const ladders = sk.targets.filter(has).map(pid => ({ pid, label: ladderLabel(t, sk, pid), step: L.currentStep(t.ix, t.state, pid) }))
  // gemeinsames Ziel mehrerer Leitern (Muscle-up an der Stange) steht einmal darunter statt in jeder Leiter
  // (die Übung des Skills selbst bzw. das gleiche Ende aller Leitern); die anderen Leitern enden davor gesperrt
  const lastIds = ladders.map(x => t.ix.progressions.get(x.pid)!.steps.at(-1)!.exercise)
  const ownId = t.ix.exercises.has(sk.id) ? sk.id : L.skillShowcase(t.ix, sk)?.id
  const sharedGoal = ladders.length < 2 ? null : lastIds.find(x => x === ownId) ?? (lastIds.every(x => x === lastIds[0]) ? lastIds[0] : null)
  const goalLadder = ladders[Math.max(0, lastIds.indexOf(sharedGoal ?? ''))]
  const support = sk.support.filter(pid => has(pid) && !preIds.has(pid)).map(pid => ({ pid, step: L.currentStep(t.ix, t.state, pid) }))
  const prereqs = sk.prerequisites.filter(x => has(x.progression)).map(x => {
    const steps = t.ix.progressions.get(x.progression)!.steps
    const now = L.currentStep(t.ix, t.state, x.progression)
    const need = steps[Math.min(x.minStep, steps.length - 1)].exercise
    return { pid: x.progression, need, name: t.ix.exercises.get(need)?.name ?? x.progression, done: now.index >= x.minStep, now }
  })
  const openPre = prereqs.filter(x => !x.done)
  const blocked = full && !card.goal
  const showcase = L.skillShowcase(t.ix, sk, hasClip) ?? L.skillShowcase(t.ix, sk, hasStill)
  // Stand = die am wenigsten weit fortgeschrittene Ziel-Leiter
  const lead = ladders.find(x => x.pid === card.lead) ?? ladders[0]
  const status = lead ? L.stageStatus(t.sessions, lead.step) : undefined
  const standTitle = card.reached ? tr('skills.reachedTitle') : lead ? tr('skills.stageOf', { i: lead.step.index + 1, n: lead.step.total }) : ''

  const markReached = async () => {
    const ok = await ask({
      title: tr('skills.canDoTitle', { name: sk.name }),
      message: tr('skills.canDoMessage', { list: ladders.map(x => L.progressionName(t.ix, x.pid)).join(', ') }),
      ok: tr('skills.canDoOk'),
    })
    if (!ok) return
    platform().signals.haptic('success')
    t.setState(st => L.withSkillReached(t.ix, st, sk))
  }
  const menu = [
    ...(card.goal ? [{ title: tr('skills.removeGoal'), icon: 'minus' as const, onPress: () => toggle(sk.id, false) }] : []),
    ...(!card.reached ? [{ title: card.goal ? tr('skills.canDoOk') : tr('skills.canDo'), icon: 'checkCircle' as const, onPress: () => void markReached() }] : []),
  ]
  const region = lead && t.ix.progressions.get(lead.pid)?.region
  const meta = [region ? L.regionLabel(region) : null, lead ? tn('skills.stepsN', lead.step.total) : null,
    L.exerciseEquipment(data.meta, showcase?.id) || null].filter(Boolean).join(' · ')

  return (
    <>
      <MoreMenu items={menu} label={tr('skills.more')} />
      <SheetScreen>
        <View style={{ gap: 4 }}>
          <Text variant="display" accessibilityRole="header">{sk.name}</Text>
          {blurb(`profile.goals.blurb.${sk.id}`) ? <Text variant="muted">{blurb(`profile.goals.blurb.${sk.id}`)}</Text> : null}
          {mode === 'explore' && meta ? <Text variant="small">{meta}</Text> : null}
        </View>

        {/* das Ziel als Figur – mit Ziel klein, ohne Ziel größer mit Unterschrift */}
        {showcase && (
          <View style={{ gap: 8 }}>
            <View>
              <ExerciseMedia exercise={showcase} label={tr('skills.showcase', { name: showcase.name })} style={{ height: mode === 'goal' ? 180 : 240 }} />
              {mode === 'goal' && <Text variant="eyebrow" pointerEvents="none" style={{ position: 'absolute', left: 16, bottom: 14, fontSize: 11 }}>{tr('skills.theGoal')}</Text>}
            </View>
            {mode === 'explore' && <Text variant="small" style={{ textAlign: 'center' }}>{tr('skills.theGoalName', { name: showcase.name })}</Text>}
          </View>
        )}

        {mode === 'goal' ? (
          // Stand-Karte: antippbar → aktuelle Stufe (Leiter)
          lead && (
            <Pressable accessibilityRole="button" onPress={() => openLadder(lead.pid)}
              accessibilityLabel={[`${tr('skills.yourStand')}${tr('skills.yourGoal')}`, standTitle, card.reached ? null : tr('skills.nowAt', { name: lead.step.exercise.name }), tr('skills.viewCurrent')].filter(Boolean).join(', ')}
              style={({ pressed }) => ({ borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.card2 : color.card, overflow: 'hidden' })}>
              <View style={{ padding: 16, gap: 3 }}>
                <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.yourStand')}{tr('skills.yourGoal')}</Text>
                <Text variant="title" style={{ fontSize: 24, lineHeight: 26 }}>{standTitle}</Text>
                {!card.reached && <Text variant="muted">{tr('skills.nowAt', { name: lead.step.exercise.name })}</Text>}
                <Segments total={lead.step.total} done={card.reached ? lead.step.total : lead.step.index} current={!card.reached} height={6} style={{ marginTop: 12 }} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: color.line }}>
                <Text variant="label" style={{ flex: 1, fontSize: 15 }}>{tr('skills.viewCurrent')}</Text>
                <NextTime pid={lead.pid} />
                <Icon name="right" size={13} color={color.muted} />
              </View>
            </Pressable>
          )
        ) : (
          <View style={{ gap: 10 }}>
            {openPre.length > 0 && (
              <Text variant="muted" style={{ textAlign: 'center' }}>
                {tr('skills.prereqBefore')} <Text style={{ fontFamily: font.bodySemi, color: color.text }}>{openPre.map(x => x.name).join(', ')}</Text>
              </Text>
            )}
            {blocked && <Text variant="muted" style={{ textAlign: 'center' }}>{tr('skills.goalsFull')}</Text>}
            <Button variant="primary" icon="target" disabled={blocked} title={tr('skills.setGoal')} onPress={() => toggle(sk.id, true)} />
            <Text variant="small" style={{ textAlign: 'center', paddingHorizontal: 24 }}>{tr('skills.goalFollows')}</Text>
            {/* Stand ohne Fläche: reine Information */}
            {lead && (
              <View style={{ gap: 6, marginTop: 20 }} accessible accessibilityLabel={[tr('skills.yourStand'), standTitle, lead.step.exercise.name].join(', ')}>
                <Text variant="eyebrow" style={{ fontSize: 11 }}>{tr('skills.yourStand')}</Text>
                <Text variant="title" style={{ fontSize: 24, lineHeight: 26 }}>{card.reached ? standTitle : status?.label}</Text>
                <Segments total={lead.step.total} done={card.reached ? lead.step.total : lead.step.index} current={!card.reached} height={5} style={{ marginVertical: 6 }} />
                <Text variant="label">{lead.step.exercise.name}</Text>
                {lead.step.index > 0 && !trainedOn(t.sessions, t.ix.progressions.get(lead.pid)!.steps.map(s => s.exercise)) && <Text variant="small">{tr('skills.fromAssessment')}</Text>}
              </View>
            )}
          </View>
        )}

        {/* Voraussetzungen: ohne Ziel vor den Stufen (macht den Einstieg leichter), mit Ziel danach (was noch bremst) */}
        {mode === 'explore' && prereqBlock()}
        {/* So lernst du ihn */}
        {pathBlock()}
        {mode === 'goal' && prereqBlock()}
        {/* Ergänzend trainieren */}
        {supportBlock()}
      </SheetScreen>
    </>
  )

  // Abschnitte als (hochgezogene) Funktionen – ihre Reihenfolge hängt vom Zustand ab
  function prereqBlock() {
    return prereqs.length > 0 && <>
          <View style={{ gap: 4, marginTop: 16 }}>
            <SectionTitle title={tr('skills.prerequisites')} style={{ marginTop: 0, marginBottom: 0 }} />
            <Text variant="muted">{!openPre.length ? tr('skills.prereqAllMet') : mode === 'goal' ? tr('skills.prereqBrakes') : tr('skills.prereqEasier')}</Text>
          </View>
          <Group inset={58}>
            {prereqs.map(x => (
              <Pressable key={x.pid} accessibilityRole="button"
                accessibilityLabel={`${tr(x.done ? 'skills.prereqDone' : 'skills.prereqMissing', { name: x.name })}, ${tr('ui.stage', { i: x.now.index + 1, n: x.now.total })}, ${x.now.exercise.name}`}
                onPress={() => openLadder(x.pid, x.need)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 16, paddingRight: 12, minHeight: 64, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
                <View style={{ width: 30, alignItems: 'center' }}>
                  {x.done ? <StepMark state="done" size={24} />
                    : <Segments total={x.now.total} done={x.now.index} current={false} height={10} gap={2} style={{ width: 30 }} />}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="label">{x.name}</Text>
                  <Text variant="small">{`${tr('logic.stage', { i: x.now.index + 1, n: x.now.total })} · ${x.now.exercise.name}`}</Text>
                </View>
                <Icon name="right" size={13} color={color.muted} />
              </Pressable>
            ))}
          </Group>
    </>
  }
  function pathBlock() {
    return <>
        <View style={{ gap: 4, marginTop: 16 }}>
          <SectionTitle title={tr('skills.path')} style={{ marginTop: 0, marginBottom: 0 }} />
          <Text variant="muted">{mode === 'explore' && lead ? tr('skills.pathEntry', { i: lead.step.index + 1 })
            : ladders.length > 1 ? tr('skills.laddersParallel', { n: ladders.length }) : tr('skills.pathSingle')}</Text>
        </View>
        {ladders.map(x => <Steps key={x.pid} pid={x.pid} label={x.label} current={x.step.index} mode={mode} sharedGoal={sharedGoal} />)}
        {sharedGoal && (() => {
          const ex = t.ix.exercises.get(sharedGoal)
          const tgt = t.ix.progressions.get(goalLadder.pid)!.steps.at(-1)!.target
          return ex ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${tr('skills.stepGoal')}: ${ex.name}, ${tgt.label}`} onPress={() => openLadder(goalLadder.pid, ex.id)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingLeft: 16, paddingRight: 12, borderRadius: radius.card, borderCurve: 'continuous',
                borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.card2 : color.card })}>
              <StepMark state="goal" />
              <Pic exercise={ex} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="eyebrow" style={{ fontSize: 11 }}>{mode === 'goal' ? tr('skills.stepGoal') : tr('skills.stepFinal')}</Text>
                <Text variant="label">{ex.name}</Text>
                <Text variant="small">{tgt.label}</Text>
              </View>
              <Icon name="right" size={13} color={color.muted} />
            </Pressable>
          ) : null
        })()}
    </>
  }
  function supportBlock() {
    return support.length > 0 && <>
          <View style={{ gap: 4, marginTop: 16 }}>
            <SectionTitle title={tr('skills.supportedBy')} style={{ marginTop: 0, marginBottom: 0 }} />
            <Text variant="muted">{mode === 'goal' ? tr('skills.supportGoal') : tr('skills.supportNoGoal')}</Text>
          </View>
          <Group inset={82}>
            {support.map(x => {
              const days = L.progressionDays(t.ix, x.pid).map(d => L.WEEKDAY_SHORT[d]).join(', ')
              const stage = tr('logic.stage', { i: x.step.index + 1, n: x.step.total })
              const sub = mode === 'goal'
                ? [stage, days ? tr('skills.inPlanOn', { days }) : null].filter(Boolean).join(' · ')
                : [L.progressionName(t.ix, x.pid), stage].join(' · ')
              return <ProgressionRow key={x.pid} pid={x.pid} name={x.step.exercise.name} sub={sub} exercise={x.step.exercise} />
            })}
          </Group>
    </>
  }
}

/** „Nächstes Mal: So“ – nächster Plantag der Leiter (fehlt, wenn sie in keinem geplanten Workout steht) */
function NextTime({ pid }: { pid: string }) {
  const { t } = useApp()
  const next = L.nextProgressionDay(t.ix, pid, t.today)
  if (!next) return null
  return <Text variant="small">{tr('skills.nextTime', { day: next.today ? tr('skills.today') : L.WEEKDAY_SHORT[next.weekday] })}</Text>
}

/** schon einmal eine Stufe dieser Leiter trainiert? (sonst stammt der Stand aus der Einstufung) */
const trainedOn = (sessions: { sets: { exercise: string }[] }[], ids: string[]) => sessions.some(s => s.sets.some(x => ids.includes(x.exercise)))

/** Name einer Ziel-Leiter ohne den Skill-Namen davor („Muscle-up · Zugkraft“ → „Zugkraft“);
    heißt sie wie der Skill selbst, braucht sie keine eigene Überschrift */
function ladderLabel(t: ReturnType<typeof useApp>['t'], sk: Skill, pid: string): string | undefined {
  const name = L.progressionName(t.ix, pid)
  if (name === sk.name) return undefined
  return name.startsWith(`${sk.name} · `) ? name.slice(sk.name.length + 3) : name
}

/** „Ziel: alle Sätze 5 Wdh.“ bzw. „Weiter, wenn du 2× alle Sätze 10 s hältst“ */
const unlockValue = (ex: Exercise, target: Target) => target.unlockAt == null ? null : L.fmtAmount(target.unlockAt, ex.unit === 'seconds' ? 'seconds' : 'reps')

/** Stufen einer Leiter als Zeilen in der gemeinsamen Zustands-Sprache. Kopf (bei mehreren Leitern):
    Name der Leiter + „Stufe 2/3 ›“. Die aktuelle Stufe ist hervorgehoben und zeigt, was bis zur
    nächsten fehlt. Tippen öffnet die Leiter an dieser Stufe. */
function Steps({ pid, label, current, mode, sharedGoal }: { pid: string; label?: string; current: number; mode: Mode; sharedGoal: string | null }) {
  const { t } = useApp()
  const all = t.ix.progressions.get(pid)!.steps.map(s => ({ ex: t.ix.exercises.get(s.exercise) as Exercise, target: s.target }))
  const steps = sharedGoal && all.at(-1)?.ex.id === sharedGoal ? all.slice(0, -1) : all
  const step = L.currentStep(t.ix, t.state, pid)
  const status = L.stageStatus(t.sessions, step)
  return (
    <View style={{ borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, backgroundColor: color.card, overflow: 'hidden' }}>
      {label && (
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${status.label}`} onPress={() => openLadder(pid)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingLeft: 16, paddingRight: 12, minHeight: 56, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
          <Text variant="title" style={{ flex: 1, fontSize: 20 }}>{label}</Text>
          <Text variant="small">{status.label}</Text>
          <Icon name="right" size={13} color={color.muted} />
        </Pressable>
      )}
      {steps.map((s, i) => {
        const isLast = i === all.length - 1
        const state: StepState = i < current ? 'done' : i === current ? 'current' : isLast && !sharedGoal ? 'goal' : mode === 'goal' ? 'locked' : 'open'
        const now = state === 'current'
        const eyebrow = now ? (mode === 'goal' ? tr('skills.stepNow') : tr('skills.stepEntry')) : state === 'goal' ? (mode === 'goal' ? tr('skills.stepGoal') : tr('skills.stepFinal')) : null
        const value = unlockValue(s.ex, s.target)
        const dim = state === 'locked' || state === 'open'
        return (
          <Fragment key={s.ex.id}>
            {(i > 0 || label) && <View style={{ height: 1, backgroundColor: color.line, }} />}
            <Pressable accessibilityRole="button" onPress={() => openLadder(pid, s.ex.id)}
              accessibilityLabel={[tr('ui.stepN', { n: i + 1 }), eyebrow, s.ex.name, s.target.label, now && mode === 'goal' ? status.detail : null].filter(Boolean).join(', ')}
              style={({ pressed }) => ({ paddingVertical: 12, paddingLeft: 16, paddingRight: 12, gap: 10,
                backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : now ? color.accentDim : 'transparent' })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 }}>
                <StepMark state={state} n={i + 1} />
                <Pic exercise={s.ex} dim={state === 'locked'} />
                <View style={{ flex: 1, gap: 2 }}>
                  {eyebrow && <Text variant="eyebrow" style={{ fontSize: 11, color: now && mode === 'goal' ? color.text : color.muted }}>{eyebrow}</Text>}
                  <Text variant="label" style={{ color: dim ? color.muted : color.text }}>{s.ex.name}</Text>
                  {mode === 'goal' && <Text variant="small">{s.target.label}</Text>}
                </View>
                {mode === 'explore' && (
                  <Text style={{ fontFamily: font.display, fontSize: 20, lineHeight: 22, color: dim ? color.muted : color.text, maxWidth: 96, textAlign: 'right' }}>{s.target.label}</Text>
                )}
                <Icon name="right" size={13} color={color.muted} />
              </View>
              {now && mode === 'goal' && status.detail && (
                <View style={{ paddingLeft: 48, gap: 8 }}>
                  <Segments total={status.needed} done={status.done} current={false} height={6} gap={6} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: status.accent ? color.accent : color.text }}>{status.detail}</Text>
                    {value && <Text style={{ fontFamily: font.bodySemi, fontSize: 13, color: color.text }}>{tr('skills.goalAll', { value })}</Text>}
                  </View>
                </View>
              )}
              {now && mode === 'explore' && value && (
                <Text variant="small" style={{ color: color.text, paddingLeft: 48 }}>
                  {tr(s.ex.unit === 'seconds' ? 'skills.entryNextHold' : 'skills.entryNextReps', { value })}
                </Text>
              )}
            </Pressable>
          </Fragment>
        )
      })}
    </View>
  )
}
