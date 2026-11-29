import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { assets } from './actors.js'
import { weapon } from './weapon.js'

// ---------------------------------------------------------------------------------------------
// The police pistol is "Pistol_Full_West" from the Flat Guns West pack (real-world scale, ~20 cm).
// The model's own axes are arbitrary, so we work them out once from its bones and rebuild it in a
// canonical frame:  +X right · +Y up · −Z barrel direction, with the origin at the grip.
// ---------------------------------------------------------------------------------------------
let canon = null
function solveOrientation() {
  const g = cloneSkinned(assets.gunScene)
  g.updateMatrixWorld(true)
  // gather the skinned vertices (bone pivots are unreliable for this, the geometry is not)
  const pts = []
  const v = new THREE.Vector3()
  g.traverse((o) => {
    if (!o.isSkinnedMesh) return
    const n = o.geometry.attributes.position.count
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); pts.push([v.x, v.y, v.z]) }
  })
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]) }
  const dims = [0, 1, 2].map((i) => hi[i] - lo[i])
  const [L, H] = [0, 1, 2].sort((a, b) => dims[b] - dims[a])          // longest = barrel axis, middle = height, shortest = width
  // split into a high and a low slice along the height axis. The slide/barrel is the slice that is longer front-to-back,
  // and the grip hangs below it, further toward the rear.
  const cut = dims[H] * 0.3
  const slice = (high) => pts.filter((p) => (high ? p[H] > hi[H] - cut : p[H] < lo[H] + cut))
  const stats = (sl) => { let mn = 1e9, mx = -1e9, sum = 0; for (const p of sl) { mn = Math.min(mn, p[L]); mx = Math.max(mx, p[L]); sum += p[L] } return { ext: mx - mn, mean: sum / sl.length } }
  const sHigh = stats(slice(true)), sLow = stats(slice(false))
  const slideIsHigh = sHigh.ext >= sLow.ext
  const slide = slideIsHigh ? sHigh : sLow, grip = slideIsHigh ? sLow : sHigh
  const unit = (i, sign = 1) => new THREE.Vector3(i === 0 ? sign : 0, i === 1 ? sign : 0, i === 2 ? sign : 0)
  const up = unit(H, slideIsHigh ? 1 : -1)                              // from the grip toward the slide
  const fwd = unit(L, slide.mean >= grip.mean ? 1 : -1)                 // the slide's centre is forward of the grip
  const right = new THREE.Vector3().crossVectors(fwd, up)
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, fwd.clone().negate())).invert()
  // hold point: where the palm wraps the grip (just under the trigger)
  const trig = g.getObjectByName('Trigger').getWorldPosition(new THREE.Vector3())
  const hold = trig.addScaledVector(up, -0.03)
  const muzzleP = new THREE.Vector3(); muzzleP.setComponent(L, fwd.getComponent(L) > 0 ? hi[L] : lo[L]); muzzleP.setComponent(H, (lo[H] + hi[H]) / 2 + up.getComponent(H) * dims[H] * 0.25)
  return { q, hold: hold.applyQuaternion(q), muzzle: muzzleP.applyQuaternion(q) }
}

// The king's bow (Low Poly Weapon Pack): already in the canonical frame (limbs up, shooting towards -Z, origin at the grip).
export function makeBow() {
  const inner = cloneSkinned(assets.bowScene)
  inner.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true } })
  const outer = new THREE.Group()
  outer.add(inner)
  outer.userData.muzzle = new THREE.Vector3(0, 0, -0.12)
  return outer
}
export function makeArrow() {
  const inner = cloneSkinned(assets.arrowScene)
  inner.rotation.y = Math.PI                         // canonical -Z (the tip) -> +Z, so lookAt() points the tip at the target
  inner.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false } })
  const outer = new THREE.Group()
  outer.add(inner)
  return outer
}

// Returns a fresh gun in the canonical frame (origin at the grip).
export function makeGun() {
  if (!canon) canon = solveOrientation()
  const inner = cloneSkinned(assets.gunScene)
  inner.quaternion.copy(canon.q)
  inner.position.copy(canon.hold).negate()
  inner.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true } })
  const outer = new THREE.Group()
  outer.add(inner)
  outer.userData.muzzle = canon.muzzle.clone().sub(canon.hold)
  return outer
}

