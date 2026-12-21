/* Einstufung (genau, im Profil): Werte je Test mit Zähler (Tipp auf die Zahl = Ziffernblock), „–“
   solange nicht getestet; Gruppen Wiederholungen / Halten / Beine, „3 von 8 getestet“. Pistol als
   Auswahl ohne Vorauswahl. Jede Karte sagt, was der Wert bewirkt („Klimmzug: Stufe 2 → 3“), das
   Ergebnis fasst es zusammen. Speichern übernimmt die höheren Stufen (nie zurück) und merkt die Werte;
   der Knopf erscheint erst mit einer Eingabe. Der Kurztest im Onboarding schätzt in Bereichen
   (screens/onboarding/quick-test.tsx). (Web: AssessmentPage) */
import { useState } from 'react'
import { View } from 'react-native'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { placement } from '@lever/domain/assessment.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { toast } from '@lever/core/toast.ts'
import { Button, color, Counter, font, SectionTitle, SheetScreen, Text } from '@/ui'
import { useApp } from '@/state/app'
import { CardGroup, RadioRows, SuggestFooter } from './parts'
import { blurb, fmtDay, useProfile } from './shared'

type Unit = 'reps' | 'seconds' | 'level'
const GROUPS: Unit[] = ['reps', 'seconds', 'level']

