/* Erzeugt src/media/clips.generated.ts: require()-Tabellen der 3D-Bewegungen (public/3d, aus
   art/blender/export3d.sh) und der Standbilder (public/clip-stills). Metro bündelt nur, was statisch
   require()t wird – deshalb diese generierte Datei statt dynamischer Pfade. Kamera und Dauer je Übung
   stehen direkt mit drin (aus public/3d/index.json), damit die App keine JSON-Datei laden muss.
   Läuft automatisch aus app.config.ts (start, prebuild, EAS) und per `npm run media`. */
const fs = require('fs')
const path = require('path')

const pub = path.resolve(__dirname, '../../public')
const out = path.resolve(__dirname, '../src/media/clips.generated.ts')

function list(dir, ext) {
  try { return fs.readdirSync(path.join(pub, dir)).filter(f => f.endsWith(ext)).map(f => f.slice(0, -ext.length)).sort() } catch { return [] }
}

function generate() {
  let index = { exercises: {} }
  try { index = JSON.parse(fs.readFileSync(path.join(pub, '3d/index.json'), 'utf8')) } catch { /* noch kein Export */ }
  const have = new Set(list('3d/anim', '.glb'))
  const moves = Object.keys(index.exercises).filter(id => have.has(id)).sort()
  const stills = list('clip-stills', '.jpg')
  const figure = fs.existsSync(path.join(pub, '3d/figure.glb'))
  const move = id => {
    const { camera, bounds, duration } = index.exercises[id]
    const cam = { target: camera.target, position: camera.position, distance: camera.distance, fov: camera.fov, bounds }
    return `  '${id}': { source: require('../../../public/3d/anim/${id}.glb'), duration: ${duration}, camera: ${JSON.stringify(cam)} },`
  }
  const src = [
    '/* generiert von scripts/media.js – nicht von Hand ändern */',
    '/* eslint-disable */',
    "import type { Figure3DCamera } from '../ui/figure3d'",
    '',
    `export const FIGURE: number | null = ${figure ? "require('../../../public/3d/figure.glb')" : 'null'}`,
    'export const MOVES: Record<string, { source: number; duration: number; camera: Figure3DCamera }> = {',
    ...(figure ? moves.map(move) : []),
    '}',
    'export const STILLS: Record<string, number> = {',
    ...stills.map(id => `  '${id}': require('../../../public/clip-stills/${id}.jpg'),`),
    '}',
    '',
  ].join('\n')
  const prev = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : ''
  if (prev !== src) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, src) }
  return { moves: figure ? moves.length : 0, stills: stills.length }
}

module.exports = { generate }
if (require.main === module) console.log(generate())
