/* Skills-Tab: deine Ziele (Stufen-Segmente + nächster Schritt), Vorschläge mit Stand und Grund,
   darunter angeheftete Filter-Pillen nach Körperregion für „Alle Skills“ und „Grundlagen“ – beide
   Listen gekürzt mit „Alle n anzeigen“. Suche: Treffer nach Skills und Übungen gruppiert.
   (Web: src/client/components/SkillsView.tsx – SkillsView, Goals) */
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, t as tr, tn } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import type { Skill } from '@lever/domain/model.ts'
import { useApp } from '@/state/app'
import { TabHeader } from '@/navigation'
import { color, EmptyLine, font, GUTTER, hasStill, Icon, SectionTitle, space, TAP, Text } from '@/ui'
import { blurb } from '@/screens/profile/shared'
import { FilterPills, Group, Pic, useGoalToggle } from './shared'
import { GoalCard, ProgressionRow, SkillRow } from './rows'

type Filter = 'all' | 'pull' | 'push' | 'core' | 'legs'
const FILTERS: Filter[] = ['all', 'pull', 'push', 'core', 'legs']
/** so viele Zeilen je Liste, bevor „Alle n anzeigen“ kommt */
const SHORT = 6
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss')

export function SkillsTab() {
  const { t } = useApp()
  const locale = getLocale()
  const data = catalogData(t.ix.catalog)
  const tree = useMemo(() => L.skillTree(t.ix, t.state, t.sessions), [t.ix, t.state, t.sessions, locale])
  const cards = useMemo(() => L.skillOverview(t.ix, t.state, t.sessions, data.skills, data.meta), [t.ix, t.state, t.sessions, data, locale])
  const list = useMemo(() => L.skillListOrder(cards), [cards])
  const { full, toggle } = useGoalToggle(t)
  const [filter, setFilter] = useState<Filter>('all')
  const [allSkills, setAllSkills] = useState(false)
  const [allBasics, setAllBasics] = useState(false)
  const shown = list.filter(c => filter === 'all' || c.region === filter)
  const inSkill = new Set(data.skills.flatMap(sk => [...sk.targets, ...sk.support]))
  const basics = tree.filter(p => !inSkill.has(p.pid) && (filter === 'all' || p.region === filter))
  const syncError = !!t.sync.account && t.sync.phase === 'error'
  const still = (sk: Skill) => L.skillShowcase(t.ix, sk, hasStill)
  const stageOf = (c: L.SkillCard) => {
    const step = c.lead ? L.currentStep(t.ix, t.state, c.lead) : null
    return step ? { stage: step.index + 1, total: step.total } : null
  }
  // Suche: Skills nach Name, dann alle Leitern und ihre Stufen – auch Übungen, die nur als Ergänzung in Skills stecken
  const [query, setQuery] = useState('')
  const q = norm(query.trim())
  const hits = useMemo(() => L.searchLadders(t.ix, t.state, query), [t.ix, t.state, query])
  const skillHits = q ? list.filter(c => norm(c.skill.name).includes(q)) : []

  const skillRow = (c: L.SkillCard) => <SkillRow key={c.skill.id} card={c} full={full} still={still(c.skill)} stage={stageOf(c)} onToggleGoal={on => toggle(c.skill.id, on)} />

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag"
        stickyHeaderIndices={q ? undefined : [2]}
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 40 }}>
        {q ? (
          <View style={{ gap: space.md }}>
            {skillHits.length > 0 && <>
              <SectionTitle title={tr('skills.searchSkills')} style={{ marginBottom: 0 }} />
              <Group inset={82}>{skillHits.map(skillRow)}</Group>
            </>}
            {hits.length > 0 && <>
              <SectionTitle title={tr('skills.searchExercises')} style={{ marginBottom: 0 }} />
              <Group inset={82}>{hits.map(h => <ProgressionRow key={`${h.pid}-${h.exercise.id}`} pid={h.pid} step={h.exercise.id} exercise={h.exercise}
                name={h.exercise.name} sub={`${L.progressionName(t.ix, h.pid)}${h.current ? tr('skills.searchCurrent') : ''}`} stage={{ stage: h.index + 1, total: h.total }} />)}</Group>
            </>}
            {!skillHits.length && !hits.length && <Text variant="muted" style={{ marginTop: space.lg }}>{tr('skills.searchEmpty', { q: query.trim() })}</Text>}
          </View>
        ) : null}
        {!q && <Goals />}
        {!q && <Ideas />}
        {!q && (
          <View style={{ marginTop: 24, marginHorizontal: -GUTTER, paddingHorizontal: GUTTER, backgroundColor: color.bg }}>
            <FilterPills label={tr('skills.region')} value={filter} onChange={setFilter}
              options={FILTERS.map(id => ({ id, title: id === 'all' ? tr('skills.all') : L.regionLabel(id) }))} />
          </View>
        )}
        {!q && (
          <View style={{ gap: 12 }}>
            <Heading title={tr('skills.allSkills')} count={shown.length} />
            <Group inset={82}>
              {(allSkills ? shown : shown.slice(0, SHORT)).map(skillRow)}
              {shown.length > SHORT && <MoreRow open={allSkills} n={shown.length} onPress={() => setAllSkills(o => !o)} />}
            </Group>
          </View>
        )}
        {!q && basics.length > 0 && (
          <View style={{ gap: 4, marginTop: 32 }}>
            <Heading title={tr('skills.basics')} count={basics.length} />
            <Text variant="muted" style={{ marginBottom: 8 }}>{tr('skills.basicsHint')}</Text>
            <Group>
              {(allBasics ? basics : basics.slice(0, SHORT)).map(p => {
                const name = L.progressionName(t.ix, p.pid)
                return <ProgressionRow key={p.pid} pid={p.pid} name={name} sub={p.step.exercise.name !== name ? p.step.exercise.name : undefined}
                  stage={{ stage: p.step.index + 1, total: p.step.total }} />
              })}
              {basics.length > SHORT && <MoreRow open={allBasics} n={basics.length} onPress={() => setAllBasics(o => !o)} />}
            </Group>
          </View>
        )}
      </ScrollView>
      <TabHeader title={tr('skills.title')} syncError={syncError} search={{ placeholder: tr('skills.searchPlaceholder'), onChange: setQuery }} />
    </>
  )
}

