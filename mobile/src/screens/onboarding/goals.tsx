/* Onboarding-Schritt 1 – „Was willst du lernen?“: oben „Beliebter Einstieg“ als 2×2-Kacheln, darunter
   „Alle Skills“ mit Bereichs-Filter, nach Bereich gruppiert. Jede Zeile nennt Schwierigkeit und Gerät
   (Stufen und Ausrüstung kennt die App hier noch nicht), Info-Knopf mit der Erklärung, Auswahlkreis.
   Unten die gewählten Ziele als Pillen (× entfernt), „n von 5“ und Weiter bzw. „Ohne Ziel weiter“. */
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import type { Region, Skill } from '@lever/domain/model.ts'
import { Button, color, ExerciseStill, font, hasClip, Icon, notice, radius, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { CheckCircle, gearName, StepHead } from '@/screens/profile/parts'
import { blurb, useProfile } from '@/screens/profile/shared'

const REGION_ORDER: Region[] = ['pull', 'push', 'core', 'legs']
const LEVEL_ORDER: Record<L.SkillLevel, number> = { beginner: 0, intermediate: 1, advanced: 2 }

export function OnboardingGoals({ onNext }: { onNext: () => void }) {
  const { t } = useApp()
  const { profile, change } = useProfile(t)
  const data = catalogData(t.ix.catalog)
  const [filter, setFilter] = useState<Region | 'all'>('all')
  const region = (s: Skill) => t.ix.progressions.get(s.targets[0])?.region ?? 'core'
  const info = (s: Skill) => {
    const level = tr(`onboarding.level.${L.skillLevel(t.ix, s, data.meta)}`)
    const gear = L.skillGear(t.ix, s, data.meta)
    return { level, gear: gear.length ? gear.map(g => gearName(g)).join(', ') : tr('onboarding.goals.noGear') }
  }
  const skills = data.skills.filter(s => t.ix.progressions.has(s.targets[0]))
    .map((s, i) => ({ s, i, lv: LEVEL_ORDER[L.skillLevel(t.ix, s, data.meta)] }))
    .sort((a, b) => a.lv - b.lv || a.i - b.i).map(x => x.s)
  const popular = L.POPULAR_SKILLS.map(id => skills.find(s => s.id === id)).filter((s): s is Skill => !!s)
  const goals = profile.goals
  const toggle = (id: string) => {
    const on = !goals.includes(id)
    if (on && goals.length >= L.MAX_GOALS) { platform().signals.haptic('warning'); return }
    platform().signals.haptic('tap')
    change(p => L.withGoal(p, id, on))
  }
  const explain = (s: Skill) => notice(s.name, blurb(`profile.goals.blurb.${s.id}`) ?? `${info(s).level} · ${info(s).gear}`)
  const name = (id: string) => data.skills.find(s => s.id === id)?.name ?? id

  const footer = (
    <>
      {goals.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="small">{tr('onboarding.goals.mine')}</Text>
            <Text variant="small" style={{ color: color.text, fontFamily: font.bodySemi }}>{tr('onboarding.goals.count', { n: goals.length, max: L.MAX_GOALS })}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {goals.map(id => (
              <Pressable key={id} accessibilityRole="button" accessibilityLabel={tr('onboarding.goals.remove', { name: name(id) })}
                onPress={() => toggle(id)} hitSlop={4}
                style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 8,
                  backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : color.control, borderWidth: 1, borderColor: color.line })}>
                <Text style={{ fontFamily: font.bodySemi, fontSize: 14.5, color: color.text }}>{name(id)}</Text>
                <Icon name="close" size={11} color={color.muted} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {goals.length
        ? <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.goals.next')} onPress={onNext} />
        : <Button variant="secondary" title={tr('onboarding.goals.skip')} onPress={onNext} />}
    </>
  )

  const tileW = '48.5%' as const
  return (
    <SheetScreen footer={footer}>
      <StepHead eyebrow={tr('onboarding.step', { n: 1 })} title={tr('onboarding.goals.title')} sub={tr('onboarding.goals.sub')} />
      <Text variant="title" accessibilityRole="header" style={{ marginTop: 6 }}>{tr('onboarding.goals.popular')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>
        {popular.map(s => {
          const on = goals.includes(s.id)
          const ex = L.skillShowcase(t.ix, s, hasClip)
          const { level, gear } = info(s)
          return (
            <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${s.name}, ${level}, ${gear}`}
              onPress={() => toggle(s.id)}
              style={({ pressed }) => ({
                width: tileW, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1,
                borderColor: on ? color.accentLine : color.line, backgroundColor: on ? color.accentDim : color.card,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}>
              {ex ? <ExerciseStill exercise={ex} style={{ height: 104 }} /> : <View style={{ height: 104 }} />}
              <View style={{ flexDirection: 'row', padding: 12, gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontFamily: font.display, fontSize: 18, lineHeight: 20, color: color.text, textTransform: 'uppercase' }}>{s.name}</Text>
                  <Text variant="small">{level}</Text>
                  <Text variant="small">{gear}</Text>
                </View>
                <View style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <CheckCircle on={on} size={24} />
                  <InfoButton label={tr('onboarding.goals.info', { name: s.name })} onPress={() => explain(s)} />
                </View>
              </View>
            </Pressable>
          )
        })}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 18 }}>
        <Text variant="title" accessibilityRole="header">{tr('onboarding.goals.all')}</Text>
        <Text variant="title" style={{ color: color.muted }}>{skills.length}</Text>
      </View>
      <FilterPills value={filter} onChange={setFilter}
        options={[{ id: 'all', title: tr('onboarding.goals.filterAll') }, ...REGION_ORDER.map(r => ({ id: r, title: L.regionLabel(r) }))]} />
      {REGION_ORDER.filter(r => filter === 'all' || filter === r).map(r => {
        const list = skills.filter(s => region(s) === r)
        if (!list.length) return null
        return (
          <View key={r} style={{ gap: 8 }}>
            <Text variant="eyebrow" style={{ marginTop: 10 }}>{L.regionLabel(r)}</Text>
            {list.map(s => {
              const on = goals.includes(s.id)
              const ex = L.skillShowcase(t.ix, s, hasClip)
              const { level, gear } = info(s)
              return (
                <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${s.name}, ${level}, ${gear}`}
                  onPress={() => toggle(s.id)}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 8, paddingRight: 14,
                    borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1,
                    borderColor: on ? color.accentLine : color.line, backgroundColor: pressed ? '#262626' : on ? color.accentDim : color.card,
                  })}>
                  {ex ? <ExerciseStill exercise={ex} size={20} style={{ width: 44, height: 44, borderRadius: radius.md }} /> : <View style={{ width: 44 }} />}
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={{ fontFamily: font.display, fontSize: 17, lineHeight: 19, color: color.text, textTransform: 'uppercase' }}>{s.name}</Text>
                    <Text variant="small" numberOfLines={2}>{`${level} · ${gear}`}</Text>
                  </View>
                  <InfoButton label={tr('onboarding.goals.info', { name: s.name })} onPress={() => explain(s)} />
                  <CheckCircle on={on} size={24} />
                </Pressable>
              )
            })}
          </View>
        )
      })}
    </SheetScreen>
  )
}

function InfoButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10}
      style={({ pressed }) => ({ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Icon name="info" size={17} color={color.muted} />
    </Pressable>
  )
}

/** Bereichs-Filter als Pillen in einer Zeile (genau eine aktiv, Volt) – ohne Haken, weil er nur filtert */
function FilterPills<T extends string>({ value, onChange, options }: { value: T; onChange: (id: T) => void; options: { id: T; title: string }[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
      {options.map(o => {
        const on = o.id === value
        return (
          <Pressable key={o.id} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={o.title}
            onPress={() => { platform().signals.haptic('tap'); onChange(o.id) }}
            style={({ pressed }) => ({
              minHeight: 44, paddingHorizontal: 16, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: on ? color.accent : pressed ? 'rgba(255,255,255,0.14)' : color.control,
              borderWidth: on ? 0 : 1, borderColor: color.line,
            })}>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 15, color: on ? color.onAccent : color.text }}>{o.title}</Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}
