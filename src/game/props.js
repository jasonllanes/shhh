import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Shared library of KayKit / Quaternius models. Keys look like 'res/Gold_Bar', 'k/Tree_1_A_Color1', 'q/CommonTree_1'.
//   k   = KayKit Forest Nature Pack     res = Resource Bits     rpg = RPG Tools Bits
//   rest = Restaurant Bits              furn = Furniture Bits   q = Quaternius Ultimate Nature Pack (converted to GLB)
const BASE = import.meta.env.BASE_URL
export const lib = { geos: {}, mats: {}, names: {}, ready: false }

// ── VNB Low Poly Office Set ─────────────────────────────────────────────────────────────────────────
// The office GLBs carry no textures. Their "Palette" material is a tiny colour-lookup texture; the game has six of them, so every
// room can use a different colour scheme just by swapping the texture. Screens, paintings, rugs and whiteboards have their own.
const OFFICE_TEX = { pal: [], screen: null, paint: [], rug: [], board: [] }
function loadOfficeTextures() {
  const tl = new THREE.TextureLoader()
  const tex = (name, nearest) => {
    const t = tl.load(`${BASE}models/office/tex/${name}.png`)
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    if (nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false }
    return t
  }
  for (let i = 1; i <= 6; i++) OFFICE_TEX.pal.push(tex(`palette${i}`, true))
  OFFICE_TEX.screen = tex('screens')
  OFFICE_TEX.paint = ['Paintings', 'Paintings2', 'Paintings3', 'Paintings4'].map((n) => tex(n))
  OFFICE_TEX.rug = ['Rug_1', 'Rug_2'].map((n) => tex(n))
  OFFICE_TEX.board = ['DocBoard', 'DocBoard2', 'DocBoard3'].map((n) => tex(n))
}
const officeMatCache = new Map()
export function officeMat(name, pal = 1) {
  const n = name.toLowerCase()
  const kind = n.startsWith('screen') ? 'screen' : n.startsWith('painting') ? 'paint' : n.startsWith('rug') ? 'rug' : n.startsWith('board') ? 'board' : 'pal'
  const idx = kind === 'pal' ? (pal - 1) % 6 : kind === 'screen' ? 0 : (pal - 1) % OFFICE_TEX[kind].length
  const key = `${kind}${idx}`
  if (!officeMatCache.has(key)) {
    const map = kind === 'screen' ? OFFICE_TEX.screen : OFFICE_TEX[kind][idx]
    officeMatCache.set(key, new THREE.MeshStandardMaterial({ map, roughness: kind === 'screen' ? 0.35 : 0.88, metalness: 0, emissive: kind === 'screen' ? new THREE.Color('#9fd0ff') : new THREE.Color('#000000'), emissiveMap: kind === 'screen' ? map : null, emissiveIntensity: kind === 'screen' ? 0.55 : 0 }))
  }
  return officeMatCache.get(key)
}
// the materials of a piece in a given palette (arrays for multi-material pieces)
export function variantMats(key, pal) {
  const names = lib.names[key]
  if (!names || !pal) return lib.mats[key]
  const m = names.map((nm) => officeMat(nm, pal))
  return m.length === 1 ? m[0] : m
}

const Q_NAMES = [
  ...[1, 2, 3, 4, 5].map((n) => `CommonTree_${n}`), ...[1, 2, 3].map((n) => `CommonTree_Autumn_${n}`),
  ...[1, 2, 3, 4, 5].map((n) => `BirchTree_${n}`), ...[1, 2, 3].map((n) => `BirchTree_Autumn_${n}`),
  ...[1, 2, 3, 4, 5].map((n) => `PineTree_${n}`), ...[1, 2].map((n) => `PineTree_Autumn_${n}`),
  ...[1, 2, 3].map((n) => `Willow_${n}`), ...[1, 2].map((n) => `Willow_Autumn_${n}`),
  'Bush_1', 'Bush_2', 'BushBerries_1', 'BushBerries_2',
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `Rock_${n}`), ...[1, 2, 3, 4, 5, 6, 7].map((n) => `Rock_Moss_${n}`),
  ...[1, 2, 3, 4, 5].map((n) => `Plant_${n}`), 'PalmTree_1', 'PalmTree_2',
  'TreeStump', 'TreeStump_Moss', 'WoodLog', 'WoodLog_Moss', 'Flowers', 'Grass', 'Grass_Short', 'Lilypad', 'Wheat', 'Corn_1', 'Corn_2',
]

