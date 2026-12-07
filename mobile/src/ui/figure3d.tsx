/* Übung als 3D-Figur statt Video: three.js auf WebGPU (react-native-webgpu → Metal/Vulkan).
   Drehbar um die Figur (horizontal frei, vertikal begrenzt), Zoom begrenzt, Volt-Gegenlicht, weicher
   Bodenschatten als Textur statt Schattenberechnung (spart Akku). Die Figur liegt einmal vor
   (figure.glb), je Übung nur Bewegung und Geräte (anim/<id>.glb, wenige KB) samt Kamera aus index.json. */
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, AppState, PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native'
import { useIsFocused } from 'expo-router'
import { Asset } from 'expo-asset'
import { File } from 'expo-file-system'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { Canvas, type CanvasRef } from 'react-native-webgpu'
import * as THREE from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { color } from './theme'
import { Icon } from './icon'
import { t } from '@lever/core/i18n/index.ts'

let reduceMotion = false
void AccessibilityInfo.isReduceMotionEnabled().then(v => { reduceMotion = v }).catch(() => undefined)

/* Hermes hat kein TextDecoder – GLTFLoader braucht ihn für den JSON-Teil der GLB */
if (typeof (globalThis as { TextDecoder?: unknown }).TextDecoder === 'undefined') {
  class Utf8Decoder {
    decode(input?: ArrayBuffer | ArrayBufferView) {
      if (!input) return ''
      const b = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      let out = '', i = 0
      while (i < b.length) {
        const c = b[i++]
        if (c < 0x80) out += String.fromCharCode(c)
        else if (c < 0xe0) out += String.fromCharCode(((c & 0x1f) << 6) | (b[i++] & 0x3f))
        else if (c < 0xf0) out += String.fromCharCode(((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f))
        else out += String.fromCodePoint(((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f))
      }
      return out
    }
  }
  ;(globalThis as { TextDecoder?: unknown }).TextDecoder = Utf8Decoder
}

const cache = new Map<number, Promise<GLTF>>()
/** GLB aus dem App-Bündel laden (einmal pro Datei, danach aus dem Speicher) */
function loadGlb(mod: number): Promise<GLTF> {
  let p = cache.get(mod)
  if (!p) {
    p = (async () => {
      const asset = Asset.fromModule(mod)
      await asset.downloadAsync()
      const uri = asset.localUri ?? asset.uri
      // Datei auf dem Gerät; im Dev-Build kommt das Asset per HTTP von Metro
      const buf = uri.startsWith('http') ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer()
      const gltf = await new Promise<GLTF>((ok, fail) => new GLTFLoader().parse(buf, '', ok, fail))
      gltf.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) dequantize((o as THREE.Mesh).geometry) })
      return gltf
    })()
    p.catch(() => cache.delete(mod))
    cache.set(mod, p)
  }
  return p
}

/** Quantisierte Attribute (KHR_mesh_quantization: int16-Positionen, uint8-Gewichte) in Float32 bzw.
    Uint16 umrechnen – WebGPU kennt Formate wie snorm16x3 nicht. Einmal beim Laden, wenige KB. */
function dequantize(geo: THREE.BufferGeometry) {
  // auch verschachtelte Attribute (byteStride in der GLB) – deshalb komponentenweise über getX/getY/…
  const get = ['getX', 'getY', 'getZ', 'getW'] as const
  for (const [name, attr] of Object.entries(geo.attributes) as [string, THREE.BufferAttribute][]) {
    const interleaved = (attr as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute
    if (attr.array instanceof Float32Array && !attr.normalized && !interleaved) continue
    if (name === 'skinIndex' && attr.array instanceof Uint16Array && !interleaved) continue
    const out = name === 'skinIndex' ? new Uint16Array(attr.count * attr.itemSize) : new Float32Array(attr.count * attr.itemSize)
    for (let i = 0; i < attr.count; i++) for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr[get[c]](i)
    geo.setAttribute(name, new THREE.BufferAttribute(out, attr.itemSize))
  }
}

let device: Promise<GPUDevice> | null = null
const getDevice = () => (device ??= navigator.gpu.requestAdapter().then(a => {
  if (!a) throw new Error('Kein WebGPU-Adapter')
  return a.requestDevice()
}))

/** weicher runder Schatten als Textur – statt Shadow-Map */
function blobShadow() {
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2)
    data.set([0, 0, 0, Math.round(Math.max(0, 1 - d) ** 1.6 * 150)], (y * n + x) * 4)
  }
  const tex = new THREE.DataTexture(data, n, n)
  tex.needsUpdate = true
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

/* Begrenzer: horizontal frei, vertikal nur leicht von oben/unten, Zoom 0,7–1,5 × Abstand */
const POLAR_MIN = THREE.MathUtils.degToRad(60)
const POLAR_MAX = THREE.MathUtils.degToRad(96)
const ZOOM_MIN = 0.7, ZOOM_MAX = 1.5

