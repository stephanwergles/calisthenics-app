/* Metro: bindet den gemeinsamen Kern aus dem Repo ein (../src: core, domain, sync/convert,
   migrate, seed) sowie die 3D-Clips (../public). Kein npm-Workspace – deshalb hier von Hand:
   - watchFolders: Dateien außerhalb von mobile/ dürfen gebündelt werden
   - Paket-Importe aus dem geteilten Code (z. B. 'react') werden aus mobile/node_modules
     aufgelöst, nie aus dem node_modules des Servers – sonst zwei React-Instanzen */
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const repoRoot = path.resolve(projectRoot, '..')
const shared = [path.join(repoRoot, 'src'), path.join(repoRoot, 'public')]

const config = getDefaultConfig(projectRoot)
config.watchFolders = [...(config.watchFolders ?? []), ...shared]
// 3D-Figur und Bewegungen (public/3d) als Asset bündeln
config.resolver.assetExts = [...config.resolver.assetExts, 'glb']

const isBare = name => !name.startsWith('.') && !name.startsWith('/') && !name.startsWith('@lever/')
const fromShared = origin => shared.some(dir => origin.startsWith(dir + path.sep))
const appEntry = path.join(projectRoot, 'package.json')

// three.js nur als WebGPU-Build (react-native-webgpu) – auch Addons, die 'three' importieren
const threeWebgpu = path.join(projectRoot, 'node_modules/three/build/three.webgpu.js') // three exportiert package.json nicht

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three' || moduleName === 'three/webgpu') return { filePath: threeWebgpu, type: 'sourceFile' }
  // @lever/* → Repo-src (gemeinsamer Kern), z. B. '@lever/core/logic.ts'
  if (moduleName.startsWith('@lever/')) {
    return context.resolveRequest(context, path.join(repoRoot, 'src', moduleName.slice('@lever/'.length)), platform)
  }
  if (isBare(moduleName) && fromShared(context.originModulePath)) {
    return context.resolveRequest({ ...context, originModulePath: appEntry }, moduleName, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

module.exports = config