/** Abschnittsüberschrift mit Anzahl („Alle Skills 26“) */
function Heading({ title, count }: { title: string; count: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.md }} accessible accessibilityRole="header" accessibilityLabel={`${title}, ${count}`}>
      <Text variant="title">{title}</Text>
      <Text style={{ fontFamily: font.display, fontSize: 20, lineHeight: 23, color: color.muted }}>{count}</Text>
    </View>
  )
}

/** letzte Zeile einer gekürzten Liste: „Alle 26 anzeigen“ bzw. „Weniger anzeigen“ */
function MoreRow({ open, n, onPress }: { open: boolean; n: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { platform().signals.haptic('tap'); onPress() }}
      style={({ pressed }) => ({ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
      <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.text }}>{open ? tr('skills.showLess') : tr('skills.showAll', { n })}</Text>
      <Icon name={open ? 'collapse' : 'down'} size={13} color={color.text} />
    </Pressable>
  )
}

/** Ziele (bis zu fünf Skills) als Karten mit Stufen-Segmenten und dem nächsten Schritt */
function Goals() {
  const { t } = useApp()
  const { goals: ids, toggle } = useGoalToggle(t)
  const { skills } = catalogData(t.ix.catalog)
  const goals = ids.flatMap(id => {
    const skill = skills.find(s => s.id === id)
    return skill ? [{ skill, p: L.goalProgress(t.ix, t.state, t.sessions, skill) }] : []
  })
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle title={tr('skills.yourGoals')} style={{ marginTop: space.md, marginBottom: 4 }} />
      {goals.length ? goals.map(({ skill, p }) => (
        <GoalCard key={skill.id} id={skill.id} name={skill.name} still={L.skillShowcase(t.ix, skill, hasStill)} current={p.current}
          reached={p.share >= 1} onRemove={() => toggle(skill.id, false)}
          status={p.pid ? L.stageStatus(t.sessions, L.currentStep(t.ix, t.state, p.pid)) : undefined} />
      )) : <EmptyLine text={tr('skills.goalsEmpty')} />}
    </View>
  )
}

interface Idea { skill: string; name: string; reason: string }

/** Vorschläge: Stand und Abstand („Stufe 2 von 3 · noch eine Stufe“) plus ein Grund; rechts die Pille „Ziel“.
    Nach dem Tippen bleibt die Zeile mit „… ist jetzt ein Ziel · Rückgängig“ stehen. */
