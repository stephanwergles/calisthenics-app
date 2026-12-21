/* Zeilen und Karten des Skills-Tabs. Skill-Zeilen und Ziel-Karten sind Links mit nativer
   Vorschau (lange drücken) und Kontextmenü (Ziel setzen/entfernen); Tippen schiebt die Skill-Seite.
   Fortschritt in der gemeinsamen Stufen-Sprache: Ziel-Karten mit Stufen-Segmenten und dem nächsten
   Schritt, lange Listen neutral mit „2/3“ und Punkten (kein Volt, keine Prozent). */
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import { Link, router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { platform } from '@lever/core/platform.ts'
import type { Exercise } from '@lever/domain/model.ts'
import { color, font, Icon, MenuLink, Segments, sf, Text } from '@/ui'
import { Pic, StageCount } from './shared'

/** Pressable, das die Props von Link (asChild) durchreicht */
function Tap({ style, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" {...rest}
      style={[{ backgroundColor: 'transparent' }, style]} />
  )
}

/** Kontextmenü eines Skills: Ziel an/aus */
function GoalMenu({ goal, full, onToggle }: { goal: boolean; full: boolean; onToggle: (on: boolean) => void }) {
  return (
    <Link.Menu>
      <Link.MenuAction icon={sf(goal ? 'minus' : 'target') as never} disabled={!goal && full} onPress={() => onToggle(!goal)}>
        {goal ? tr('skills.removeGoal') : full ? tr('skills.goalsFull') : tr('skills.setGoal')}
      </Link.MenuAction>
    </Link.Menu>
  )
}

const tapHaptic = () => platform().signals.haptic('tap')

/** Zeile in „Alle Skills“: Standbild, Name (+ Ziel), aktuelle Übung, rechts „2/3“ mit Punkten.
    Noch nicht trainierbar (Voraussetzung fehlt, nicht begonnen): „Erst noch: …“ und Schloss. */
export function SkillRow({ card, full, still, stage, onToggleGoal }: {
  card: L.SkillCard; full: boolean; still?: Exercise; stage: { stage: number; total: number } | null; onToggleGoal: (on: boolean) => void
}) {
  const locked = !card.reached && !card.started && card.missing.length > 0
  const open = !locked && !card.reached && card.missing.length > 0
  const sub = card.reached ? tr('skills.reachedSub') : locked ? tr('skills.reason.missing', { list: card.missing.join(', ') }) : card.current
  const label = [card.skill.name, card.goal ? tr('skills.goalBadge') : '', sub, open ? tr('skills.prereqOpenShort') : '',
    locked ? tr('skills.notTrainable') : stage ? tr('ui.stage', { i: stage.stage, n: stage.total }) : ''].filter(Boolean).join(', ')
  return (
    <MenuLink href={{ pathname: '/skill/[id]', params: { id: card.skill.id } }} onPress={tapHaptic} preview
      menu={<GoalMenu goal={card.goal} full={full} onToggle={onToggleGoal} />}>
      <Tap accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 14, paddingRight: 12, minHeight: 80 }}>
        <Pic exercise={still} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text variant="title" style={{ fontSize: 20, lineHeight: 22, flexShrink: 1 }}>{card.skill.name}</Text>
            {card.goal && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Icon name="target" size={13} color={color.done} />
                <Text style={{ fontFamily: font.bodySemi, fontSize: 13, lineHeight: 16, color: color.done }}>{tr('skills.goalBadge')}</Text>
              </View>
            )}
          </View>
          <Text variant="small" numberOfLines={2} style={{ fontSize: 14 }}>{sub}</Text>
          {open && <Text variant="small" style={{ fontSize: 14 }}>{tr('skills.prereqOpenShort')}</Text>}
        </View>
        {locked ? <Icon name="lock" size={16} color={color.muted} />
          : stage && stage.total > 1 ? <StageCount stage={stage.stage} total={stage.total} reached={card.reached} />
          : card.reached ? <Icon name="checkCircle" size={20} color={color.done} /> : null}
        <Icon name="right" size={13} color={color.muted} />
      </Tap>
    </MenuLink>
  )
}

