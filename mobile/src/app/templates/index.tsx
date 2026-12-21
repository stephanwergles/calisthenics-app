/* Vorlagen: Pläne und Workouts, oben „Dein Plan“, darunter in Gruppen (Ganzer Körper, Skill-Programme,
   Wenig Zeit oder Geräte) kurze Karten ohne Volt: Titel einzeilig, Metazeile hell, zwei Zeilen
   Beschreibung, Voraussetzung und Geräte bzw. „Dir fehlt: …“. Jede Vorlage als Push-Seite (templates/[id]).
   Onboarding: /templates?plansOnly=1&from=onboarding → nur Pläne, ohne „Dein Plan“. */
import { useState } from 'react'
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import type { Template } from '@lever/domain/model.ts'
import * as L from '@lever/core/logic.ts'
import { catalogData } from '@lever/core/data.ts'
import { t as tr, tn } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Card, color, font, Icon, Segmented, SheetScreen, Text } from '@/ui'
import { ModalToolbar, useCloseModal, useIsFirst } from '@/screens/plan/parts'
import { Head, Line, RowGroup } from '@/screens/plan/rows'
import { templateMeta } from '@/screens/plan/templates'

const gearList = (list: string[]) => list.map(e => L.EQUIPMENT_LABEL[e as keyof typeof L.EQUIPMENT_LABEL] ?? e).join(', ')

export default function TemplatesScreen() {
  const { t } = useApp()
  const close = useCloseModal()
  const { plansOnly, from, kind: start } = useLocalSearchParams<{ plansOnly?: string; from?: string; kind?: string }>()
  const onlyPlans = plansOnly === '1' || plansOnly === 'true'
  const [kind, setKind] = useState<Template['kind']>(start === 'workout' ? 'workout' : 'plan')
  const first = useIsFirst()
  const data = catalogData(t.ix.catalog)
  const shown = onlyPlans ? 'plan' : kind
  const list = data.templates.filter(x => x.kind === shown)
  const groups = L.TEMPLATE_GROUPS.map(g => ({ g, items: list.filter(x => L.templateGroup(x, data.skills) === g) })).filter(x => x.items.length)
  const sum = L.planSummary(t.ix, t.sessions)
  const workouts = L.workoutsInWeekOrder(t.ix).filter(w => L.plannedDays(t.ix, w.id).length)

  return (
    <>
      <ModalToolbar close={first} />
      <SheetScreen title={onlyPlans ? tr('plan.templates.titlePlans') : tr('plan.templates.title')} sub={tr('plan.library.sub')}>
        {!onlyPlans && (
          <Segmented label={tr('plan.templates.kindAria')} value={kind} onChange={setKind} style={{ minHeight: 44 }}
            options={[{ id: 'plan', title: tr('plan.templates.plans') }, { id: 'workout', title: tr('plan.templates.workouts') }]} />
        )}
        {/* der laufende Plan zuerst – zurück in den Plan-Tab */}
        {shown === 'plan' && t.plan && from !== 'onboarding' && workouts.length > 0 && (
          <RowGroup>
            <Line title={tr('plan.library.yourPlan')} minHeight={52}
              titleExtra={[tn('plan.library.yourPlanMeta', sum.days), sum.minutes ? tr('editor.span', { span: `${sum.minutes} min` }) : null].filter(Boolean).join(' · ')}
              onPress={() => { close(); router.navigate('/plan') }} />
          </RowGroup>
        )}
        {groups.map(({ g, items }) => (
          <View key={g} style={{ gap: 10 }}>
            <Head title={tr(`plan.library.group.${g}`)} />
            {items.map(x => <TemplateCard key={x.id} tpl={x} />)}
          </View>
        ))}
      </SheetScreen>
    </>
  )
}

/** Kurze Karte: Titel, Metazeile, Beschreibung, Voraussetzung, Geräte – „Aktiv“ für den laufenden Plan */
function TemplateCard({ tpl }: { tpl: Template }) {
  const { t } = useApp()
  const data = catalogData(t.ix.catalog)
  const have = L.profileOf(t.ix, t.state).equipment
  const missing = L.missingEquipment(tpl, have)
  const prereq = tpl.kind === 'plan' ? L.templatePrereq(t.ix, t.state, tpl, data.skills) : null
  const active = tpl.kind === 'plan' && t.plan?.name === tpl.name
  const gear = tpl.equipment.filter(e => e !== 'floor' && e !== 'wall')
  const title = L.templateTitle(tpl.name)
  const meta = templateMeta(tpl)
  const facts: { key: string; label: string; text: string; warn?: boolean }[] = [
    ...(prereq ? [{ key: 'pre', label: tr('plan.library.prereq'), text: prereq.names.join(', '), warn: prereq.missing.length > 0 }] : []),
    ...(gear.length ? [{ key: 'gear', label: tr('plan.library.gear'), text: gearList(gear) }] : []),
    ...(missing.length ? [{ key: 'miss', label: tr('plan.library.missing'), text: gearList(missing), warn: true }] : []),
  ]
  return (
    <Card label={[title, active ? tr('plan.library.active') : null, meta, tpl.description, ...facts.map(f => `${f.label}: ${f.text}`)].filter(Boolean).join(', ')}
      style={{ gap: 6, padding: 16 }} onPress={() => router.push({ pathname: '/templates/[id]', params: { id: tpl.id } })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text variant="title" numberOfLines={1} style={{ flex: 1, fontSize: 20, lineHeight: 24 }}>{title}</Text>
        {active && (
          <View style={{ borderWidth: 1, borderColor: color.done, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="check" size={10} color={color.done} />
            <Text style={{ fontFamily: font.bodyBold, fontSize: 11, color: color.done, textTransform: 'uppercase', letterSpacing: 0.8 }}>{tr('plan.library.active')}</Text>
          </View>
        )}
        <Icon name="right" size={13} color={color.muted} />
      </View>
      <Text variant="label" style={{ fontFamily: font.bodySemi, fontSize: 14 }}>{meta}</Text>
      <Text variant="muted" numberOfLines={2}>{tpl.description}</Text>
      {facts.length > 0 && (
        <View style={{ gap: 3, marginTop: 4 }}>
          {facts.map(f => (
            <View key={f.key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <Text variant="small" style={{ width: 96, fontFamily: f.warn ? font.bodyBold : font.body, color: f.warn ? color.text : color.muted }}>{f.label}:</Text>
              <Text variant="small" numberOfLines={1} style={{ flex: 1, fontFamily: f.warn ? font.bodyBold : font.bodySemi, color: color.text }}>{f.text}</Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  )
}
