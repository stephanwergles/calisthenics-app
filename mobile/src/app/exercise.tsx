/* Übung (Technik) – Param pid. Reine Nachschlage-Seite (Web: ExerciseSheet): Name, Block und Stufe,
   Ziel groß mit dem letzten Mal, Bewegung (3D-Clip/Skizze), Video, Kernpunkte, Ausgangsposition,
   Ausführung, häufige Fehler, leichter/schwerer, nächste Stufe mit Regel. Plan-Aktionen (überspringen,
   Stufe wechseln, pausieren) stecken im nativen ⋯-Menü oben rechts. */
import { View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, color, ExerciseMedia, font, Icon, radius, Segments, SheetScreen, space, Text } from '@/ui'
import { ModalToolbar, type MenuItem } from '@/screens/plan/parts'
import { TargetFigure } from '@/screens/training/parts'

export default function ExerciseRoute() {
  const { pid } = useLocalSearchParams<{ pid: string }>()
  const { t, slots } = useApp()
  const slot = slots.find(s => s.pid === pid)
  if (!slot) return <><ModalToolbar close /><SheetScreen title={tr('training.focus.technique')} /></>
  const { step } = slot, ex = step.exercise
  const setStep = (id: string) => t.setState(st => ({ ...st, current: { ...st.current, [slot.pid]: id } }))
  const status = L.stageStatus(t.sessions, step)
  const parts = L.targetParts(step.target, ex, slot.planned)
  const last = slot.last?.sets.length ? L.fmtSetValues(slot.last.sets, ex) : null
  const rule = step.next ? L.unlockRule(ex, step.target) : null
  const tq = L.techniqueParts(ex.technique)
  const faults = tq.faults
  const scaling = tq.easier || tq.harder || tq.scaling ? { easier: tq.easier, harder: tq.harder, rest: tq.scaling } : null
  const video = ex.media.videoQuery

  const menu: MenuItem[] = [
    slot.state === 'skipped'
      ? { title: tr('sheets.exercise.undoSkip'), icon: 'undo', onPress: () => t.updateToday(x => L.withSkip(x, ex.id, false)) }
      : { title: tr('sheets.exercise.skip'), icon: 'skip', onPress: () => { t.updateToday(x => L.withSkip(x, ex.id, true)); router.back() } },
    ...(step.next ? [{ title: tr('training.tech.unlock', { name: step.next.name }), icon: 'up' as const, onPress: () => setStep(step.next!.id) }] : []),
    ...(step.prev ? [{ title: tr('sheets.exercise.prev', { name: step.prev.name }), icon: 'lower' as const, onPress: () => setStep(step.prev!.id) }] : []),
    slot.state === 'paused'
      ? { title: tr('sheets.exercise.resume'), icon: 'play', onPress: () => t.setState(st => ({ ...st, paused: st.paused.filter(p => p !== slot.pid) })) }
      : { title: tr('training.tech.pause'), icon: 'pause', destructive: true, onPress: () => { t.setState(st => ({ ...st, paused: [...new Set([...st.paused, slot.pid])] })); router.back() } },
  ]

  return (
    <>
      <ModalToolbar menu={menu} menuLabel={tr('training.tech.more')} close />
      <SheetScreen>
        {/* Kopf: Name, Block · Stufe, Ziel groß und das letzte Mal */}
        <View style={{ gap: 6 }}>
          <Text variant="display" accessibilityRole="header">{ex.name}</Text>
          <Text variant="muted">{L.BLOCK_LABEL[slot.block]}{step.total > 1 ? ` · ${status.label}` : ''}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: 6 }}>
            <TargetFigure parts={parts} size={34} align="left" />
            {last ? <Text variant="muted" style={{ marginBottom: parts.perSide ? 20 : 4 }}>{tr('training.tech.last', { sets: last })}</Text> : null}
          </View>
        </View>

        <View style={{ width: '100%', aspectRatio: 1.25, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: color.card }}>
          <ExerciseMedia exercise={ex} label={tr('training.focus.movement', { name: ex.name })} style={{ width: '100%', height: '100%', borderRadius: 0 }} />
        </View>
        {video ? (
          <View style={{ alignItems: 'flex-start' }}>
            <Button size="sm" icon="external" title={tr('training.tech.video')} label={tr('training.tech.videoLabel')}
              onPress={() => void WebBrowser.openBrowserAsync(`https://www.youtube.com/results?search_query=${encodeURIComponent(video)}`)} />
          </View>
        ) : null}

        {ex.cues?.length ? (
          <Block title={tr('training.tech.cues')}>
            {ex.cues.map((c, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 14 }}>
                <Text style={{ width: 12, fontFamily: font.display, fontSize: 16, lineHeight: 22, color: color.muted }}>{i + 1}</Text>
                <Text variant="body" style={{ flex: 1 }}>{c}</Text>
              </View>
            ))}
          </Block>
        ) : null}
        <Block title={tr('training.tech.setup')}><Text variant="body" selectable>{ex.technique.setup}</Text></Block>
        <Block title={tr('training.tech.execution')}><Text variant="body" selectable>{ex.technique.execution}</Text></Block>
        {faults.length > 0 && (
          <Block title={tr('training.tech.faults')}>
            {faults.map(f => (
              <View key={f} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                <View style={{ marginTop: 3 }}><Icon name="close" size={14} color={color.muted} /></View>
                <Text variant="body" style={{ flex: 1 }}>{f}</Text>
              </View>
            ))}
          </Block>
        )}
        {scaling && (
          <Block title={tr('training.tech.scaling')}>
            {scaling.easier ? <Text variant="body"><Text variant="body" style={{ fontFamily: font.bodyBold }}>{tr('training.tech.easier')} </Text>{scaling.easier}</Text> : null}
            {scaling.harder ? <Text variant="body"><Text variant="body" style={{ fontFamily: font.bodyBold }}>{tr('training.tech.harder')} </Text>{scaling.harder}</Text> : null}
            {scaling.rest ? <Text variant="body">{scaling.rest}</Text> : null}
          </Block>
        )}

        {/* nächste Stufe: Stand der 2 Einheiten, Name, Regel im Wortlaut */}
        {step.next && (
          <Block title={tr('training.tech.nextStage')}>
            <View style={{ padding: 16, gap: 10, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: color.card, borderWidth: 1, borderColor: color.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <Text variant="title" style={{ flex: 1 }} numberOfLines={2}>{step.next.name}</Text>
                <Text variant="small" style={status.accent ? { color: color.accent, fontFamily: font.bodySemi } : undefined}>{status.detail}</Text>
              </View>
              <Segments total={status.needed} done={status.done} current={false} />
              {rule ? <Text variant="small">{rule}</Text> : null}
            </View>
          </Block>
        )}
        {step.total > 1 && (
          <Button icon="list" block title={tr('training.tech.ladder')} style={{ marginTop: space.sm }}
            onPress={() => router.push({ pathname: '/progression/[pid]', params: { pid: slot.pid, step: ex.id } })} />
        )}
      </SheetScreen>
    </>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10, marginTop: space.sm }}>
      <Text variant="eyebrow" accessibilityRole="header">{title}</Text>
      {children}
    </View>
  )
}