/* Sparbetrieb: höchstens 2× Pixeldichte (3× kostet 2,25× so viele Pixel, sichtbar kaum anders),
   30 Bilder/s für die Bewegung (die Clips haben 24), 60 nur während man dreht oder zoomt */
const MAX_DPR = 2
const FRAME_IDLE = 1 / 30, FRAME_TOUCH = 1 / 60

export interface Figure3DCamera {
  target: [number, number, number]; position?: [number, number, number]; distance: number; fov: number
  /** Ausdehnung über die ganze Bewegung – damit passt der Abstand zu jedem Seitenverhältnis */
  bounds?: { min: [number, number, number]; max: [number, number, number] }
}
export interface Figure3DProps {
  /** Bewegung (+ Geräte) der Übung; ohne figure eine volle GLB mit Figur */
  source: number
  figure?: number
  /** Kamera aus der Pipeline (index.json) – sonst aus der Bounding-Box */
  camera?: Figure3DCamera
  style?: StyleProp<ViewStyle>
  /** drehen und zoomen (im Training aus – dort wechselt Wischen die Übung) */
  interactive?: boolean
  paused?: boolean
  /** Durchläufe, danach steht die Figur in der Schlüsselposition (Strom sparen); Tippen spielt wieder ab.
      Mit „Bewegung reduzieren“ steht sie von Anfang an. Ohne Angabe: Endlosschleife */
  runs?: number
  label?: string
  onError?: (e: unknown) => void
}

function startView(cam?: Figure3DCamera) {
  if (!cam?.position) return { azimuth: THREE.MathUtils.degToRad(20), polar: THREE.MathUtils.degToRad(82), zoom: 1 }
  const d = new THREE.Vector3(...cam.position).sub(new THREE.Vector3(...cam.target))
  const s = new THREE.Spherical().setFromVector3(d)
  return { azimuth: s.theta, polar: THREE.MathUtils.clamp(s.phi, POLAR_MIN, POLAR_MAX), zoom: 1 }
}