// The converted Quaternius models arrive with materials that have opacity 0 / odd alpha flags, which some GPUs honour
// (the object turns invisible). Rebuild each one as a plain opaque material from its colour.
const cleanCache = new Map()
function cleanMat(m) {
  const id = m.uuid
  if (!cleanCache.has(id)) cleanCache.set(id, new THREE.MeshStandardMaterial({ name: m.name, color: m.color ? m.color.clone() : new THREE.Color('#999999'), roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide, transparent: false, opacity: 1, alphaTest: 0, depthWrite: true }))
  return cleanCache.get(id)
}

function absorb(key, root, sharedMat) {
  root.updateMatrixWorld(true)
  const geos = [], mats = []
  root.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
    geos.push(g); mats.push(Array.isArray(o.material) ? o.material[0] : o.material)
  })
  const common = ['position', 'normal', 'uv'].filter((k) => geos.every((g) => g.attributes[k]))
  for (const g of geos) for (const k of Object.keys(g.attributes)) if (!common.includes(k)) g.deleteAttribute(k)
  let geo, mat
  if (sharedMat) { geo = geos.length === 1 ? geos[0] : mergeGeometries(geos); mat = sharedMat }
  else if (geos.length === 1) { geo = geos[0]; mat = mats[0] }
  else { geo = mergeGeometries(geos, true); mat = mats }
  if (key.startsWith('off/')) {
    const names = (Array.isArray(mat) ? mat : [mat]).map((m) => m.name || 'Palette')
    lib.names[key] = names
    mat = names.length === 1 ? officeMat(names[0], 1) : names.map((nm) => officeMat(nm, 1))
  } else if (!sharedMat) mat = Array.isArray(mat) ? mat.map(cleanMat) : cleanMat(mat)
  geo.computeBoundingBox()
  geo.translate(0, -geo.boundingBox.min.y, 0)        // sit on the ground
  geo.computeBoundingBox(); geo.computeBoundingSphere()
  lib.geos[key] = geo; lib.mats[key] = mat
}

export async function loadProps(onProgress) {
  if (lib.ready) return
  const manifest = await (await fetch(`${BASE}models/props/manifest.json`)).json()
  const loader = new GLTFLoader()
  const jobs = []
  for (const [pack, names] of Object.entries(manifest)) for (const n of names) jobs.push({ key: `${pack}/${n}`, pack, url: `${BASE}models/props/${pack}/${n}.gltf` })
  for (const n of Q_NAMES) jobs.push({ key: `q/${n}`, pack: 'q', url: `${BASE}models/forest/q/${n}.glb` })
  loadOfficeTextures()
  try { for (const n of await (await fetch(`${BASE}models/office/manifest.json`)).json()) jobs.push({ key: `off/${n}`, pack: 'off', url: `${BASE}models/office/${n}.glb` }) } catch { /* office pack optional */ }
  let done = 0
  const results = await Promise.all(jobs.map((j) => loader.loadAsync(j.url).then((g) => { onProgress?.(++done / jobs.length); return g }).catch(() => null)))
  const shared = {}
  jobs.forEach((j, i) => {
    const g = results[i]
    if (!g) return
    if (j.pack !== 'q' && j.pack !== 'off' && !shared[j.pack]) {
      let m = null; g.scene.traverse((o) => { if (o.isMesh && !m) m = o.material })
      m.roughness = 0.85; m.metalness = 0
      shared[j.pack] = m
    }
    absorb(j.key, g.scene, j.pack === 'q' || j.pack === 'off' ? null : shared[j.pack])
  })
  lib.ready = true
}

