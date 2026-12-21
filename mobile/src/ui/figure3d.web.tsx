/* Web-Ersatz (nur für die Browser-Fassung der Screens, z. B. für Paraframe): kein WebGPU-Renderer –
   meldet sich als nicht verfügbar, die Aufrufer zeigen dann das Standbild. */
import { useEffect } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

export interface Figure3DCamera {
  target: [number, number, number]; position?: [number, number, number]; distance: number; fov: number
  bounds?: { min: [number, number, number]; max: [number, number, number] }
}
export interface Figure3DProps {
  source: number; figure?: number; camera?: Figure3DCamera; style?: StyleProp<ViewStyle>
  interactive?: boolean; paused?: boolean; runs?: number; label?: string; onError?: (e: unknown) => void
}
export function Figure3D({ onError }: Figure3DProps) {
  useEffect(() => { onError?.(new Error('3D im Browser nicht verfügbar')) }, [onError])
  return null
}
