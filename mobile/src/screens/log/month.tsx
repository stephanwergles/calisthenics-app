/* Log → Verlauf: Monat mit Bilanz in einer Zeile („5 Trainings · 2 Cardio · 8 h 6 min“), Kalender in
   der Tages-Sprache (DayMark), Rückblick-Zeile („Im Dezember: 6 Bestwerte, 1 neue Stufe“), darunter
   alle Einheiten und Cardio-Einträge nach Wochen – Datumsspalte links, Ergebnis rechts. Das laufende
   Training steht als „Läuft · 1 von 33 Sätzen“ oben in seiner Woche; Bilanz und Kalender zählen es
   erst mit „Fertig“. Tag antippen zeigt nur diesen Tag; „+“ (oben) trägt Cardio für ihn ein.
   Feed-Einträge haben ein Kontextmenü (lange drücken) mit Bearbeiten/Löschen. */
import { Fragment, useEffect, useMemo } from 'react'
import { Pressable, View } from 'react-native'
import { Link, router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { getLocale, intl, t as tr, tn } from '@lever/core/i18n/index.ts'
import type { Activity, Session } from '@lever/domain/model.ts'
import { platform } from '@lever/core/platform.ts'
import type { Training } from '@lever/core/useTraining.ts'
import { activityIcon, Button, color, DayMark, EmptyLine, font, Icon, MenuLink, radius, Text } from '@/ui'
import { activeSessionId } from '@lever/core/useTraining.ts'
import { dayHref, type DayItem } from './params'
import { confirmRemoveActivity, confirmRemoveSession } from './actions'

type FeedItem = { kind: 'session'; id: string; date: string; s: Session } | { kind: 'activity'; id: string; date: string; a: Activity }

export function Month({ t, month, setMonth, selected, setSelected, onProgress }: {
  t: Training; month: string; setMonth: (m: string) => void
  selected: string | null; setSelected: (d: string | null | ((cur: string | null) => string | null)) => void
  /** Rückblick-Zeile → Fortschritt */
  onProgress: () => void
}) {
  const locale = getLocale()
  const grid = L.monthGrid(month)
  const running = t.active ? activeSessionId(t.active) : undefined
  const done = useMemo(() => t.sessions.filter(s => s.id !== running), [t.sessions, running])
  // Tageszustände in der gemeinsamen Tages-Sprache; laufendes Training füllt den Tag erst mit „Fertig“
  const states = useMemo(() => L.dayStates(t.ix, t.sessions, t.activities, L.monthGrid(month).days, t.today, { running, phases: t.state.phases }),
    [t.ix, t.sessions, t.activities, month, t.today, running, t.state.phases])
  const stats = useMemo(() => L.monthStats(done, t.activities, month), [done, t.activities, month, locale])
  const highlights = useMemo(() => L.monthHighlights(t.ix, t.sessions, month, t.state, running), [t.ix, t.sessions, month, t.state, running])
  const feed = useMemo<FeedItem[]>(() => [
    ...t.sessions.filter(s => s.date.startsWith(month) && (L.isTrained(s) || s.id === running) && !s.deleted).map(s => ({ kind: 'session' as const, id: s.id, date: s.date, s })),
    ...t.activities.filter(a => a.date.startsWith(month)).map(a => ({ kind: 'activity' as const, id: a.id, date: a.date, a })),
  ].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : x.kind === 'session' ? -1 : 1)), [t.sessions, t.activities, month, running])
  const thisMonth = t.today.slice(0, 7)
  useEffect(() => setSelected(null), [month]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = selected ? feed.filter(f => f.date === selected) : feed
  // nach Wochen gruppiert (Feed ist schon nach Datum sortiert)
  const weeks = shown.reduce<{ monday: string; items: FeedItem[] }[]>((out, f) => {
    const monday = L.weekStart(f.date), last = out[out.length - 1]
    if (last?.monday === monday) last.items.push(f); else out.push({ monday, items: [f] })
    return out
  }, [])
  const pickDay = (d: string) => setSelected(cur => (cur === d ? null : d))
  const monthName = new Date(`${month}-15T12:00`).toLocaleDateString(intl(), { month: 'long' })
  const span = L.fmtSpan(stats.durationSec)
  const facts = [tn('history.recordsN', highlights.records), tn('history.unlocksN', highlights.unlocks)]
    .filter((_, i) => (i === 0 ? highlights.records : highlights.unlocks) > 0).join(', ')

  return (
    <View style={{ gap: 16 }}>
      {/* Monat, Bilanz in einer Zeile, Monatswechsel */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }} accessible accessibilityRole="header"
          accessibilityLabel={`${L.fmtMonth(month)}: ${tn('history.trainingsN', stats.sessions)}, ${tr('history.cardioN', { n: stats.cardio })}, ${span}`}>
          <Text variant="title" style={{ fontSize: 22 }}>{L.fmtMonth(month)}</Text>
          <Text variant="muted" style={{ fontSize: 15 }}>
            <B>{stats.sessions}</B>{` ${tn('history.trainingsN', stats.sessions).replace(/^\S+\s/, '')} · `}
            <B>{stats.cardio}</B>{` ${tr('history.cardioN', { n: stats.cardio }).replace(/^\S+\s/, '')}`}
            {stats.durationSec > 0 ? <> · <B>{span}</B></> : null}
          </Text>
        </View>
        <Button icon="left" label={tr('history.prevMonth')} onPress={() => setMonth(L.shiftMonth(month, -1))} />
        <Button icon="right" variant="ghost" label={tr('history.nextMonth')} disabled={month >= thisMonth} onPress={() => setMonth(L.shiftMonth(month, 1))} />
      </View>

      <View accessibilityLabel={tr('history.calendarAria', { month: L.fmtMonth(month) })} style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
        {L.WEEK_ORDER.map(d => (
          <View key={d} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingBottom: 6 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={{ fontFamily: font.bodySemi, fontSize: 12, color: color.muted }}>{L.WEEKDAY_SHORT[d]}</Text>
          </View>
        ))}
        {Array.from({ length: grid.lead }, (_, i) => <View key={`l${i}`} style={{ width: `${100 / 7}%` }} />)}
        {states.map(d => (
          <View key={d.date} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 }}>
            <DayMark day={Number(d.date.slice(8))} state={d.state} today={d.today} cardio={d.cardio} size={40}
              label={L.fmtDate(d.date)} selected={d.date === selected} disabled={d.date > t.today} onPress={() => pickDay(d.date)} />
          </View>
        ))}
      </View>

      {facts ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr('history.highlights', { month: monthName })} ${facts}`}
          onPress={() => { platform().signals.haptic('tap'); onProgress() }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: radius.xl, borderCurve: 'continuous',
            borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.card2 : color.card })}>
          <Text variant="muted" style={{ flex: 1, fontSize: 14 }}>{tr('history.highlights', { month: monthName })} <B>{facts}</B></Text>
          <Icon name="right" size={13} color={color.muted} />
        </Pressable>
      ) : null}

      {selected && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Text variant="title" accessibilityRole="header" style={{ fontSize: 19, flexShrink: 1 }}>{L.fmtLongDate(selected)}</Text>
          <Button variant="ghost" size="sm" title={tr('history.showMonth')} onPress={() => setSelected(null)} />
        </View>
      )}

      {shown.length === 0 && (
        <EmptyLine text={selected ? tr('history.emptyDay') : `${tr('history.emptyMonth', { month: L.fmtMonth(month) })} ${tr('history.emptyMonthHint')}`} />
      )}

      {weeks.map(w => (
        <View key={w.monday} style={{ gap: 8 }}>
          {!selected && <Text variant="eyebrow" accessibilityRole="header" style={{ fontSize: 11, paddingLeft: 4, marginTop: 8 }}>{L.fmtWeekRange(w.monday)}</Text>}
          <View style={{ backgroundColor: color.card, borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1, borderColor: color.line, overflow: 'hidden' }}>
            {w.items.map((f, i) => (
              <Fragment key={`${f.kind}-${f.id}`}>
                {i > 0 && <View style={{ height: 1, backgroundColor: color.line, marginLeft: 16 }} />}
                {f.kind === 'session' && f.id === running ? <RunningRow t={t} s={f.s} /> : <FeedRow t={t} f={f} />}
              </Fragment>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

/** fette Zahl in einer grauen Zeile */
const B = ({ children }: { children: React.ReactNode }) => <Text style={{ fontFamily: font.bodyBold, color: color.text }}>{children}</Text>

/** Datumsspalte links: „Mi“ grau, „16“ hell (Barlow Condensed) */
function DateCol({ date }: { date: string }) {
  const d = L.fmtDayColumn(date)
  return (
    <View style={{ width: 52, flexDirection: 'row', alignItems: 'baseline', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={{ fontFamily: font.displaySemi, fontSize: 17, lineHeight: 20, color: color.muted, width: 22 }}>{d.weekday}</Text>
      <Text style={{ fontFamily: font.display, fontSize: 17, lineHeight: 20, color: color.text }}>{d.day}</Text>
    </View>
  )
}

/** laufendes Training: „Läuft · 1 von 33 Sätzen“ – Tippen öffnet das Training */
function RunningRow({ t, s }: { t: Training; s: Session }) {
  const w = t.ix.workouts.get(s.workout)
  const p = L.sessionSetProgress(t.ix, t.state, t.sessions, s, catalogData(t.ix.catalog).meta)
  const sets = tr('history.runningSets', { done: p.done, n: p.planned })
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[L.fmtDate(s.date), w?.name ?? s.workout, tr('history.running'), sets].join(', ')}
      onPress={() => { platform().signals.haptic('tap'); router.push('/training') }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 10, paddingLeft: 16, paddingRight: 12, backgroundColor: pressed ? 'rgba(255,255,255,0.06)' : 'transparent' })}>
      <DateCol date={s.date} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="title" numberOfLines={1} style={{ fontSize: 18, lineHeight: 20 }}>{w?.name ?? s.workout}</Text>
        <Text variant="small" numberOfLines={1} style={{ fontSize: 14 }}>
          <Text style={{ fontFamily: font.bodySemi, color: color.accent }}>{tr('history.running')}</Text>{` · ${sets}`}
        </Text>
      </View>
      <Icon name="right" size={13} color={color.muted} />
    </Pressable>
  )
}

/** Eintrag im Feed: Datumsspalte, Titel (Workout-Name bzw. Cardio-Art mit Symbol), Kennzahlen, Ergebnis rechts.
    Lange drücken: Kontextmenü. */
function FeedRow({ t, f }: { t: Training; f: FeedItem }) {
  const item: DayItem = { kind: f.kind, id: f.id }
  let title: string, meta: string, note = false
  let badge: { icon?: 'unlock' | 'trophy'; text: string; hot?: boolean } | null = null
  if (f.kind === 'activity') {
    title = L.activityTitle(f.a)
    meta = L.fmtActivity(f.a) || tr('history.cardio')
  } else {
    const w = t.ix.workouts.get(f.s.workout)
    title = w?.name ?? f.s.workout
    meta = [w ? L.workoutFocus(t.ix, w) : null, f.s.durationSec ? L.fmtSpan(f.s.durationSec) : null, f.s.sets.length ? tn('history.sets', f.s.sets.length) : null,
      ...L.sessionCircuits(t.ix, f.s).map(c => `${c.name} ${c.result}`)].filter(Boolean).join(' · ')
    note = !!f.s.note
    const unlocks = L.sessionUnlocks(t.ix, t.sessions, f.s)
    const sum = L.sessionSummary(t.ix, t.sessions, f.s, t.state)
    badge = unlocks.length ? { icon: 'unlock', text: tr('history.unlockBadge', { i: unlocks[0].stage }), hot: true }
      : sum.records.length ? { icon: 'trophy', text: tn('history.recordsN', sum.records.length) }
      : (sum.repsDelta ?? 0) > 0 ? { text: L.fmtAmount(sum.repsDelta!, 'reps', { signed: true }) } : null
  }
  const label = [L.fmtDate(f.date), title, meta, badge?.text, note ? tr('history.withNote') : null].filter(Boolean).join(', ')
  const remove = () => f.kind === 'activity' ? void confirmRemoveActivity(t, f.a) : void confirmRemoveSession(t, f.s)

  return (
    <MenuLink href={dayHref(item)} onPress={() => platform().signals.haptic('tap')} menu={
      <Link.Menu>
        {f.kind === 'activity' && f.a.kind !== 'challenge'
          ? <Link.MenuAction icon="pencil" onPress={() => router.push({ pathname: '/activity', params: { date: f.date, id: f.id } })}>{tr('history.editActivity')}</Link.MenuAction>
          : null}
        <Link.MenuAction icon="trash" destructive onPress={remove}>
          {f.kind === 'activity' ? tr('history.deleteActivity') : tr('history.deleteSession')}
        </Link.MenuAction>
      </Link.Menu>}>
      <Pressable accessibilityRole="button" accessibilityLabel={label}
        // fester Style: Link.Trigger (asChild) reicht keine Style-Funktion durch
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 10, paddingLeft: 16, paddingRight: 12 }}>
        <DateCol date={f.date} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="title" numberOfLines={1} style={{ fontSize: 18, lineHeight: 20, flexShrink: 1 }}>{title}</Text>
            {f.kind === 'activity' && <Icon name={activityIcon(f.a.kind)} size={14} color={color.text} />}
            {note && <Icon name="note" size={13} color={color.muted} />}
          </View>
          <Text variant="small" numberOfLines={1} style={{ fontSize: 14 }}>{meta}</Text>
        </View>
        {badge && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingTop: 2 }}>
            {badge.icon && <Icon name={badge.icon} size={13} color={badge.hot ? color.accent : color.text} />}
            <Text style={{ fontFamily: font.bodySemi, fontSize: 14, color: badge.hot ? color.accent : color.text }}>{badge.text}</Text>
          </View>
        )}
        <Icon name="right" size={13} color={color.muted} />
      </Pressable>
    </MenuLink>
  )
}
