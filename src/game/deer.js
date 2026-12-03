// The deer for the Herd Hunt mode: a low-poly deer built entirely from boxes and cones (no model files), with a hand-animated walk, trot, gallop,
// grazing, flinch and fall. It offers the same surface as Actor (root, model, target, ov, play, hold, update ...), so the simulation treats a deer
// like any other character, and a player's deer looks exactly like the villagers' herd.
import * as THREE from 'three'
import { mat, mesh } from './village.js'

const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cone: (r, h, s = 5) => new THREE.ConeGeometry(r, h, s),
  cyl: (rt, rb, h, s = 5) => new THREE.CylinderGeometry(rt, rb, h, s),
}
const COATS = [['#c28a54', '#e6c9a0'], ['#b57a45', '#ddc093'], ['#a8713f', '#d6b88a'], ['#c99a62', '#ecd5b0'], ['#9c6b3e', '#d2b283']]

export class DeerActor {
  constructor({ scale = 1, stag = Math.random() < 0.45, coat = Math.floor(Math.random() * COATS.length) } = {}) {
    this.slug = 'deer'; this.scale = scale; this.gender = stag ? 'm' : 'f'; this.stag = stag
    const [body, light] = COATS[coat % COATS.length]
    const dark = '#3a2a22', antler = '#d9c7a0'
    this.root = new THREE.Group()
    this.pivot = new THREE.Group(); this.root.add(this.pivot)
    this.model = new THREE.Group(); this.model.scale.setScalar(scale); this.pivot.add(this.model)
    this.sc = scale
    const add = (parent, geo, color, x, y, z, o = {}) => { const m = mesh(geo, color, { x, y, z, ...o }); parent.add(m); return m }
    // torso, belly, rump patch and tail
    add(this.model, G.box(0.62, 0.62, 1.25), body, 0, 1.0, 0)
    add(this.model, G.box(0.5, 0.2, 1.0), light, 0, 0.72, 0.02)
    add(this.model, G.box(0.4, 0.34, 0.1), light, 0, 1.0, -0.64)
    this.tail = add(this.model, G.box(0.12, 0.2, 0.1), '#ffffff', 0, 1.2, -0.7)
    // neck and head (the whole neck group tips down to graze)
    this.neck = new THREE.Group(); this.neck.position.set(0, 1.18, 0.5); this.model.add(this.neck)
    add(this.neck, G.box(0.27, 0.7, 0.3), body, 0, 0.3, 0.06)
    this.head = new THREE.Group(); this.head.position.set(0, 0.68, 0.14); this.neck.add(this.head)
    add(this.head, G.box(0.25, 0.27, 0.42), body, 0, 0.04, 0.12)
    add(this.head, G.box(0.17, 0.15, 0.22), light, 0, -0.04, 0.4)
    add(this.head, G.box(0.08, 0.07, 0.06), dark, 0, -0.01, 0.52)
    for (const sx of [-1, 1]) {
      add(this.head, G.box(0.04, 0.05, 0.05), dark, sx * 0.13, 0.08, 0.26)                                     // eyes
      add(this.head, G.cone(0.07, 0.24, 4), body, sx * 0.14, 0.24, -0.02, { rz: -sx * 0.7 })                  // ears
      add(this.head, G.box(0.04, 0.12, 0.06), dark, sx * 0.19, 0.31, -0.02, { rz: -sx * 0.7 })
    }
    if (stag) for (const sx of [-1, 1]) {                                                                        // antlers with a few tines
      const a = new THREE.Group(); a.position.set(sx * 0.1, 0.17, -0.03); a.rotation.z = -sx * 0.45; this.head.add(a)
      add(a, G.cyl(0.02, 0.035, 0.55), antler, 0, 0.27, 0)
      for (const [y, rz, h] of [[0.2, 0.9, 0.22], [0.36, 0.8, 0.2], [0.5, 0.6, 0.16]]) add(a, G.cyl(0.012, 0.022, h), antler, sx * 0.09, y + h / 2.4, 0.02, { rz: -sx * rz })
    }
    // four legs: a hip pivot, an upper leg, a knee pivot, a lower leg and a hoof
    this.legs = []
    for (const [lx, lz, ph] of [[-0.2, 0.46, 0], [0.2, 0.46, Math.PI], [-0.2, -0.46, Math.PI], [0.2, -0.46, 0]]) {      // [x, z, trot phase]: diagonal pairs swing together
      const hip = new THREE.Group(); hip.position.set(lx, 0.82, lz); this.model.add(hip)
      add(hip, G.box(0.15, 0.4, 0.17), body, 0, -0.2, 0)
      const knee = new THREE.Group(); knee.position.set(0, -0.4, 0); hip.add(knee)
      add(knee, G.box(0.1, 0.38, 0.11), light, 0, -0.18, 0)
      add(knee, G.box(0.115, 0.07, 0.14), dark, 0, -0.39, 0.01)
      this.legs.push({ hip, knee, ph, front: lz > 0 })
    }
    this.pelvisH = 0.8; this.seatH = 0.3
    this.ov = { lean: 0, leanOsc: 0, leanFreq: 1.6, twist: 0, twistFreq: 2, head: 0, sit: 0, steal: 0, stealDir: new THREE.Vector3(0, 0, 1), aim: 0, aimDir: new THREE.Vector3(0, 0, 1), surrender: 0, fall: 0 }
    this.target = { lean: 0, leanOsc: 0, twist: 0, head: 0, sit: 0, steal: 0, aim: 0, surrender: 0, fall: 0 }
    this.frozen = false; this.props = {}
    this.phase = Math.random() * 10; this.gait = Math.random() * 6
    this.moveK = 0; this.moveTarget = 0; this.rate = 1; this.run = 0; this.flinch = 0; this.curName = 'Idle'
    this.earT = 2 + Math.random() * 4
  }