export const hasProp = (key) => !!lib.geos[key]
export const propSize = (key) => { const b = lib.geos[key]?.boundingBox; return b ? b.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1) }

// A single prop as a mesh. fit = longest side in metres (the item is scaled to that); centred on x/z, sitting on y = 0.
export function propMesh(key, { fit, scale = 1 } = {}) {
  const geo = lib.geos[key]
  if (!geo) return null
  const m = new THREE.Mesh(geo, lib.mats[key])
  const size = geo.boundingBox.getSize(new THREE.Vector3())
  const s = fit ? fit / Math.max(size.x, size.y, size.z) : scale
  m.scale.setScalar(s)
  const c = geo.boundingBox.getCenter(new THREE.Vector3())
  m.position.set(-c.x * s, 0, -c.z * s)
  m.castShadow = true; m.receiveShadow = false
  const g = new THREE.Group(); g.add(m)
  return g
}

// Draw each model into a tiny transparent PNG, for the task list and toasts.
export function renderIcons(keys, size = 112) {
  const out = {}
  let renderer
  try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }) } catch { return out }
  renderer.setSize(size, size); renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a6a', 2.2))
  const d = new THREE.DirectionalLight('#fff4dd', 2.4); d.position.set(-2, 4, 3); scene.add(d)
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  for (const [id, key, fit] of keys) {
    const mesh = propMesh(key, { fit: fit || 1 })
    if (!mesh) continue
    mesh.position.y = -0.5
    scene.add(mesh)
    cam.position.set(1.9, 1.35, 2.3); cam.lookAt(0, 0, 0)
    renderer.render(scene, cam)
    out[id] = renderer.domElement.toDataURL('image/png')
    scene.remove(mesh)
  }
  renderer.dispose()
  return out
}

const NO_SHADOW = /Grass|Flowers|Plant_|Lilypad|Wheat|off\/Floor|off\/Rug/
// A copy of a material whose instances can be dissolved with a dither pattern (the shape of the wall never changes — it just
// becomes see-through where it would hide the player). The geometry must carry an instanced "aFade" attribute (1 = solid).
export function fadeMaterial(base) {
  const make = (m) => {
    const c = m.clone()
    c.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('void main() {', 'void main() {\n  if (vFade < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vFade) discard;')
    }
    c.customProgramCacheKey = () => 'dither-fade'
    return c
  }
  return Array.isArray(base) ? base.map(make) : make(base)
}
export function addFadeAttribute(geo, n) {
  const g = geo.clone()
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)
  attr.setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aFade', attr)
  return { geo: g, attr }
}