export function Figure3D({ source, figure, camera: cam, style, interactive = true, paused, runs, label, onError }: Figure3DProps) {
  const ref = useRef<CanvasRef>(null)
  // Kamera als Kugelkoordinaten um den Mittelpunkt; Startwinkel aus der Kameraposition der Pipeline
  const view = useRef(startView(cam))
  const start = useRef({ azimuth: 0, polar: 0, zoom: 1 })
  // nicht rendern, wenn pausiert, der Screen verdeckt ist oder die App im Hintergrund – dann steht die Schleife still
  const focused = useIsFocused()
  // nach `runs` Durchläufen (oder sofort bei „Bewegung reduzieren“) steht die Figur – Tippen startet neu
  const [stopped, setStopped] = useState(() => !!runs && reduceMotion)
  const restart = useRef<(() => void) | null>(null)
  const pausedRef = useRef(!!paused); pausedRef.current = !!paused || !focused || stopped
  const touching = useRef(false)
  const dirty = useRef(true)
  if (pausedRef.current) dirty.current = true // beim Pausieren noch ein Bild mit aktuellem Stand

  useEffect(() => {
    let disposed = false
    let renderer: THREE.WebGPURenderer | null = null
    let appState: { remove(): void } | null = null
    ;(async () => {
      try {
        const context = ref.current?.getContext('webgpu')
        if (!context) throw new Error('Kein WebGPU-Kontext')
        const canvas = context.canvas as unknown as { width: number; height: number; clientWidth: number; clientHeight: number }
        const dpr = Math.min(PixelRatio.get(), MAX_DPR)
        canvas.width = Math.round(canvas.clientWidth * dpr)
        canvas.height = Math.round(canvas.clientHeight * dpr)
        const dev = await getDevice()
        if (disposed) return
        const gl = new THREE.WebGPURenderer({ antialias: true, alpha: true, canvas: context.canvas as never, context: context as never, device: dev })
        renderer = gl
        await gl.init()
        if (disposed) { gl.dispose(); return }   // beim Wechsel während des Ladens: nichts liegen lassen
        gl.setClearColor(0x000000, 0)

        const scene = new THREE.Scene()
        // Licht: weiches Grundlicht, Hauptlicht von vorn-oben, Volt-Gegenlicht von hinten
        scene.add(new THREE.HemisphereLight(0xffffff, 0x202020, 1.1))
        const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(1.5, 3, 2.5); scene.add(key)
        const rim = new THREE.DirectionalLight(new THREE.Color(color.accent), 2.4); rim.position.set(-2, 2.2, -3); scene.add(rim)

        const anim = await loadGlb(source)
        const base = figure ? await loadGlb(figure) : anim
        if (disposed) return
        const root = new THREE.Group()
        const body = cloneSkinned(base.scene)
        root.add(body)
        if (figure) {
          // Geräte der Übung dazu (ihre Knochen-Kopie bleibt unsichtbar – die Figur bringt das Skelett)
          const props = cloneSkinned(anim.scene)
          props.traverse(o => { if ((o as THREE.Bone).isBone) o.visible = false })
          root.add(props)
        }
        scene.add(root)
        const mixer = new THREE.AnimationMixer(root)
        for (const clip of anim.animations) mixer.clipAction(clip).play()
        // Schlüsselposition liegt in der Mitte des Loops (lever.py legt sie dorthin, wie das Vorschaubild)
        const length = Math.max(0, ...anim.animations.map(a => a.duration)) || 2
        const keyPose = () => { mixer.setTime(length / 2); dirty.current = true }
        let played = 0
        if (runs && reduceMotion) keyPose(); else mixer.update(0)
        restart.current = () => { played = 0; mixer.setTime(0); dirty.current = true; setStopped(false) }

        const box = new THREE.Box3().setFromObject(body)
        const size = box.getSize(new THREE.Vector3())
        const b = cam?.bounds ? new THREE.Box3(new THREE.Vector3(...cam.bounds.min), new THREE.Vector3(...cam.bounds.max)) : box
        const center = b.getCenter(new THREE.Vector3())
        const shadow = blobShadow()
        shadow.scale.setScalar(Math.max(size.x, size.z, 0.6) * 1.6)
        shadow.position.set(center.x, 0.002, center.z) // Boden liegt in der Pipeline bei y = 0
        scene.add(shadow)

        const w = canvas.width, h = canvas.height
        const fov = cam?.fov ?? 32
        const camera = new THREE.PerspectiveCamera(fov, w / h, 0.05, 50)
        // Abstand so, dass die Bewegung in Höhe und (aus jeder Richtung) in der Breite ins Bild passt
        const ext = b.getSize(new THREE.Vector3())
        const halfW = Math.hypot(ext.x, ext.z) / 2, halfH = ext.y / 2
        const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2)), tanH = tanV * (w / h)
        const dist = Math.max(halfH / tanV, halfW / tanH) * 1.12 + halfW

        let last = performance.now(), active = AppState.currentState === 'active'
        appState = AppState.addEventListener('change', s => { active = s === 'active'; last = performance.now() })
        gl.setAnimationLoop(() => {
          if (!active) return
          const now = performance.now(), dt = (now - last) / 1000
          const moving = !pausedRef.current
          // nichts zu tun: pausiert und keine Geste → kein Bild
          if (!moving && !touching.current && !dirty.current) { last = now; return }
          if (dt < (touching.current ? FRAME_TOUCH : FRAME_IDLE) - 0.004) return
          last = now
          dirty.current = false
          if (moving) {
            const step = Math.min(dt, 0.1)
            played += step
            if (runs && played >= runs * length) { keyPose(); setStopped(true) } else mixer.update(step)
          }
          const v = view.current, r = dist * v.zoom
          camera.position.set(
            center.x + r * Math.sin(v.polar) * Math.sin(v.azimuth),
            center.y + r * Math.cos(v.polar),
            center.z + r * Math.sin(v.polar) * Math.cos(v.azimuth),
          )
          camera.lookAt(center)
          gl.render(scene, camera)
          context.present()
        })
      } catch (e) { if (!disposed) onError?.(e) }
    })()
    return () => {
      disposed = true
      restart.current = null
      appState?.remove()
      renderer?.setAnimationLoop(null)
      renderer?.dispose()
    }
  }, [source, figure]) // eslint-disable-line react-hooks/exhaustive-deps

  const begin = () => { start.current = { ...view.current }; touching.current = true }
  const end = () => { touching.current = false; dirty.current = true }
  const pan = Gesture.Pan().enabled(interactive).minDistance(4).onStart(begin).onFinalize(end)
    .onUpdate(e => {
      const v = view.current
      v.azimuth = start.current.azimuth - e.translationX * 0.012
      v.polar = THREE.MathUtils.clamp(start.current.polar - e.translationY * 0.008, POLAR_MIN, POLAR_MAX)
    }).runOnJS(true)
  const pinch = Gesture.Pinch().enabled(interactive).onStart(begin).onFinalize(end)
    .onUpdate(e => { view.current.zoom = THREE.MathUtils.clamp(start.current.zoom / e.scale, ZOOM_MIN, ZOOM_MAX) }).runOnJS(true)
  const tap = Gesture.Tap().enabled(!!runs && stopped).onEnd(() => restart.current?.()).runOnJS(true)

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pan, pinch, tap)}>
      <View style={style} accessible accessibilityRole="image" accessibilityLabel={stopped && label ? t('app.replay', { label }) : label}>
        <Canvas ref={ref} style={{ flex: 1 }} />
        {stopped && (
          <View pointerEvents="none" style={{ position: 'absolute', right: 12, bottom: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="undo" size={16} />
          </View>
        )}
      </View>
    </GestureDetector>
  )
}