// ---------------------------------------------------------------------------------------------
// First-person viewmodel: the right arm + pistol, parented to the camera.
// ---------------------------------------------------------------------------------------------
export class Viewmodel {
  constructor() {
    this.group = new THREE.Group()
    this.rig = new THREE.Group(); this.group.add(this.rig)
    const bow = weapon.kind === 'bow'
    const gun = bow ? makeBow() : makeGun()
    const hand = new THREE.Group()
    const skin = '#e0a878', sleeve = '#1c3260', cuff = '#e8e8f0'
    const m = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9 })
    const add = (geo, c, x, y, z, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(geo, m(c)); k.position.set(x, y, z); k.rotation.set(rx, ry, rz); hand.add(k); return k }
    add(new THREE.BoxGeometry(0.075, 0.085, 0.085), skin, 0.004, -0.02, -0.005)                                  // palm + fingers wrapped on the grip
    add(new THREE.BoxGeometry(0.02, 0.026, 0.06), skin, -0.032, 0.005, -0.03, 0, 0.15)                          // thumb along the slide
    add(new THREE.BoxGeometry(0.014, 0.016, 0.05), skin, 0.0, 0.03, -0.06)                                      // trigger finger
    add(new THREE.CylinderGeometry(0.043, 0.047, 0.05, 7), cuff, 0.0, -0.045, 0.06, Math.PI / 2, 0, 0)         // cuff
    add(new THREE.CylinderGeometry(0.056, 0.062, 0.42, 7), sleeve, 0.0, -0.062, 0.3, Math.PI / 2, 0, 0)          // forearm
    this.rig.add(gun, hand)
    this.gun = gun
    this.muzzleLocal = gun.userData.muzzle
    this.group.traverse((o) => {
      if (!o.isMesh) return
      o.renderOrder = 1000; o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      o.material = mats.map((mt) => { const c = mt.clone(); c.depthTest = false; c.depthWrite = false; c.emissive = new THREE.Color(c.color).multiplyScalar(0.35).add(new THREE.Color(0.05, 0.05, 0.07)); c.emissiveIntensity = 1; return c })[0]
    })
    // muzzle flash
    this.flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: '#ffd77a', depthTest: false, transparent: true }))
    this.flash.renderOrder = 1001; this.flash.visible = false
    this.rig.add(this.flash)
    this.flash.position.copy(this.muzzleLocal)
    this.bow = bow
    this.kickT = 0; this.bobT = 0; this.ads = 0; this.flashT = 0
    this.group.visible = false
  }

  kick() { this.kickT = 1; this.flashT = 0.06; this.flash.scale.setScalar(0.8 + Math.random() * 0.8); this.flash.rotation.z = Math.random() * 6 }

  // speed: current walking speed, ads: 0..1 aiming amount
  update(dt, { speed = 0, ads = 0, visible = true }) {
    this.group.visible = visible
    if (!visible) return
    this.kickT = Math.max(0, this.kickT - dt * 7)
    this.flashT = Math.max(0, this.flashT - dt)
    this.flash.visible = this.flashT > 0 && !this.bow
    this.bobT += dt * (3 + speed * 1.7)
    const k = speed > 0.3 ? Math.min(1, speed / 4) : 0
    const bobX = Math.sin(this.bobT) * 0.012 * (0.4 + k) * (1 - ads * 0.8)
    const bobY = Math.abs(Math.cos(this.bobT)) * 0.012 * (0.4 + k) * (1 - ads * 0.8) - 0.006
    this.ads += (ads - this.ads) * Math.min(1, dt * 10)
    const a = this.ads, kk = this.kickT * this.kickT
    // hip position (lower right) → aimed position (centred, a little higher)
    const x = 0.2 * (1 - a) + 0.0 * a + bobX
    const y = -0.19 * (1 - a) - 0.11 * a + bobY
    const z = -0.42 * (1 - a) - 0.36 * a + kk * 0.07
    this.rig.position.set(x, y, z)
    this.rig.rotation.set(kk * 0.16 + 0.03, -0.03 * (1 - a), 0)
  }
}