  play(name, _fade, timeScale = 1) {
    if (name === 'Hit_Head') { if (this.curName !== 'Hit_Head') this.flinch = 0.45 } else this.flinch = Math.max(0, this.flinch)
    this.curName = name
    this.moveTarget = name === 'Walk' || name === 'Run' ? 1 : 0
    this.run = name === 'Run' ? 1 : 0
    this.rate = Math.max(0.6, timeScale)
  }
  setSpeed() {}
  hold() {}                                                             // a deer carries nothing

  update(dt, t) {
    const ov = this.ov, tg = this.target
    const k = 1 - Math.pow(0.001, dt)
    ov.head += (tg.head - ov.head) * k; ov.sit += (tg.sit - ov.sit) * k
    ov.fall += (tg.fall - ov.fall) * (1 - Math.pow(0.02, dt))
    this.moveK += (this.moveTarget - this.moveK) * Math.min(1, dt * 9)
    if (!this.frozen) this.gait += dt * (3.4 + 3.2 * this.rate) * (0.3 + this.moveK)
    this.flinch = Math.max(0, this.flinch - dt)
    const g = this.gait, mk = this.moveK, run = this.run
    // body: bob with every stride, a little roll, a long bound when galloping; breathing when still
    const breathe = Math.sin((t + this.phase) * 2.0) * 0.012
    this.pivot.position.y = Math.abs(Math.sin(g)) * (0.03 + 0.05 * run) * mk + breathe - ov.fall * 0.34 - ov.sit * 0.28
    this.pivot.rotation.z = Math.sin(g) * 0.025 * mk + ov.fall * 1.45
    this.pivot.rotation.x = run * Math.sin(g * 1) * 0.07 * mk - this.flinch * 0.35
    // legs
    for (const L of this.legs) {
      const sw = run ? Math.sin(g + (L.front ? 0 : 0.9)) * 0.95 : Math.sin(g + L.ph) * 0.5
      const stiff = ov.fall
      L.hip.rotation.x = (sw * mk + (L.front ? -0.2 : 0.2) * ov.sit) * (1 - stiff) - stiff * (L.front ? 0.5 : -0.5)
      L.knee.rotation.x = (Math.max(0, -Math.sin(g + (run ? (L.front ? 0 : 0.9) : L.ph))) * (0.5 + 0.5 * run) * mk + ov.sit * 1.3) * (1 - stiff)
    }
    // head and neck: raised and scanning, or down to graze (head > 0.4 = grazing)
    const graze = Math.min(1, ov.head * 1.6)
    this.neck.rotation.x = 0.4 + graze * 1.15 - run * 0.15 * mk + Math.sin((t + this.phase) * 0.8) * 0.03 * (1 - graze) + this.flinch * -0.5
    this.neck.rotation.y = Math.sin((t + this.phase) * 0.45) * 0.28 * (1 - graze) * (1 - mk)
    this.head.rotation.x = -graze * 0.25 + Math.sin(g * 2) * 0.05 * mk + (graze > 0.5 ? Math.sin((t + this.phase) * 5) * 0.05 : 0)
    this.tail.rotation.x = Math.sin((t + this.phase) * 1.3) * 0.12 + run * 0.5 * mk
    this.earT -= dt
    if (this.earT < 0) { this.earT = 2 + Math.random() * 5; this.head.rotation.z = 0.12 }
    this.head.rotation.z *= 0.9
  }

  dispose() {}
}