/** Ziel als Karte: Standbild, Name und „Stufe 2/3“, Stufen-Segmente, der nächste Schritt
    („Noch 1× bis Stufe 3“ in Volt bzw. „0 von 2 Einheiten bis Stufe 3“), darunter die aktuelle Übung */
export function GoalCard({ id, name, still, current, status, reached, onRemove }: {
  id: string; name: string; still?: Exercise; current: string; status?: L.StageStatus; reached: boolean; onRemove: () => void
}) {
  const next = !status || reached || !status.detail ? null
    : status.accent ? status.detail : tr('skills.toStage', { detail: status.detail, i: status.stage + 1 })
  return (
    <MenuLink href={{ pathname: '/skill/[id]', params: { id } }} onPress={tapHaptic} preview
      menu={<GoalMenu goal full onToggle={onRemove} />}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={[name, status ? tr('ui.stage', { i: status.stage, n: status.total }) : null, reached ? tr('skills.reachedSub') : next, reached ? null : current].filter(Boolean).join(', ')}
        style={{
          flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingLeft: 14, paddingRight: 12, borderRadius: 20, borderCurve: 'continuous',
          backgroundColor: color.card, borderWidth: 1, borderColor: color.line,
        }}>
        <Pic exercise={still} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <Text variant="title" numberOfLines={1} style={{ fontSize: 21, flexShrink: 1 }}>{name}</Text>
            {status && <Text style={{ fontFamily: font.display, fontSize: 17, lineHeight: 20, color: color.text }}>{reached ? tr('skills.reachedBadge') : status.label}</Text>}
          </View>
          {status && <Segments total={status.total} done={reached ? status.total : status.stage - 1} current={!reached} height={6} style={{ marginTop: 9, marginBottom: 8 }} />}
          {next && <Text style={{ fontFamily: font.bodySemi, fontSize: 14, lineHeight: 18, color: status?.accent ? color.accent : color.text }}>{next}</Text>}
          <Text variant="small" numberOfLines={2} style={{ fontSize: 14 }}>{reached ? tr('skills.reachedSub') : current}</Text>
        </View>
        <Icon name="right" size={13} color={color.muted} />
      </Pressable>
    </MenuLink>
  )
}

/** Leiter öffnen; `step` klappt diese Stufe gleich auf (z. B. die geforderte Stufe einer Voraussetzung) */
export const openLadder = (pid: string, step?: string) => { tapHaptic(); router.push({ pathname: '/progression/[pid]', params: step ? { pid, step } : { pid } }) }

/** Zeile einer Progression (Grundlagen, Ergänzung, Suche): öffnet die Leiter als Modal. Mit Standbild,
    wenn `exercise` gesetzt ist; rechts „2/3“ mit Punkten, wenn `stage` gesetzt ist. */
export function ProgressionRow({ pid, name, sub, exercise, step, stage }: {
  pid: string; name: string; sub?: string; exercise?: Exercise; step?: string; stage?: { stage: number; total: number }
}) {
  return (
    <Tap accessibilityLabel={[name, sub, stage ? tr('ui.stage', { i: stage.stage, n: stage.total }) : null].filter(Boolean).join(', ')} onPress={() => openLadder(pid, step)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: exercise ? 12 : 10, paddingLeft: exercise ? 14 : 16, paddingRight: 12, minHeight: exercise ? 80 : 60 }}>
      {exercise && <Pic exercise={exercise} />}
      <View style={{ flex: 1, gap: 2 }}>
        {exercise
          ? <Text variant="title" style={{ fontSize: 20, lineHeight: 22 }}>{name}</Text>
          : <Text variant="label" style={{ fontSize: 16 }}>{name}</Text>}
        {sub ? <Text variant="small" numberOfLines={2} style={{ fontSize: 14 }}>{sub}</Text> : null}
      </View>
      {stage && stage.total > 1 && <StageCount stage={stage.stage} total={stage.total} />}
      <Icon name="right" size={13} color={color.muted} />
    </Tap>
  )
}
