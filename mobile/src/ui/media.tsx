/* Übung zeigen: 3D-Figur (public/3d, gebündelt über src/media/clips.generated.ts), sonst die
   Kreide-Skizze aus v1 (src/seed/sketches.json), sonst ein Symbol. Kacheln und Listen zeigen das
   Standbild (public/clip-stills) – eine 3D-Ansicht je Zeile wäre zu teuer.
   Die Bewegung läuft dreimal und bleibt dann in der Schlüsselposition stehen (Strom sparen);
   Tippen spielt sie wieder ab. Mit „Bewegung reduzieren“ nur die Schlüsselposition.
   Kein Video mehr: ein Videoplayer übernimmt auf iOS die Audio-Sitzung und pausierte beim
   Übungswechsel ab und an die Musik im Hintergrund. */
import { useState } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { SvgXml } from 'react-native-svg'
import type { Exercise } from '@lever/domain/model.ts'
import sketches from '@lever/seed/sketches.json'
import { FIGURE, MOVES, STILLS } from '@/media/clips.generated'
import { Figure3D } from './figure3d'
import { Icon } from './icon'
import { color, radius } from './theme'

const SKETCHES = sketches as Record<string, string>
/** 3D-Bewegung vorhanden */
export const hasClip = (id: string) => !!FIGURE && id in MOVES
export const hasStill = (id: string) => id in STILLS

/** v1-Skizze: CSS-Klassen (f = Figur, a = Gerät) in SVG-Attribute übersetzen */
function sketchXml(id: string) {
  const inner = SKETCHES[id]
  if (!inner) return null
  const body = inner
    .replace(/class="f"/g, `stroke="${color.chalk}" stroke-width="5" fill="none"`)
    .replace(/class="a"/g, `stroke="${color.accent}" stroke-width="4" fill="none"`)
  return `<svg viewBox="0 0 120 90" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
}

export function Sketch({ id, style }: { id?: string; style?: StyleProp<ViewStyle> }) {
  const xml = id ? sketchXml(id) : null
  if (!xml) return null
  return <View style={style} accessibilityElementsHidden><SvgXml xml={xml} width="100%" height="100%" /></View>
}

/** Standbild (Kacheln, Listen): Bild aus clip-stills, sonst Skizze, sonst Symbol */
export function ExerciseStill({ exercise, style, size = 30 }: { exercise: Exercise; style?: StyleProp<ViewStyle>; size?: number }) {
  const still = STILLS[exercise.id]
  const box: ViewStyle = { overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' }
  if (still) return (
    <View style={[box, style]} accessibilityElementsHidden>
      <Image source={still} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition={{ top: '20%' }} transition={150} />
    </View>
  )
  const xml = sketchXml(exercise.media?.sketch ?? '')
  return (
    <View style={[box, style]} accessibilityElementsHidden>
      {xml ? <View style={{ width: '80%', height: '70%' }}><SvgXml xml={xml} width="100%" height="100%" /></View> : <Icon name="figure" size={size} color={color.muted} />}
    </View>
  )
}

const RUNS = 3
/** Großes Übungsbild: 3D-Figur, sonst Standbild/Skizze. `interactive` = drehen und zoomen
    (im Training aus, dort wechselt Wischen die Übung). Kann die Figur nicht laden: Standbild. */
export function ExerciseMedia({ exercise, style, label, interactive = true }: { exercise: Exercise; style?: StyleProp<ViewStyle>; label?: string; interactive?: boolean }) {
  const move = MOVES[exercise.id]
  const [failed, setFailed] = useState(false)
  if (!move || !FIGURE || failed) return <ExerciseStill exercise={exercise} style={[{ borderRadius: radius.card }, style]} size={44} />
  return (
    <View style={[{ overflow: 'hidden', borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: color.card }, style]}>
      <Figure3D key={exercise.id} source={move.source} figure={FIGURE} camera={move.camera} runs={RUNS} interactive={interactive}
        label={label ?? exercise.name} style={{ flex: 1 }} onError={() => setFailed(true)} />
    </View>
  )
}