export function AssessmentPage() {
  const { t, ps } = useApp()
  const { profile, change } = useProfile(t)
  const saved = profile.assessment?.results ?? {}
  const [values, setValues] = useState<Record<string, number>>(() => ({ ...saved }))
  const [justSaved, setJustSaved] = useState(false)
  const A = catalogData(t.ix.catalog).assessment
  const changes = L.placementChanges(t.ix, t.state, placement(A, t.ix.catalog, values))
  const tested = A.tests.filter(x => x.id in values).length
  const dirty = JSON.stringify(Object.entries(values).sort()) !== JSON.stringify(Object.entries(saved).sort())
  const rulesOf = (id: string) => A.rules.filter(r => r.test === id && t.ix.progressions.has(r.progression))
  const name = (id: string, fallback: string) => blurb(`onboarding.test.name.${id}`) ?? fallback

  /** Wirkung eines Tests: höhere Stufen, sonst „bleibt auf Stufe n“ der Hauptleiter */
  const effect = (id: string) => {
    if (!(id in values)) return { text: tr('profile.assessment.untested'), raise: false }
    const up = changes.filter(c => rulesOf(id).some(r => r.progression === c.pid))
    if (up.length) return { text: up.map(c => tr('profile.assessment.raise', { ladder: c.ladder, from: c.from + 1, to: c.to + 1 })).join('\n'), raise: true }
    const main = rulesOf(id)[0]
    if (!main) return { text: '', raise: false }
    return { text: tr('profile.assessment.stays', { ladder: L.progressionName(t.ix, main.progression), i: L.currentStep(t.ix, t.state, main.progression).index + 1 }), raise: false }
  }
  const set = (id: string, v: number) => { setJustSaved(false); setValues(x => ({ ...x, [id]: Math.max(0, Math.min(600, v)) })) }
  const save = () => {
    if (changes.length) t.setState(st => L.withPlacement(t.ix, st, changes))
    change(p => ({ ...p, assessment: { date: t.today, results: values } }))
    toast(changes.length ? tr('common.toast.assessmentApplied') : tr('common.toast.saved'), 'success')
    setJustSaved(true)
  }
  // Ergebnis: höhere Stufen, dazu getestete Hauptleitern, die bleiben
  const stays = A.tests.filter(x => x.id in values).flatMap(x => {
    const main = rulesOf(x.id)[0]
    return main && !changes.some(c => c.pid === main.progression) ? [main.progression] : []
  })

  const footer = justSaved && (ps.suggestion || ps.hidden) ? <SuggestFooter />
    : dirty ? <>
        {changes.length > 0 && <Text variant="small" style={{ textAlign: 'center', color: color.text }}>{tn('profile.assessment.rising', changes.length)}</Text>}
        <Button variant="primary" icon="check" title={tn('profile.assessment.save', tested)} onPress={save} />
      </>
    : undefined

  return (
    <SheetScreen title={tr('profile.row.assessment')}
      sub={`${profile.assessment ? tr('profile.home.assessLast', { date: fmtDay(profile.assessment.date) }) : tr('profile.home.assessNone')} · ${tr('profile.assessment.tested', { n: tested, total: A.tests.length })}`}
      footer={footer}>
      <Text variant="body">{tr('profile.assessment.intro')}</Text>
      {GROUPS.map(unit => {
        const tests = A.tests.filter(x => x.unit === unit)
        if (!tests.length) return null
        return (
          <View key={unit} style={{ gap: 12 }}>
            <SectionTitle title={tr(`profile.assessment.group.${unit}`)} style={{ marginBottom: 0 }} />
            {unit === 'level' ? tests.map(x => (
              <View key={x.id} style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={name(x.id, x.name)}>
                <View style={{ gap: 2 }}>
                  <Text variant="label">{name(x.id, x.name)}</Text>
                  <Text variant="small" style={effect(x.id).raise ? { color: color.text } : undefined}>{effect(x.id).text}</Text>
                </View>
                <RadioRows onPick={id => set(x.id, Number(id))} items={L.quickOptions(x).options.map(o => ({
                  id: o.id, title: o.title, sub: blurb(`profile.assessment.levelHint.${x.id}.${o.id}`), on: values[x.id] === o.value,
                }))} />
              </View>
            )) : (
              <CardGroup>
                {tests.map(x => {
                  const has = x.id in values
                  const fx = effect(x.id)
                  return (
                    <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingLeft: 16, paddingRight: 12 }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="label">{name(x.id, x.name)}</Text>
                        <Text variant="small">{blurb(`profile.assessment.unit.${x.id}`) ?? tr(`profile.assessment.unit.${unit as 'reps' | 'seconds'}`)}</Text>
                        <Text variant="small" style={{ marginTop: 4, ...(fx.raise ? { color: color.text, fontFamily: font.bodySemi } : null) }}>{fx.text}</Text>
                      </View>
                      <Counter value={values[x.id] ?? 0} onChange={v => set(x.id, v)} label={name(x.id, x.name)} step={unit === 'seconds' ? 5 : 1}
                        max={600} size={30} buttonSize={44} style={{ width: 168, flexShrink: 0, gap: 8 }}
                        format={v => (has ? (unit === 'seconds' ? `${v} s` : String(v)) : '–')} />
                    </View>
                  )
                })}
              </CardGroup>
            )}
          </View>
        )
      })}
      {(changes.length > 0 || stays.length > 0) && (
        <View style={{ gap: 0 }}>
          <SectionTitle title={tr('profile.assessment.result')} />
          {changes.map(c => (
            <View key={c.pid} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line }}
              accessible accessibilityLabel={`${c.ladder}: ${tr('profile.assessment.stageTo', { from: c.from + 1, to: c.to + 1 })}`}>
              <Text variant="label">{c.ladder}</Text>
              <Text variant="label">{tr('profile.assessment.stageTo', { from: c.from + 1, to: '' }).trim()}{' '}
                <Text variant="label" style={{ color: color.accent }}>{c.to + 1}</Text>
              </Text>
            </View>
          ))}
          {stays.map(pid => (
            <View key={pid} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line }}>
              <Text variant="label">{L.progressionName(t.ix, pid)}</Text>
              <Text variant="muted">{tr('profile.assessment.staysShort', { i: L.currentStep(t.ix, t.state, pid).index + 1 })}</Text>
            </View>
          ))}
        </View>
      )}
      <Text variant="small">{tr('profile.home.basisHint')}</Text>
    </SheetScreen>
  )
}
