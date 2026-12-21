/* Pause als eigener Screen über dem Training (Web: RestOverlay): oben „Zur Übung“ (Timer läuft
   weiter) und der letzte Satz als Korrektur-Pille, in der Mitte der Ring mit großen Ziffern und
   −15/+15 s direkt darunter, unten das Ziel des nächsten Satzes als größte Zeile und „Satz 3
   starten“. Bei 0:00 bleibt der Screen offen: Ring voll, „Los!“, Überzeit „+0:12“, Hauptknopf Volt.
   Die letzten drei Sekunden kündigt Haptik an (Ton und Blinken wie bisher). */
import { useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, { cancelAnimation, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import * as L from '@lever/core/logic.ts'
import type { RestTimer } from '@lever/core/useRestTimer.ts'
import { platform } from '@lever/core/platform.ts'
import { t as tr } from '@lever/core/i18n/index.ts'
import { useApp } from '@/state/app'
import { Button, color, CountdownRing, ExerciseStill, font, GUTTER, radius, Text } from '@/ui'

/** zuletzt gespeicherter Satz (für die Korrektur-Pille in der Pause) – setzt das Erfassungs-Sheet */
export const lastSaved: { current: { pid: string; set: number } | null } = { current: null }

/** Haptik in den letzten drei Sekunden der Pause (expo-haptics über platform().signals) */
export function useRestHaptics(rest: RestTimer) {
  useEffect(() => {
    if (rest.running && rest.remaining >= 1 && rest.remaining <= 3) platform().signals.haptic('tap')
  }, [rest.running, rest.remaining])
}

export function RestScreen({ endedAt }: { endedAt: number | null }) {
  const { rest, setRestView, slots, focus, pick, finish } = useApp()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const next = L.upNext(slots, focus)
  const close = () => setRestView(null)
  const ended = !rest.running
  const left = rest.running ? rest.remaining : 0
  const size = Math.min(width - 2 * GUTTER - 60, height * 0.34, 300)

  // Überzeit nach 0:00, sekundengenau
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ended) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [ended])
  const over = ended && endedAt ? Math.max(0, Math.floor((now - endedAt) / 1000)) : 0

  // Klingeln: Ring pulsiert (optisches Signal, falls der Ton stumm ist)
  const pulse = useSharedValue(1)
  useEffect(() => {
    if (rest.ringing) pulse.set(withRepeat(withTiming(0.35, { duration: 420 }), -1, true))
    else { cancelAnimation(pulse); pulse.set(1) }
  }, [rest.ringing, pulse])
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.get() }))

  // letzter Satz: antippbar zum Korrigieren, Notiz dazu
  const saved = lastSaved.current
  const savedSlot = saved ? slots.find(s => s.pid === saved.pid) : undefined
  const savedSet = savedSlot?.sets.find(x => x.set === saved?.set)
  const editSet = (note?: boolean) => {
    if (!savedSlot || !savedSet) return
    router.push({ pathname: '/set', params: { pid: savedSlot.pid, setNo: String(savedSet.set), ...(note ? { note: '1' } : {}) } })
  }
  const reach = savedSet && savedSlot ? L.setReach(savedSet.value, savedSlot.step.target) : null

  const sameExercise = !!next && next.slot.pid === saved?.pid
  const nextEx = next?.slot.step.exercise
  const nextTarget = next ? L.targetParts(next.slot.step.target, next.slot.step.exercise, next.slot.planned) : null
  const lastSame = next?.slot.last?.sets.find(x => x.set === next.setNo)

  const go = () => {
    platform().signals.haptic('tap')
    rest.stop()
    if (next && !sameExercise) pick(next.slot.pid)
    close()
  }
  const plus = () => { if (rest.running) rest.shift(15); else rest.start(15) }

  return (
    <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, {
        backgroundColor: color.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10, paddingHorizontal: GUTTER, gap: 14,
      }]}>
      {/* oben: zurück zur Übung (wie ein Player minimieren), „Pause“ grau */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Button icon="down" title={tr('training.pause.toExercise')} onPress={close} />
        {!ended && <Text variant="eyebrow" accessibilityRole="header">{tr('training.rest.title')}</Text>}
      </View>

      {savedSlot && savedSet ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button icon="edit" style={{ flex: 1 }} title={tr('training.pause.lastSet', { set: savedSet.set, value: L.fmtSetAmount(savedSet, savedSlot.step.exercise) })}
              label={tr('training.pause.lastSetEdit', { set: savedSet.set, value: L.fmtSetAmount(savedSet, savedSlot.step.exercise) })} onPress={() => editSet()} />
            <Button icon="note" style={{ flex: 1 }} title={tr('training.pause.noteSet', { set: savedSet.set })} onPress={() => editSet(true)} />
          </View>
          {reach === 'top' ? <Text variant="small">{tr('training.pause.top')}</Text> : null}
        </View>
      ) : null}

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22 }}>
        <Animated.View style={pulseStyle}>
          <CountdownRing size={size} stroke={ended ? 18 : 12} end={ended ? null : rest.end} totalMs={rest.total * 1000}>
            {ended && <View style={{ position: 'absolute', width: size - 36, height: size - 36, borderRadius: size, backgroundColor: color.accentDim }} />}
            <View style={{ alignItems: 'center' }} accessible accessibilityRole="timer"
              accessibilityLabel={ended ? `${tr('training.rest.goNow')} ${over ? tr('training.pause.overtime', { time: L.fmtClock(over) }) : ''}` : tr('training.rest.remaining', { time: L.fmtClock(left) })}>
              <Text style={{ fontFamily: font.displayBlack, fontSize: ended ? size * 0.3 : size * 0.4, lineHeight: ended ? size * 0.32 : size * 0.42, color: color.text, fontVariant: ['tabular-nums'] }}>
                {ended ? tr('training.rest.goNow') : L.fmtClock(left)}
              </Text>
              {ended
                ? (over > 0 ? <Text style={{ fontFamily: font.display, fontSize: 24, lineHeight: 28, color: color.muted, fontVariant: ['tabular-nums'] }}>+{L.fmtClock(over)}</Text> : null)
                : <Text variant="muted">{tr('training.rest.of', { time: L.fmtClock(rest.total) })}</Text>}
            </View>
          </CountdownRing>
        </Animated.View>
        {/* Feinjustierung direkt am Ring, gleicher Schritt; nach 0:00 verlängert +15 s weiter */}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button size="lg" variant={ended ? 'ghost' : 'secondary'} style={{ width: 140 }} title="−15 s" label={tr('training.pause.less')} disabled={ended} onPress={() => rest.shift(-15)} />
          <Button size="lg" style={{ width: 140 }} title="+15 s" label={tr('training.pause.more')} onPress={plus} />
        </View>
      </View>

      {/* was gleich kommt: Ziel als größte Zeile; Bild nur vor einer neuen Übung */}
      {next && nextTarget && nextEx ? (
        <View style={{ alignItems: 'center', gap: 4 }} accessible>
          {!sameExercise && <ExerciseStill exercise={nextEx} style={{ width: 96, height: 96, borderRadius: radius.xl, marginBottom: 6 }} />}
          <Text variant="eyebrow" style={{ fontSize: 11, textAlign: 'center' }}>
            {sameExercise
              ? tr(ended ? 'training.pause.now' : 'training.pause.next', { set: next.setNo, planned: next.slot.planned })
              : tr(ended ? 'training.pause.nowExercise' : 'training.pause.nextExercise', { name: nextEx.name })}
          </Text>
          <Text style={{ fontFamily: font.displayBlack, fontSize: 40, lineHeight: 44, color: color.text, textAlign: 'center' }}>
            {nextTarget.perSet}{nextTarget.perSide ? <Text style={{ fontFamily: font.displaySemi, fontSize: 20, color: color.text }}> {tr('training.perSide')}</Text> : null}
          </Text>
          {lastSame ? <Text variant="small">{tr('training.pause.lastTime', { value: L.fmtSet(lastSame, nextEx) })}</Text> : null}
        </View>
      ) : null}

      {next
        ? <Button variant={ended ? 'primary' : 'outline'} size="lg" block icon="play" onPress={go}
            title={sameExercise ? tr('training.pause.start', { set: next.setNo }) : tr('training.pause.startExercise', { name: next.slot.step.exercise.name })} />
        : <Button variant={ended ? 'primary' : 'outline'} size="lg" block icon="check" title={tr('training.focus.finish')} onPress={finish} />}
    </Animated.View>
  )
}
