import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { world } from './world.js'
import { fadeMaterial, addFadeAttribute } from './props.js'

// KayKit Dungeon pieces (CC0). Every piece shares one atlas texture, so we load each once,
// merge its meshes into a single geometry and draw all placements as instanced meshes.
const BASE = import.meta.env.BASE_URL
const store = { geos: {}, material: null, ready: false }

export async function loadDungeonAssets(onProgress) {
  if (store.ready) return
  const { pieces } = await (await fetch(`${BASE}models/dungeon/pieces.json`)).json()
  const loader = new GLTFLoader()
  let done = 0
  const gltfs = await Promise.all(pieces.map((p) => loader.loadAsync(`${BASE}models/dungeon/${p}.gltf`).then((g) => { onProgress?.(++done / pieces.length); return g })))
  let tex = null
  pieces.forEach((name, i) => {
    const root = gltfs[i].scene
    root.updateMatrixWorld(true)
    const geos = []
    root.traverse((o) => {
      if (!o.isMesh) return
      tex = tex || o.material.map
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
      geos.push(g)
    })
    store.geos[name] = geos.length === 1 ? geos[0] : mergeGeometries(geos)
  })
  store.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 })
  store.ready = true
}

const NO_SHADOW = /^floor_/

export function buildDungeon() {
  const D = world.dungeon
  const group = new THREE.Group()
  const byName = new Map()
  for (const p of D.pieces) { if (!byName.has(p.n)) byName.set(p.n, []); byName.get(p.n).push(p) }
  const dum = new THREE.Object3D()
  const meshes = []
  const sinkers = []                                     // interior wall instances that dip out of the way when they block the view
  const addMesh = (name, list, fade) => {
    if (!list.length) return
    let geo = store.geos[name], mat = store.material, attr = null
    if (fade) { const f = addFadeAttribute(geo, list.length); geo = f.geo; attr = f.attr; mat = fadeMaterial(mat) }
    const im = new THREE.InstancedMesh(geo, mat, list.length)
    list.forEach((p, i) => {
      dum.position.set(p.x, p.y, p.z); dum.rotation.set(0, p.yaw, 0); dum.scale.setScalar(1); dum.updateMatrix(); im.setMatrixAt(i, dum.matrix)
      if (fade) sinkers.push({ attr, i, p, k: 1 })
    })
    im.instanceMatrix.needsUpdate = true
    im.computeBoundingSphere()
    im.castShadow = !NO_SHADOW.test(name); im.receiveShadow = true
    group.add(im); meshes.push(im)
  }
  for (const [name, list] of byName) {
    if (!store.geos[name]) continue
    addMesh(name, list.filter((p) => !p.int), false)
    addMesh(name, list.filter((p) => p.int), true)           // interior walls dissolve when they hide the player
  }

  // torch flames (instanced, flickering) + a small pool of real lights that follows the player
  const T = D.torches
  const flameGeo = new THREE.ConeGeometry(0.12, 0.42, 5)
  const flames = new THREE.InstancedMesh(flameGeo, new THREE.MeshBasicMaterial({ color: '#ffb347' }), Math.max(1, T.length))
  const core = new THREE.InstancedMesh(new THREE.ConeGeometry(0.06, 0.26, 5), new THREE.MeshBasicMaterial({ color: '#fff1b0' }), Math.max(1, T.length))
  flames.frustumCulled = false; core.frustumCulled = false
  group.add(flames, core)
  const LIGHTS = 10
  const lights = []
  for (let i = 0; i < LIGHTS; i++) {
    const l = new THREE.PointLight('#ffa95a', 0, 17, 1.6)
    group.add(l); lights.push(l)
  }
  let tick = 0, assigned = []
  const m4 = new THREE.Matrix4(), s3 = new THREE.Vector3(), q = new THREE.Quaternion(), p3 = new THREE.Vector3()

  // dissolve interior walls that stand between the camera and the player (smoothly), solid again afterwards
  function sinkWalls(dt, focus, camPos) {
    if (!focus || !camPos) return
    const ax = camPos.x, az = camPos.z, dx = focus.x - ax, dz = focus.z - az, len2 = dx * dx + dz * dz || 1
    const touched = new Set()
    for (const s of sinkers) {
      const u = ((s.p.x - ax) * dx + (s.p.z - az) * dz) / len2
      const cu = Math.max(0, Math.min(1, u))
      const near = Math.hypot(s.p.x - (ax + dx * cu), s.p.z - (az + dz * cu)) < 2.8 && u > -0.05 && u < 1.02
      const nk = s.k + ((near ? 0.2 : 1) - s.k) * Math.min(1, dt * 8)
      if (Math.abs(nk - s.k) < 0.003) continue
      s.k = nk; s.attr.array[s.i] = nk; touched.add(s.attr)
    }
    for (const at of touched) at.needsUpdate = true
  }

  function update(t, dt, focus, camPos) {
    sinkWalls(dt, focus, camPos)
    // flicker flames
    for (let i = 0; i < T.length; i++) {
      const k = 1 + Math.sin(t * 9 + i * 1.7) * 0.14 + Math.sin(t * 17 + i * 3.1) * 0.08
      p3.set(T[i].x, T[i].y + 0.12, T[i].z)
      s3.set(1 / k, k, 1 / k)
      m4.compose(p3, q, s3); flames.setMatrixAt(i, m4)
      p3.y += 0.02; s3.set(1 / k, k * 1.1, 1 / k); m4.compose(p3, q, s3); core.setMatrixAt(i, m4)
    }
    flames.instanceMatrix.needsUpdate = true; core.instanceMatrix.needsUpdate = true
    // hand the lights to the torches nearest the player
    tick -= dt
    if (tick <= 0 && focus) {
      tick = 0.25
      assigned = T.map((tt, i) => [i, (tt.x - focus.x) ** 2 + (tt.z - focus.z) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, LIGHTS)
      assigned.forEach(([i], k) => lights[k].position.set(T[i].x, T[i].y + 0.2, T[i].z))
    }
    lights.forEach((l, k) => { l.intensity = assigned[k] ? 15 + Math.sin(t * 11 + k * 2) * 2.5 + Math.sin(t * 23 + k) * 1.2 : 0 })
  }

  function dispose() { meshes.forEach((m) => m.dispose()); flames.dispose(); core.dispose(); group.removeFromParent() }
  return { group, update, dispose }
}