// Draw a list of placed models ({ k, x, y, z, yaw, s, pal? }) as one InstancedMesh per model (and palette).
//   piece.door = id  → a door. With piece.leaf the model is a door leaf that swings about its hinge (its origin); otherwise a closed
//                      model plus the open-doorway model swap (the dungeon-style houses)
//   piece.roof = idx → roof of building idx: drawn separately so setRoof(idx, false) can lift it
//   piece.sink       → a wall that dissolves (tick) when it stands between the camera and the player
// Returns { group, dispose, setDoor, setRoof, tick(dt, focus, camPos) }.
export function instancePieces(pieces, rnd = Math.random) {
  const group = new THREE.Group()
  const buckets = new Map()
  const doors = new Map()
  for (const p of pieces) {
    if (!lib.geos[p.k]) continue
    if (p.door !== undefined) {
      const mk = (key, vis) => {
        const m = new THREE.Mesh(lib.geos[key], variantMats(key, p.pal))
        m.position.set(p.x, p.y, p.z); m.rotation.y = p.yaw; m.scale.setScalar(p.s)
        m.castShadow = true; m.receiveShadow = true; m.visible = vis; group.add(m); return m
      }
      if (p.leaf) doors.set(p.door, { leaf: mk(p.k, true), base: p.yaw, swing: p.swing || 1.45, a: 0, t: 0 })
      else doors.set(p.door, { closed: mk(p.k, true), open: mk('dun/wall_doorway_sides', false) })
      continue
    }
    const bk = (p.roof !== undefined ? `${p.k}|roof${p.roof}` : p.k) + (p.pal ? `#${p.pal}` : '')
    if (!buckets.has(bk)) buckets.set(bk, { key: p.k, roof: p.roof, pal: p.pal, list: [] })
    buckets.get(bk).list.push(p)
  }
  const dum = new THREE.Object3D(), col = new THREE.Color()
  const meshes = [], roofs = new Map(), sinkers = []
  for (const { key, roof, pal, list } of buckets.values()) {
    const fades = list.some((p) => p.sink)
    let geo = lib.geos[key], mats = variantMats(key, pal), fattr = null
    if (fades) { const f = addFadeAttribute(geo, list.length); geo = f.geo; fattr = f.attr; mats = fadeMaterial(mats) }
    const im = new THREE.InstancedMesh(geo, mats, list.length)
    list.forEach((p, i) => {
      dum.position.set(p.x, p.y, p.z); dum.rotation.set(0, p.yaw, 0); dum.scale.setScalar(p.s); dum.updateMatrix()
      im.setMatrixAt(i, dum.matrix)
      if (p.sink) sinkers.push({ attr: fattr, i, p, k: 1 })
      const v = key.startsWith('off/') ? 1 : 0.88 + rnd() * 0.24
      im.setColorAt(i, col.setRGB(v, v, v))
    })
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
    im.computeBoundingSphere()
    im.castShadow = !NO_SHADOW.test(key); im.receiveShadow = true
    group.add(im); meshes.push(im)
    if (roof !== undefined) { if (!roofs.has(roof)) roofs.set(roof, []); roofs.get(roof).push(im) }
  }
  const state = new Map()
  const swinging = new Set()
  return {
    group,
    setDoor(id, open) {
      if (state.get(id) === open) return
      state.set(id, open)
      const d = doors.get(id); if (!d) return
      if (d.leaf) { d.t = open ? 1 : 0; swinging.add(d); return }
      d.closed.visible = !open; d.open.visible = open
    },
    setRoof(idx, visible) { for (const m of roofs.get(idx) || []) m.visible = visible },
    tick(dt, focus, camPos) {
      for (const d of swinging) {                                 // swing the door leaves
        d.a += (d.t - d.a) * Math.min(1, dt * 7)
        if (Math.abs(d.t - d.a) < 0.004) { d.a = d.t; swinging.delete(d) }
        d.leaf.rotation.y = d.base + d.a * d.swing
      }
      if (!sinkers.length || !focus || !camPos) return
      const ax = camPos.x, az = camPos.z, dx = focus.x - ax, dz = focus.z - az, len2 = dx * dx + dz * dz || 1
      const touched = new Set()
      for (const s of sinkers) {
        const wx = s.p.x + (s.p.cx || 0), wz = s.p.z + (s.p.cz || 0)
        const u = ((wx - ax) * dx + (wz - az) * dz) / len2
        const cu = Math.max(0, Math.min(1, u))
        const near = Math.hypot(wx - (ax + dx * cu), wz - (az + dz * cu)) < 2.4 && u > -0.05 && u < 1.02
        const nk = s.k + ((near ? 0.2 : 1) - s.k) * Math.min(1, dt * 8)
        if (Math.abs(nk - s.k) < 0.003) continue
        s.k = nk; s.attr.array[s.i] = nk; touched.add(s.attr)
      }
      for (const at of touched) at.needsUpdate = true
    },
    dispose: () => { meshes.forEach((m) => m.dispose()); group.removeFromParent() },
  }
}