function Ideas() {
  const { t, coach } = useApp()
  const { goals: ids, full, toggle } = useGoalToggle(t)
  const { skills, meta } = catalogData(t.ix.catalog)
  const [added, setAdded] = useState<Idea[]>([])
  // Empfehlungen des Coachs (aus Einheiten und Notizen) gehen vor denen aus den Stufen
  const fromCoach = (coach.on ? coach.report?.skills ?? [] : []).flatMap(x => {
    const skill = skills.find(s => s.id === x.skill)
    return skill && !ids.includes(x.skill) ? [{ skill: x.skill, name: skill.name, reason: x.reason }] : []
  })
  const ideas: Idea[] = fromCoach.length ? fromCoach
    : L.goalIdeas(t.ix, t.state, skills, meta).map(x => ({ skill: x.skill, name: x.name,
      reason: L.ideaReason(t.ix, t.state, skills, x.skill, meta) ?? blurb(`profile.goals.blurb.${x.skill}`) ?? x.reason }))
  const rows = [...added.filter(a => ids.includes(a.skill)), ...ideas.filter(x => !added.some(a => a.skill === x.skill))]
  if (!rows.length) return null
  return (
    <View style={{ gap: 4, marginTop: 32 }}>
      <SectionTitle title={tr('skills.ideas')} style={{ marginTop: 0, marginBottom: 0 }} />
      <Text variant="muted" style={{ marginBottom: 8 }}>{fromCoach.length ? tr('coach.skillsHint') : tr('skills.ideasHint')}</Text>
      <Group inset={82}>
        {rows.map(x => {
          const isAdded = added.some(a => a.skill === x.skill) && ids.includes(x.skill)
          return <IdeaRow key={x.skill} idea={x} full={full} added={isAdded}
            onAdd={() => { toggle(x.skill, true); setAdded(a => [...a, x]) }}
            onUndo={() => { toggle(x.skill, false); setAdded(a => a.filter(y => y.skill !== x.skill)) }} />
        })}
      </Group>
    </View>
  )
}

function IdeaRow({ idea, full, added, onAdd, onUndo }: { idea: Idea; full: boolean; added: boolean; onAdd: () => void; onUndo: () => void }) {
  const { t } = useApp()
  const skill = catalogData(t.ix.catalog).skills.find(s => s.id === idea.skill)
  const lead = skill ? L.goalProgress(t.ix, t.state, t.sessions, skill).pid : undefined
  const step = lead ? L.currentStep(t.ix, t.state, lead) : null
  const left = step ? step.total - step.index - 1 : 0
  const stand = step ? [tr('skills.stageOf', { i: step.index + 1, n: step.total }), left > 0 ? tn('skills.stagesLeft', left) : null].filter(Boolean).join(' · ') : null
  const open = () => { platform().signals.haptic('tap'); router.push({ pathname: '/skill/[id]', params: { id: idea.skill } }) }
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 14, paddingLeft: 14, paddingRight: 12 }}>
      <Pressable onPress={open} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Pic exercise={skill ? L.skillShowcase(t.ix, skill, hasStill) : undefined} /></Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: TAP, marginTop: -6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={[idea.name, stand, idea.reason].filter(Boolean).join(', ')} onPress={open}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: TAP, flexShrink: 1 }}>
            <Text variant="title" numberOfLines={1} style={{ fontSize: 21, flexShrink: 1 }}>{idea.name}</Text>
            <Icon name="right" size={13} color={color.muted} />
          </Pressable>
          {!added && (
            <Pressable accessibilityRole="button" accessibilityLabel={full ? tr('skills.goalsFull') : tr('skills.addGoal', { name: idea.name })}
              accessibilityState={{ disabled: full }} disabled={full} onPress={onAdd}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: TAP, paddingLeft: 13, paddingRight: 16, borderRadius: 999,
                backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : color.glass, borderWidth: 1, borderColor: color.glassLine, opacity: full ? 0.4 : 1 })}>
              <Icon name="target" size={16} color={color.text} />
              <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: color.text }}>{tr('skills.goalPill')}</Text>
            </Pressable>
          )}
        </View>
        {added ? (
          <Text accessibilityLiveRegion="polite" style={{ fontFamily: font.body, fontSize: 14, lineHeight: 18, color: color.text }}>
            {tr('skills.goalAdded', { name: idea.name })} ·{' '}
            <Text accessibilityRole="button" onPress={onUndo} style={{ fontFamily: font.bodySemi, textDecorationLine: 'underline' }}>{tr('skills.undo')}</Text>
          </Text>
        ) : <>
          {stand && <Text style={{ fontFamily: font.bodySemi, fontSize: 14, lineHeight: 18, color: color.text }}>{stand}</Text>}
          {idea.reason ? <Text variant="small" style={{ fontSize: 14, marginTop: 2 }}>{idea.reason}</Text> : null}
        </>}
      </View>
    </View>
  )
}
