import * as THREE from 'three'
import { world, mulberry32 } from './world.js'
import { mesh, groundMesh, cloudsGroup } from './village.js'
import { instancePieces } from './props.js'

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg)
const cone = (r, h, seg = 7) => new THREE.ConeGeometry(r, h, seg)

// The forest scene. Everything solid (trees, bushes, rocks, cabins, stalls, camps, lamps, dock…) is a real model from the
// asset packs, placed by maps/forest.js. This file only adds what no model covers: ground, trails, water, fire and sky.
export function buildForest(variant = 1) {
  const g = new THREE.Group()
  const rnd = mulberry32(42)
  const anim = { fireFlames: [], fireLight: [], cloud: [], water: null }

  g.add(groundMesh(variant === 2 ? ['#c8b35c', '#b79d4c', '#a38a41'] : ['#93cf66', '#7fba55', '#69a44b'], 58))

  const pad = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n })
  for (const p of world.paths) {
    const len = Math.hypot(p.x2 - p.x1, p.z2 - p.z1)
    g.add(mesh(box(len + 0.4, 0.03, p.w), '#cfa66c', { x: (p.x1 + p.x2) / 2, y: 0.015, z: (p.z1 + p.z2) / 2, ry: -Math.atan2(p.z2 - p.z1, p.x2 - p.x1), cast: false, mat: pad(1) }))
  }
  g.add(mesh(cyl(9, 9.3, 0.03, 20), '#d8be8b', { y: 0.015, cast: false, mat: pad(2) }))
  g.add(mesh(cyl(5.2, 5.2, 0.03, 20), '#c9a86f', { y: 0.02, cast: false, mat: pad(3) }))

  function campfire(x, z, big) {
    const f = new THREE.Group(); f.position.set(x, 0, z)
    ;[['#ff9f1c', 0.5, 1.5], ['#ffd23f', 0.32, 1.1], ['#ff5d2e', 0.62, 1.0]].forEach(([c, r, h], i) => {
      const m = mesh(cone(r, h, 5), c, { y: 0.35 + h / 2, mat: { emissive: c, emissiveIntensity: 1.0 }, cast: false })
      m.userData = { phase: i * 2 }; f.add(m); anim.fireFlames.push(m)
    })
    const l = new THREE.PointLight('#ffb15c', big ? 14 : 8, big ? 14 : 10, 1.6); l.position.y = 1.4; f.add(l); anim.fireLight.push(l)
    if (!big) f.scale.setScalar(0.75)
    g.add(f)
  }
  campfire(world.fire.x, world.fire.z, true)
  for (const f of world.fires || []) campfire(f.x, f.z, false)

  if (world.pond) {
    const p = world.pond
    const water = mesh(cyl(p.r + 0.6, p.r + 0.6, 0.12, 16), '#62c1e8', { x: p.x, y: 0.05, z: p.z, mat: { transparent: true, opacity: 0.92, emissive: '#2b86b0', emissiveIntensity: 0.25, roughness: 0.3 }, cast: false })
    g.add(water); anim.water = water
    g.add(mesh(cyl(p.r + 1.2, p.r + 1.4, 0.1, 16), '#d7c49e', { x: p.x, y: 0.02, z: p.z, cast: false }))
  }

  const inst = instancePieces(world.pieces, rnd)
  g.add(inst.group)
  cloudsGroup(rnd, anim).forEach((c) => g.add(c))

  function update(t, dt) {
    anim.fireFlames.forEach((f) => {
      const k = 1 + Math.sin(t * 9 + f.userData.phase) * 0.12 + Math.sin(t * 15 + f.userData.phase * 2) * 0.08
      f.scale.set(1 / k, k, 1 / k)
    })
    anim.fireLight.forEach((l, i) => { l.intensity = (i ? 7 : 12) + Math.sin(t * 11 + i) * 2 + Math.sin(t * 23) * 1.2 })
    anim.cloud.forEach((c) => { c.position.x += c.userData.speed * dt; if (c.position.x > 130) c.position.x = -130 })
    if (anim.water) anim.water.position.y = 0.05 + Math.sin(t * 1.4) * 0.012
  }
  function dispose() { inst.dispose(); g.removeFromParent() }
  return { group: g, update, dispose, setDoor: inst.setDoor, setRoof: inst.setRoof }
}
