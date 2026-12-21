/* Trainingstage & Dauer (Profil) und „Wann trainierst du?“ (Onboarding-Schritt 4).
   Reihenfolge Tage → Dauer (Richtwert) → Wochenaufbau. Der Wochenaufbau zeigt die konkrete Woche
   (welcher Tag welches Thema bekommt – dieselbe Zuordnung wie der Generator, L.splitWeek): oben
   „Lever entscheidet“, abgesetzt „Oder fest wählen“, Hinweis bei Ganzkörper an Nachbartagen.
   Ändert den Plan erst, wenn ein Vorschlag bestätigt wird – nach einer Änderung unten fest
   „Plan vorschlagen“. (Web: DaysSheet) */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import type { SplitTemplate, Weekday } from '@lever/domain/model.ts'
import { Button, Card, color, Counter, DayPicker, font, Icon, radius, RangePills, SectionTitle, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { CheckCircle, StepHead, SuggestFooter } from './parts'
import { useProfile } from './shared'

/** Tage-Wähler mit Profil verbunden */
function useDays() {
  const { t } = useApp()
  const { profile, change } = useProfile(t)
  const items = L.WEEK_ORDER.map(d => ({ id: d, short: L.WEEKDAY_SHORT[d], long: L.WEEKDAY_LONG[d], on: profile.days.includes(d) }))
  const toggle = (id: string, on: boolean) => change(p => ({ ...p, days: L.WEEK_ORDER.filter(d => (d === id ? on : p.days.includes(d))) as Weekday[] }))
  return { profile, change, items, toggle }
}

export function DaysPage() {
  const { ps } = useApp()
  const { profile, change, items, toggle } = useDays()
  const [changed, setChanged] = useState(false)
  const touch = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { setChanged(true); fn(...a) }
  return (
    <SheetScreen title={tr('profile.row.days')} sub={tr('profile.days.sub')}
      footer={changed && (ps.suggestion || ps.hidden) ? <SuggestFooter /> : undefined}>
      <SectionTitle title={tr('profile.days.days')} style={{ marginTop: 0, marginBottom: 0 }}
        right={<Text variant="small">{tr('profile.days.perWeek', { n: profile.days.length })}</Text>} />
      <DayPicker items={items} onToggle={touch(toggle)} />
      <SectionTitle title={tr('profile.days.duration')} style={{ marginBottom: 0 }} />
      <Counter value={profile.minutes} min={30} max={180} step={5} size={52} buttonSize={56}
        label={tr('profile.days.durationLabel')} unit={tr('profile.days.unit')} hint={tr('profile.days.durationHint')}
        onChange={touch((m: number) => change(p => ({ ...p, minutes: m })))} />
      <SectionTitle title={tr('profile.days.split')} style={{ marginBottom: 0 }} />
      <Text variant="muted" style={{ marginTop: -6 }}>{tr('profile.days.splitSub')}</Text>
      <SplitChoice onPick={() => setChanged(true)} />
      {!(changed && (ps.suggestion || ps.hidden)) && <Text variant="small" style={{ textAlign: 'center', marginTop: 8 }}>{tr('profile.home.basisHint')}</Text>}
    </SheetScreen>
  )
}

/** Onboarding-Schritt 4: Tage (Vorauswahl Mo/Mi/Fr aus dem Willkommen), mitlaufende Zeile, Dauer als
    Pillen, Wochenaufbau als eine Zeile (eigene Seite), „Plan vorschlagen“ */
export function OnboardingDaysPage({ onNext, onSplit }: { onNext: () => void; onSplit: () => void }) {
  const { t } = useApp()
  const { profile, change, items, toggle } = useDays()
  const { skills, splits } = catalogData(t.ix.catalog)
  const n = profile.days.length
  const note = !n ? 'none' : n <= 2 ? 'few' : n === 3 ? 'good' : n === 4 ? 'much' : 'max'
  const fixed = splits.find(x => x.id === profile.split && x.themes.length === n)
  const goals = profile.goals.map(g => skills.find(s => s.id === g)?.name ?? g)
  return (
    <SheetScreen footer={<>
      {!n && <Text variant="small" style={{ textAlign: 'center' }}>{tr('onboarding.days.note.none')}</Text>}
      <Button variant="primary" icon="arrowRight" iconAfter title={tr('onboarding.days.next')} disabled={!n} onPress={onNext} />
    </>}>
      <StepHead eyebrow={tr('onboarding.step', { n: 4 })} title={tr('onboarding.days.title')} sub={tr('onboarding.days.sub')} />
      <DayPicker items={items} onToggle={toggle} />
      {n > 0 && (
        <Text variant="muted" accessibilityLiveRegion="polite">
          <Text variant="muted" style={{ fontFamily: font.bodyBold, color: color.text }}>{tn('onboarding.days.count', n)}</Text>
          {` · ${tr(`onboarding.days.note.${note}`)}`}
        </Text>
      )}
      <SectionTitle title={tr('onboarding.days.minutes')} style={{ marginTop: 24, marginBottom: 0 }} />
      <RangePills label={tr('onboarding.days.minutes')} value={L.MINUTE_CHOICES.some(m => m === profile.minutes) ? String(profile.minutes) : null}
        onChange={id => change(p => ({ ...p, minutes: Number(id) }))}
        options={L.MINUTE_CHOICES.map(m => ({ id: String(m), title: tr('onboarding.days.min', { n: m }) }))} />
      <Text variant="muted">{tr('onboarding.days.minutesNote')}</Text>
      <Card onPress={onSplit} style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        label={`${tr('onboarding.days.split', { name: fixed?.name ?? tr('profile.days.auto') })}. ${goals.length ? tr('onboarding.days.splitFor', { goals: L.joinList(goals) }) : tr('onboarding.days.splitAny')}`}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="label">{tr('onboarding.days.split', { name: fixed?.name ?? tr('profile.days.auto') })}</Text>
          <Text variant="small">{goals.length ? tr('onboarding.days.splitFor', { goals: L.joinList(goals) }) : tr('onboarding.days.splitAny')}</Text>
        </View>
        <Icon name="right" size={13} color={color.muted} />
      </Card>
    </SheetScreen>
  )
}

/** Wochenaufbau als eigene Seite (Onboarding) */
export function SplitPage() {
  return (
    <SheetScreen title={tr('profile.days.split')} sub={tr('profile.days.splitSub')}>
      <SplitChoice />
    </SheetScreen>
  )
}

/** Wochenaufbau: „Lever entscheidet“ mit der Woche, darunter „Oder fest wählen“ */
export function SplitChoice({ onPick }: { onPick?: () => void }) {
  const { t } = useApp()
  const { profile, change } = useProfile(t)
  const data = catalogData(t.ix.catalog)
  const fitting = data.splits.filter(x => x.themes.length === profile.days.length)
  if (!fitting.length) return <Text variant="muted">{tr('profile.days.autoLater')}</Text>
  const chosen = fitting.some(x => x.id === profile.split) ? profile.split! : 'auto'
  // „Lever entscheidet“ = was der Generator gerade nähme; ohne Ziele die naheliegendste Vorlage
  const autoId = L.generatorInput(t.ix, { ...t.state, profile: { ...profile, split: undefined } }, data.skills, fitting)?.split ?? fitting[0].id
  const auto = fitting.find(x => x.id === autoId) ?? fitting[0]
  const week = (x: SplitTemplate) => L.splitWeek(t.ix, t.state, data.skills, x, data.meta)
  const pick = (id: string) => {
    platform().signals.haptic('tap'); onPick?.()
    change(p => { const { split: _, ...rest } = p; return id === 'auto' ? rest : { ...rest, split: id } })
  }
  const pairs = L.backToBack(profile.days)
  const better = L.spreadDays(profile.days.length)
  const hint = (x: SplitTemplate) => x.themes.every(th => th.id === 'full') && pairs.length
    ? [tr('profile.days.backToBack', { a: L.WEEKDAY_SHORT[pairs[0][0]], b: L.WEEKDAY_SHORT[pairs[0][1]] }),
       !L.backToBack(better).length ? tr('profile.days.better', { days: better.map(d => L.WEEKDAY_SHORT[d]).join(', ') }) : null].filter(Boolean).join('\n')
    : null
  const option = (id: string, title: string, sub: string | null, rows: ReturnType<typeof week>, info: string | null) => {
    const on = chosen === id
    const label = [title, sub, tr('profile.days.weekAria', { list: rows.map(w => `${L.WEEKDAY_LONG[w.day]}: ${w.theme.name}`).join(', ') }), info].filter(Boolean).join('. ')
    return (
      <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
        onPress={() => { if (!on) pick(id) }}
        style={({ pressed }) => ({
          padding: 16, gap: 12, borderRadius: radius.card, borderCurve: 'continuous', borderWidth: 1,
          borderColor: on ? color.accentLine : color.line, backgroundColor: on ? color.accentDim : color.card,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <CheckCircle on={on} size={24} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="label">{title}</Text>
            {sub ? <Text variant="small">{sub}</Text> : null}
          </View>
        </View>
        {rows.length > 0 && (
          <View style={{ gap: 8, paddingLeft: 36 }}>
            {rows.map(w => (
              <View key={w.day} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <Text style={{ width: 30, fontFamily: font.display, fontSize: 16, color: color.text, textTransform: 'uppercase' }}>{L.WEEKDAY_SHORT[w.day]}</Text>
                <Text variant="label" style={{ fontSize: 15, minWidth: 48 }}>{w.theme.name}</Text>
                <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>{L.themeFocus(t.ix, t.state, data.skills, w.theme)}</Text>
              </View>
            ))}
          </View>
        )}
        {info ? (
          <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 36 }}>
            <Icon name="info" size={15} color={color.muted} />
            <Text variant="small" style={{ flex: 1, color: color.text }}>{info}</Text>
          </View>
        ) : null}
      </Pressable>
    )
  }
  return (
    <View style={{ gap: 10 }}>
      {option('auto', tr('profile.days.auto'), tr('profile.days.autoSub'), week(auto), chosen === 'auto' ? hint(auto) : null)}
      <Text variant="eyebrow" style={{ marginTop: 14, marginLeft: 4 }}>{tr('profile.days.fixed')}</Text>
      {fitting.map(x => option(x.id, x.name, x.id === auto.id && chosen === 'auto' ? tr('profile.days.current') : null,
        chosen === x.id ? week(x) : [], hint(x)))}
    </View>
  )
}