// ---------------------------------------------------------------------------------------------
// First-person hands for everybody (not just the officer): they rise into view and gesture while you chat (Q), and the right hand
// reaches out and grabs while you steal (E). Parented to the camera like the pistol viewmodel.
// ---------------------------------------------------------------------------------------------
export class Hands {
  constructor(sleeveColor = '#262b3a') {
    this.group = new THREE.Group()
    const mk = (c) => { const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, depthTest: false, depthWrite: false }); m.emissive = new THREE.Color(c).multiplyScalar(0.4); return m }
    const skin = mk('#e0a878'), sleeve = mk(sleeveColor), cuff = mk('#e8e8f0')
    const box = (w, h, d, m, x, y, z, parent) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); k.position.set(x, y, z); k.renderOrder = 1000; k.frustumCulled = false; parent.add(k); return k }
    this.arms = [-1, 1].map((side) => {
      const arm = new THREE.Group()                                 // origin at the wrist; the hand points to −z, the elbow is toward +z
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.5, 7), sleeve); fore.rotation.x = Math.PI / 2; fore.position.z = 0.27; fore.renderOrder = 1000; fore.frustumCulled = false; arm.add(fore)
      const cf = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.05, 0.05, 7), cuff); cf.rotation.x = Math.PI / 2; cf.position.z = 0.02; cf.renderOrder = 1000; cf.frustumCulled = false; arm.add(cf)
      box(0.085, 0.032, 0.09, skin, 0, 0, -0.06, arm)                                              // palm
      const fingers = new THREE.Group(); fingers.position.set(0, 0, -0.105); arm.add(fingers)         // curls about its hinge
      for (let i = 0; i < 4; i++) box(0.017, 0.022, 0.075 - (i === 0 || i === 3 ? 0.008 : 0), skin, (i - 1.5) * 0.021, 0, -0.037, fingers)
      const thumb = new THREE.Group(); thumb.position.set(-side * 0.045, 0, -0.05); thumb.rotation.y = side * 0.5; arm.add(thumb)
      box(0.02, 0.022, 0.06, skin, 0, 0, -0.025, thumb)
      return { arm, fingers, side }
    })
    for (const a of this.arms) this.group.add(a.arm)
    this.k = 0; this.t = 0; this.mode = 'none'
    this.group.visible = false
  }

  // mode: 'none' | 'talk' | 'steal'
  update(dt, { mode = 'none', visible = true }) {
    this.t += dt
    const want = visible && mode !== 'none' ? 1 : 0
    if (mode !== 'none') this.mode = mode
    this.k += (want - this.k) * Math.min(1, dt * 9)
    this.group.visible = this.k > 0.02
    if (!this.group.visible) return
    const e = this.k, t = this.t
    for (const { arm, fingers, side } of this.arms) {
      const talk = this.mode === 'talk'
      if (talk) {                                                 // two hands gesturing while chatting
        const ph = side > 0 ? 0 : 1.9
        arm.position.set(side * (0.25 + Math.sin(t * 3.1 + ph) * 0.035), -0.62 + e * (0.4 + Math.sin(t * 5 + ph) * 0.045), -0.46 + Math.sin(t * 2.3 + ph) * 0.04)
        arm.rotation.set(0.5 + Math.sin(t * 5 + ph) * 0.2, -side * (0.35 + Math.sin(t * 3.3 + ph) * 0.12), -side * (0.5 + Math.sin(t * 4 + ph) * 0.25))
        fingers.rotation.x = -0.25 - (0.5 + 0.5 * Math.sin(t * 6 + ph)) * 0.35
      } else if (side > 0) {                                      // the right hand reaches out and grabs
        const grab = 0.5 + 0.5 * Math.sin(t * 7)
        arm.position.set(0.12, -0.7 + e * (0.58 + grab * 0.02), -0.46 - e * 0.2)
        arm.rotation.set(0.4 - grab * 0.15, -0.08, -0.12)
        fingers.rotation.x = -grab * 1.25
      } else {                                                    // the left hand stays down while stealing
        arm.position.set(-0.26, -0.75, -0.4); arm.rotation.set(0.5, 0.3, 0.4); fingers.rotation.x = -0.3
      }
    }
  }
}
