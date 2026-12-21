/* Zusammenfassung nach dem Training (Web: SummaryOverlay): Fazit („Stark.“ nur, wenn es etwas zu
   loben gibt), „Deine Stufen“ mit neu freier Stufe als größtem Moment, neue Bestwerte als „7 → 8“,
   gesteigerte Übungen (größte Zuwächse, Rest in einer Zeile), Umfang als Kennzahlen ohne Kacheln,
   unten „Nächstes Training“ und Fertig. Fertig oder Wegwischen speichert die Notiz. */
import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import type { Session } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, color, font, Icon, radius, SheetScreen, space, StageBar, StepMark, Text } from '@/ui'
import { NoteInput } from '@/screens/training/parts'
import { dayHref } from '@/screens/log/params'

export default function SummaryRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useApp()
  const session = t.sessions.find(s => s.id === id)
  if (!session) return <SheetScreen headerSpace={false} title={`${tr('training.strong')}.`} />
  return <Summary key={id} session={session} />
}

const unitOf = (ex: { unit: string }) => (ex.unit === 'seconds' ? 'seconds' : 'reps') as 'seconds' | 'reps'

function Summary({ session }: { session: Session }) {
  const { t } = useApp()
  const sum = L.sessionSummary(t.ix, t.sessions, session, t.state)
  const stages = L.sessionStages(t.ix, t.sessions, session)
  const verdict = L.summaryVerdict(sum, stages)
  const hold = L.holdTotals(t.ix, t.sessions, session)
  const w = t.ix.workouts.get(session.workout)
  const next = session.date === t.today ? L.nextPlanned(t.ix, session.date) : null
  // Notiz nur an der heutigen Einheit (gespeichert wird über updateToday)
  const editable = session.id === t.todaySession?.id
  const [note, setNote] = useState(session.note ?? '')
  const [noteOpen, setNoteOpen] = useState(!!session.note)

  // Speichern beim Schließen – auch beim Wegwischen des Sheets
  const original = useRef(session.note ?? '')
  const save = useRef(() => {})
  useEffect(() => {
    save.current = () => {
      if (editable && (L.cleanNote(note) ?? '') !== (L.cleanNote(original.current) ?? '')) t.updateToday(s => L.withNote(s, note))
    }
  })
  useEffect(() => () => save.current(), [])

  const unlocked = stages.filter(s => s.unlocked)
  const moving = stages.filter(s => !s.unlocked)
  const openStage = (pid: string) => { platform().signals.haptic('tap'); router.push({ pathname: '/progression/[pid]', params: { pid } }) }
  const others = verdict.others.map(c => {
    const d = c.now - c.before
    return `${c.exercise.name} ${d === 0 ? tr('training.sum.same') : L.fmtAmount(d, unitOf(c.exercise), { signed: true })}`
  })

  return (
    <SheetScreen headerSpace={false}
      footer={
        <View style={{ gap: 12 }}>
          {next ? (
            <Text variant="muted" style={{ textAlign: 'center' }}>
              {tr('training.sum.next')} <Text variant="muted" style={{ color: color.text, fontFamily: font.bodySemi }}>{L.fmtDayColumn(next.date).weekday} · {next.workout.name}</Text>
            </Text>
          ) : null}
          <Button variant="primary" size="lg" block icon="check" title={tr('training.done')} onPress={() => router.back()} />
        </View>
      }>
      <View style={{ gap: 6 }}>
        <Text variant="eyebrow" style={{ fontSize: 12 }}>
          {L.fmtLongDate(session.date)} · {w?.name ?? session.workout}
        </Text>
        <Text variant="hero" style={{ fontSize: 72, lineHeight: 68 }} accessibilityRole="header">
          {verdict.strong ? tr('training.strong') : tr('training.sum.done')}<Text variant="hero" style={{ fontSize: 72, lineHeight: 68, color: color.accent }}>.</Text>
        </Text>
        {verdict.line ? <Text variant="muted" style={{ fontSize: 17, lineHeight: 23 }}>{verdict.line}</Text> : null}
      </View>

      {/* Deine Stufen: neu freie Stufe als größter Moment, dann Leitern, die vorangekommen sind */}
      {stages.length > 0 && (
        <Section title={tr('training.sum.stages')}>
          {unlocked.map(m => (
            <Pressable key={m.pid} onPress={() => openStage(m.pid)} accessibilityRole="button"
              accessibilityLabel={`${tr('training.sum.stageFree', { i: m.step.index + 2 })}: ${m.step.exercise.name} ${tr('training.sum.reached')}, ${m.step.next?.name ?? ''} ${tr('training.sum.nowFree')}`}
              style={({ pressed }) => ({
                padding: 16, gap: 14, borderRadius: radius.card, borderCurve: 'continuous',
                backgroundColor: pressed ? color.card2 : color.accentDim, borderWidth: 1, borderColor: color.accentLine,
              })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ flex: 1, fontFamily: font.displayBlack, fontSize: 28, lineHeight: 30, color: color.accent, textTransform: 'uppercase' }}>
                  {tr('training.sum.stageFree', { i: m.step.index + 2 })}
                </Text>
                <Icon name="right" size={14} color={color.accent} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <StepMark state="done" size={30} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>{m.step.exercise.name}</Text>
                  <Text variant="small">{tr('training.sum.reached')}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <StepMark state="current" n={m.step.index + 2} size={30} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>{m.step.next?.name}</Text>
                  <Text variant="small">{tr('training.sum.nowFree')}</Text>
                </View>
              </View>
            </Pressable>
          ))}
          {moving.map(m => (
            <Pressable key={m.pid} onPress={() => openStage(m.pid)} accessibilityRole="button"
              style={({ pressed }) => ({ padding: 14, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: pressed ? color.card2 : color.card, borderWidth: 1, borderColor: color.line })}>
              <Text variant="label" numberOfLines={1}>{m.step.exercise.name}</Text>
              <StageBar status={m.after} />
            </Pressable>
          ))}
        </Section>
      )}

      {sum.records.length > 0 && (
        <Section title={tr('training.sum.records')}>
          <Rows>
            {sum.records.map(r => {
              const kg = r.kind === 'weight'
              const before = kg ? `+${L.fmtNum(r.before)}` : String(r.before)
              const now = kg ? `+${L.fmtNum(r.value)}` : String(r.value)
              const sub = kg ? tr('training.sum.recordWeight') : tr('training.sum.recordReps', { unit: r.exercise.unit === 'seconds' ? 's' : tr('training.unitReps') })
              return (
                <Row key={`${r.exercise.id}-${r.kind}`} title={r.exercise.name} sub={sub} label={`${r.exercise.name}, ${sub}: ${before} → ${now}`}>
                  <Text style={{ fontFamily: font.display, fontSize: 22, color: color.muted, fontVariant: ['tabular-nums'] }}>
                    {before} → <Text style={{ fontFamily: font.display, fontSize: 22, color: color.accent }}>{now}</Text>
                  </Text>
                </Row>
              )
            })}
          </Rows>
        </Section>
      )}

      {sum.compare.length > 0 && (
        <Section title={tr('training.sum.improvedOf', { n: verdict.up.length, total: sum.compare.length })} sub={verdict.top.length ? tr('training.sum.improvedSub') : undefined}>
          {verdict.top.length > 0 && (
            <Rows>
              {verdict.top.map(c => {
                const u = unitOf(c.exercise), d = c.now - c.before
                const record = sum.records.some(r => r.exercise.id === c.exercise.id)
                return (
                  <Row key={c.exercise.id} title={c.exercise.name} sub={`${c.before} → ${L.fmtAmount(c.now, u)}`}
                    label={`${c.exercise.name}: ${c.before} → ${L.fmtAmount(c.now, u)}, ${L.fmtAmount(d, u, { signed: true })}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {record ? <Icon name="trophy" size={14} color={color.accent} /> : null}
                      <Text style={{ fontFamily: font.display, fontSize: 20, color: color.accent, fontVariant: ['tabular-nums'] }}>{L.fmtAmount(d, u, { signed: true })}</Text>
                    </View>
                  </Row>
                )
              })}
            </Rows>
          )}
          {others.length > 0 ? <Text variant="small">{others.join(' · ')}</Text> : null}
          <Button icon="list" title={tr('training.sum.allExercises')} onPress={() => router.push(dayHref({ kind: 'session', id: session.id }))} />
        </Section>
      )}

      {/* Runden-Blöcke: Ergebnis je Block */}
      {(session.circuits?.length ?? 0) > 0 && (
        <Section title={tr('circuit.section')}>
          <Rows>
            {L.sessionCircuits(t.ix, session).map(c => (
              <Row key={c.id} title={c.name} sub={c.items ?? undefined} label={`${c.name}, ${c.result}`}>
                <Text style={{ fontFamily: font.display, fontSize: 22, color: color.text }}>{c.result}</Text>
              </Row>
            ))}
          </Rows>
        </Section>
      )}

      {/* Umfang: Kennzahlen als Zeilen, ohne Kacheln */}
      <Section title={tr('training.sum.volume')}>
        <View style={{ gap: 10 }}>
          {sum.reps > 0 && <Figure value={L.fmtAmount(sum.reps, 'reps')} delta={sum.repsDelta ? tr('training.sum.vsLast', { d: L.fmtAmount(sum.repsDelta, 'reps', { signed: true }) }) : null} up={(sum.repsDelta ?? 0) > 0} />}
          {hold.sec > 0 && <Figure value={`${L.fmtRest(hold.sec)} ${tr('training.sum.held')}`} delta={hold.delta ? L.fmtAmount(hold.delta, 'seconds', { signed: true }) : null} up={(hold.delta ?? 0) > 0} />}
          {sum.durationSec > 0 && <Figure value={`${L.fmtSpan(sum.durationSec)} ${tr('training.sum.duration')}`} />}
          <Figure value={`${sum.sets} ${tr('training.sum.sets')}`} />
        </View>
      </Section>

      {editable && (noteOpen
        ? <NoteInput label={tr('training.noteSession')} value={note} onChangeText={setNote} autoFocus={!session.note}
            placeholder={tr('training.notePlaceholder')} style={{ marginTop: space.sm }} />
        : <View style={{ alignItems: 'flex-start' }}><Button variant="ghost" icon="note" title={tr('training.sum.note')} onPress={() => setNoteOpen(true)} /></View>)}
      {!editable && session.note ? (
        <View style={{ gap: 4, marginTop: space.sm }}>
          <Text variant="small" style={{ fontFamily: font.bodySemi }}>{tr('training.noteSession')}</Text>
          <Text variant="body" selectable>{session.note}</Text>
        </View>
      ) : null}
    </SheetScreen>
  )
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10, marginTop: space.sm }}>
      <View style={{ gap: 2 }}>
        <Text variant="eyebrow" accessibilityRole="header">{title}</Text>
        {sub ? <Text variant="small">{sub}</Text> : null}
      </View>
      {children}
    </View>
  )
}

/** gruppierte Zeilen in einer Karte, getrennt durch Haarlinien */
function Rows({ children }: { children: React.ReactNode }) {
  return <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: color.card, borderWidth: 1, borderColor: color.line, overflow: 'hidden' }}>{children}</View>
}

function Row({ title, sub, label, children }: { title: string; sub?: string; label: string; children: React.ReactNode }) {
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: 0.5, borderTopColor: color.line, marginTop: -0.5 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label" numberOfLines={1}>{title}</Text>
        {sub ? <Text variant="small" numberOfLines={1}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  )
}

/** Kennzahl als Zeile: groß der Wert, daneben klein die Änderung zum letzten Mal */
function Figure({ value, delta, up }: { value: string; delta?: string | null; up?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }} accessible accessibilityLabel={[value, delta].filter(Boolean).join(', ')}>
      <Text style={{ fontFamily: font.display, fontSize: 26, lineHeight: 30, color: color.text, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {delta ? <Text variant="small" style={{ fontFamily: font.bodySemi, color: up ? color.accent : color.muted }}>{delta}</Text> : null}
    </View>
  )
}
