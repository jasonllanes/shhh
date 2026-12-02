import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mat, mesh } from './village.js'
import { makeGun, makeBow } from './gun.js'
import { weapon } from './weapon.js'

// Everyone is scaled to the same height (hats and hair aside), kids included.
export const TARGET_H = 1.78

// Which characters can be villagers, and which wear the guards uniform.
export const VILLAGER_SLUGS = ['male_base', 'female_base', 'boy', 'businessman', 'businesswoman', 'doctor', 'nurse', 'engineer', 'student_f', 'fireman', 'garbageman', 'girl', 'student_m', 'mechanic', 'scientist', 'teacher']
export const POLICE_SLUGS = ['police', 'trafficpolice']
// The Forest and the Dungeon use the Free Medieval People pack (skinned onto the same rig by tools/build_medieval.py); the king is the guards.
export const MEDIEVAL_VILLAGERS = ['med_queen', 'med_peasant_1', 'med_peasant_2', 'med_peasant_3', 'med_peasant_4', 'med_peasant_5', 'med_peasant_6', 'med_city_dwellers_1', 'med_city_dwellers_2', 'med_rich_citizens_1', 'med_rich_citizens_2', 'med_rich_citizens_3', 'med_rich_citizens_4']
export const MEDIEVAL_POLICE = ['med_king']
export const ALL_VILLAGERS = [...VILLAGER_SLUGS, ...MEDIEVAL_VILLAGERS]
export const ALL_POLICE = [...POLICE_SLUGS, ...MEDIEVAL_POLICE]
// who lives on a map by default (the Office keeps the modern characters)
export const defaultCast = (mapId) => (mapId === 'office'
  ? { civ: VILLAGER_SLUGS.filter((s) => s !== 'male_base' && s !== 'female_base'), pol: POLICE_SLUGS }
  : { civ: MEDIEVAL_VILLAGERS, pol: MEDIEVAL_POLICE })
const ALL = [...ALL_VILLAGERS, ...ALL_POLICE]

export const assets = { chars: {}, anims: { m: [], f: [] }, extra: {}, restPelvis: {}, gunScene: null, bowScene: null, arrowScene: null, ready: false }

const BASE = import.meta.env.BASE_URL
export async function loadAssets(onProgress) {
  if (assets.ready) return
  const mgr = new THREE.LoadingManager()
  mgr.onProgress = (_u, loaded, total) => onProgress?.(loaded / total)
  const loader = new GLTFLoader(mgr)
  const load = (f) => loader.loadAsync(`${BASE}models/${f}`)
  const manifest = await (await fetch(`${BASE}models/characters.json`)).json()
  try { assets.extra = await (await fetch(`${BASE}models/anim_extra.json`)).json() } catch { assets.extra = {} }       // clips from the Universal Animation Library (tools/retarget_ual.py)
  const [am, af, gun, bow, arrow, ...chars] = await Promise.all([load('anims_m.glb'), load('anims_f.glb'), load('guns/pistol.glb'), load('guns/bow.glb'), load('guns/arrow.glb'), ...ALL.map((s) => load(manifest[s].file))])
  assets.gunScene = gun.scene; assets.bowScene = bow.scene; assets.arrowScene = arrow.scene
  assets.anims.m = am.animations
  assets.anims.f = af.animations
  ALL.forEach((slug, i) => {
    const scene = chars[i].scene
    scene.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false
        const m = o.material
        m.flatShading = false; m.roughness = 0.9; m.metalness = 0
        if (m.map) { m.map.anisotropy = 4 }
        m.needsUpdate = true
      }
    })
    assets.chars[slug] = { scene, gender: manifest[slug].gender, height: manifest[slug].height }
  })
  for (const g of ['male_base', 'female_base']) {
    const p = assets.chars[g].scene.getObjectByName('pelvis')
    assets.restPelvis[g[0]] = p.position.clone()
  }
  assets.ready = true
}

// ---------------------------------------------------------------- clips ----
const clipCache = new Map()
function clipsFor(slug) {
  const { gender } = assets.chars[slug]
  const g = gender
  const pelvis = assets.chars[slug].scene.getObjectByName('pelvis')
  const key = `${g}:${pelvis.position.length().toFixed(3)}`
  if (clipCache.has(key)) return clipCache.get(key)
  const ref = assets.restPelvis[g]
  const k = pelvis.position.length() / ref.length()
  const out = {}
  for (const c of assets.anims[g]) {
    const tracks = []
    for (const t of c.tracks) {
      if (t.name.endsWith('.scale')) continue
      if (t.name.endsWith('.position')) {
        if (!t.name.startsWith('pelvis.')) continue
        const v = t.values.slice()
        for (let i = 0; i < v.length; i += 3) {
          v[i] = pelvis.position.x + (v[i] - ref.x) * k
          v[i + 1] = pelvis.position.y + (v[i + 1] - ref.y) * k
          v[i + 2] = pelvis.position.z + (v[i + 2] - ref.z) * k
        }
        tracks.push(new THREE.VectorKeyframeTrack(t.name, t.times, v))
        continue
      }
      tracks.push(t)
    }
    out[c.name] = new THREE.AnimationClip(c.name, c.duration, tracks)
  }
  // clips retargeted from the Universal Animation Library: quaternions per bone (absolute local rotations) and the pelvis' change from rest
  for (const [name, c] of Object.entries(assets.extra || {})) {
    const set = c[g]; if (!set) continue
    const tracks = []
    for (const [bone, tr] of Object.entries(set)) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, c.times, tr.q.flat()))
      if (tr.pos && bone === 'pelvis') {
        const v = []
        for (const d of tr.pos) v.push(pelvis.position.x + d[0] * k, pelvis.position.y + d[1] * k, pelvis.position.z + d[2] * k)
        tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', c.times, v))
      }
    }
    out[name] = new THREE.AnimationClip(name, c.duration, tracks)
  }
  clipCache.set(key, out)
  return out
}

// ------------------------------------------------------------- the monster ----
// Sanity Mode, ghost time: the ghosts turn into the "bone crawler" (Horror Monsters & Zombies pack). It has its own skeleton and no animation
// clips, so it is animated here by hand: a crawling gait (arms and legs swinging in turn), a body that bobs and rolls, and breathing when still.
// It offers the same surface as Actor (root, model, target, ov, play, hold, update ...) so the simulation treats it like any other character.
export async function loadMonster() {
  if (assets.monster || assets.monsterLoading) return assets.monsterLoading
  assets.monsterLoading = new GLTFLoader().loadAsync(`${BASE}models/bone_crawler.glb`).then((g) => {
    g.scene.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false } })
    assets.monster = g.scene
  }).catch((e) => { console.warn('[shhh] monster model failed to load', e); assets.monsterLoading = null })
  return assets.monsterLoading
}
export const MONSTER_SCALE = 1.5

const LIMBS = [['L_Upperarm', 1], ['R_Upperarm', -1], ['L_Thigh', -1], ['R_Thigh', 1]]            // [bone, phase sign]: diagonal pairs swing together
export class MonsterActor {
  constructor({ scale = MONSTER_SCALE } = {}) {
    this.slug = 'monster'
    this.scale = scale
    this.gender = 'm'
    this.root = new THREE.Group()
    this.pivot = new THREE.Group(); this.root.add(this.pivot)         // bob / roll / lean live here
    this.model = cloneSkinned(assets.monster)
    this.sc = scale
    this.model.scale.setScalar(scale)
    this.pivot.add(this.model)
    this.bones = {}
    this.model.traverse((o) => { if (o.isBone) this.bones[o.name] = o })
    this.rest = {}
    for (const n of [...LIMBS.map((l) => l[0]), 'Head', 'Spine01', 'Spine02', 'Waist']) if (this.bones[n]) this.rest[n] = this.bones[n].quaternion.clone()
    // turn the model so its head points along +Z (the way every character faces), and stand it on the ground
    this.root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(this.model), ctr = box.getCenter(new THREE.Vector3())
    const head = this.bones.Head ? this.bones.Head.getWorldPosition(new THREE.Vector3()) : ctr
    this.model.rotation.y = -Math.atan2(head.x - ctr.x, head.z - ctr.z)
    this.root.updateMatrixWorld(true)
    const box2 = new THREE.Box3().setFromObject(this.model)
    this.model.position.y = -box2.min.y
    this.baseY = this.model.position.y
    this.pelvisH = 0.6; this.seatH = 0.3
    this.ov = { lean: 0, leanOsc: 0, leanFreq: 1.6, twist: 0, twistFreq: 2, head: 0, sit: 0, steal: 0, stealDir: new THREE.Vector3(0, 0, 1), aim: 0, aimDir: new THREE.Vector3(0, 0, 1), surrender: 0, fall: 0 }
    this.target = { lean: 0, leanOsc: 0, twist: 0, head: 0, sit: 0, steal: 0, aim: 0, surrender: 0, fall: 0 }
    this.frozen = false
    this.props = {}
    this.phase = Math.random() * 10
    this.gait = Math.random() * 6
    this.moveK = 0; this.moveTarget = 0; this.rate = 1; this.run = 0
    this.curName = 'Idle'
  }

  play(name, _fade, timeScale = 1) {
    this.curName = name
    this.moveTarget = name === 'Walk' || name === 'Run' ? 1 : 0
    this.run = name === 'Run' ? 1 : 0
    this.rate = Math.max(0.6, timeScale)
  }
  setSpeed() {}
  hold() {}                                                           // it carries nothing

  update(dt, t) {
    const ov = this.ov, tg = this.target
    ov.fall += (tg.fall - ov.fall) * (1 - Math.pow(0.02, dt))
    this.moveK += (this.moveTarget - this.moveK) * Math.min(1, dt * 8)
    if (!this.frozen) this.gait += dt * (4.4 + 2.6 * this.rate) * (0.35 + this.moveK)
    const g = this.gait, mk = this.moveK
    // body: bob twice per stride, roll side to side, lean into a run; breathing when still
    ov.steal += (tg.steal - ov.steal) * Math.min(1, dt * 14)            // the claw swipe: a lunge forward with the head thrust out
    const breathe = Math.sin((t + this.phase) * 2.2) * 0.012
    this.pivot.position.y = Math.abs(Math.sin(g)) * 0.06 * mk * this.sc + breathe * this.sc
    this.pivot.rotation.z = Math.sin(g) * 0.1 * mk + Math.sin((t + this.phase) * 1.1) * 0.015
    this.pivot.rotation.x = this.run * 0.12 * mk - ov.fall * 1.4 + ov.steal * 0.42
    this.pivot.position.z = ov.steal * 0.35 * this.sc
    this.model.position.y = this.baseY
    // limbs
    const b = this.bones
    for (const [n, sg] of LIMBS) {
      if (!b[n]) continue
      const swing = Math.sin(g + (sg > 0 ? 0 : Math.PI)) * (0.55 + 0.25 * this.run) * mk
      b[n].quaternion.copy(this.rest[n]).multiply(_q1.setFromAxisAngle(_ax, swing))
    }
    // spine twists against the stride, the head hunts about
    if (b.Spine01) b.Spine01.quaternion.copy(this.rest.Spine01).multiply(_q1.setFromAxisAngle(_ay, Math.sin(g) * 0.12 * mk))
    if (b.Head) b.Head.quaternion.copy(this.rest.Head).multiply(_q1.setFromAxisAngle(_ay, Math.sin((t + this.phase) * 0.9) * (0.25 + ov.head)))
    this.model.updateMatrixWorld(true)
  }

  dispose() {}
}
const _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0)

// ---------------------------------------------------------- tiny props ----
// Held items. Local +Y runs down the arm from the wrist, so props hang along +Y.
export function buildProp(kind, S = 1 / 1.7) {
  const g = new THREE.Group()
  const add = (m) => (g.add(m), m)
  switch (kind) {
    case 'bucket':
      add(mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.17, 8), '#b98557', { y: 0.2 }))
      add(mesh(new THREE.TorusGeometry(0.1, 0.01, 4, 10, Math.PI), '#4a4e5a', { y: 0.27, rz: 0 }))
      add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 8), '#62c1e8', { y: 0.27, mat: { emissive: '#2b86b0', emissiveIntensity: 0.3 } }))
      break
    case 'basket':
      add(mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.14, 8), '#d9a15e', { y: 0.2 }))
      add(mesh(new THREE.TorusGeometry(0.14, 0.012, 4, 10, Math.PI), '#b98557', { y: 0.25 }))
      for (let i = 0; i < 4; i++) add(mesh(new THREE.IcosahedronGeometry(0.05), ['#ff5f5f', '#ffd166', '#8bd16f', '#ff9f68'][i], { x: (i - 1.5) * 0.06, y: 0.29, z: (i % 2) * 0.05 - 0.02 }))
      break
    case 'broom':
      add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.2, 5), '#8d6240', { y: -0.05, rx: 0 }))
      add(mesh(new THREE.ConeGeometry(0.1, 0.3, 6), '#e0b04a', { y: 0.7, rx: Math.PI }))
      break
    case 'hoe':
      add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 5), '#8d6240', { y: 0.1 }))
      add(mesh(new THREE.BoxGeometry(0.18, 0.12, 0.015), '#9aa0ad', { y: 0.65, z: 0.06, rx: 0.6 }))
      break
    case 'axe':
      add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 5), '#8d6240', { y: 0.12 }))
      add(mesh(new THREE.BoxGeometry(0.2, 0.15, 0.03), '#9aa0ad', { y: 0.55, x: 0.09 }))
      break
    case 'rod':
      add(mesh(new THREE.CylinderGeometry(0.01, 0.014, 1.5, 5), '#7a5232', { y: -0.2, z: 0.3, rx: -1.0 }))
      add(mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.9, 3), '#ffffff', { y: 0.2, z: 1.2, rx: 0 }))
      break
    case 'gun': {   // the real pistol (or the bow, in the Forest and Dungeon); in the hand frame +Y is the forearm direction and +Z is "up" when aiming
      const gun = weapon.kind === 'bow' ? makeBow() : makeGun()
      gun.rotation.x = Math.PI / 2
      gun.position.y = 0.05
      gun.scale.setScalar(1.15)
      g.add(gun)
      break
    }
    default: break
  }
  g.scale.setScalar(S)
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false } })
  return g
}

// --------------------------------------------------------------- actor ----
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _id = new THREE.Quaternion()
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0)

function rotateBoneWorld(bone, qWorld) {
  bone.parent.getWorldQuaternion(_pq)
  _q1.copy(_pq).multiply(bone.quaternion)
  _q2.copy(qWorld).multiply(_q1)
  bone.quaternion.copy(_pq.invert().multiply(_q2))
  bone.updateMatrixWorld(true)
}
function aimBone(bone, child, dir, w = 1) {
  bone.getWorldPosition(_v1); child.getWorldPosition(_v2)
  _v2.sub(_v1).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(_v2, dir)
  rotateBoneWorld(bone, _id.clone().slerp(q, w))
}

export class Actor {
  constructor(slug, { scale = 1 } = {}) {
    this.slug = slug
    this.scale = scale
    const a = assets.chars[slug]
    this.gender = a.gender
    this.root = new THREE.Group()
    this.model = cloneSkinned(a.scene)
    this.sc = (TARGET_H / a.height) * scale
    this.model.scale.setScalar(this.sc)
    this.root.add(this.model)
    this.bones = {}
    this.model.traverse((o) => { if (o.isBone) this.bones[o.name] = o })
    this.mixer = new THREE.AnimationMixer(this.model)
    const clips = clipsFor(slug)
    this.actions = {}
    for (const [name, clip] of Object.entries(clips)) {
      const act = this.mixer.clipAction(clip)
      act.setLoop(name === 'Jump' || name === 'Hit_Head' ? THREE.LoopOnce : THREE.LoopRepeat)
      if (name === 'Hit_Head') act.clampWhenFinished = true
      this.actions[name] = act
    }
    this.cur = null
    this.mixer.timeScale = 1
    this.root.updateMatrixWorld(true)
    this.pelvisH = this.bones.pelvis ? this.bones.pelvis.getWorldPosition(new THREE.Vector3()).y : 0.9    // standing hip height
    this.seatH = 0.45                                       // height of the surface being sat on
    // procedural pose layer
    this.ov = { lean: 0, leanOsc: 0, leanFreq: 1.6, twist: 0, twistFreq: 2, head: 0, sit: 0, steal: 0, stealDir: new THREE.Vector3(0, 0, 1), aim: 0, aimDir: new THREE.Vector3(0, 0, 1), surrender: 0, fall: 0 }
    this.target = { lean: 0, leanOsc: 0, twist: 0, head: 0, sit: 0, steal: 0, aim: 0, surrender: 0, fall: 0 }
    this.frozen = false
    this.props = {}
    this.phase = Math.random() * 10
    this.play('Idle', 0)
  }

  play(name, fade = 0.25, timeScale = 1) {
    const next = this.actions[name]
    if (!next) return
    if (this.cur === next) { next.timeScale = timeScale; return }
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(timeScale).play()
    if (this.cur) this.cur.crossFadeTo(next, fade, false)
    next.time = Math.random() * next.getClip().duration * (fade === 0 ? 1 : 0)
    this.cur = next
    this.curName = name
  }
  setSpeed(s) { if (this.cur) this.cur.timeScale = s }

  hold(slot, kind) {                         // slot: 'carry' | 'tool' | 'gun'
    if (this.props[slot]?.kind === kind) return
    if (this.props[slot]) { this.props[slot].obj.parent?.remove(this.props[slot].obj); delete this.props[slot] }
    if (!kind) return
    const hand = this.bones[kind === 'basket' ? 'handL' : 'handR']
    if (!hand) return
    const obj = buildProp(kind, 1 / this.sc)
    hand.add(obj)
    if (kind === 'gun') { obj.rotation.set(0, 0, 0) }
    this.props[slot] = { kind, obj }
  }

  update(dt, t) {
    if (!this.frozen) this.mixer.update(dt)
    const ov = this.ov, tg = this.target
    const k = 1 - Math.pow(0.0005, dt)            // smoothing
    for (const key of ['lean', 'leanOsc', 'twist', 'head', 'sit', 'steal', 'aim', 'surrender']) ov[key] += (tg[key] - ov[key]) * k
    ov.fall += (tg.fall - ov.fall) * (1 - Math.pow(0.02, dt))
    this.model.rotation.x = -ov.fall * 1.5
    const active = Math.abs(ov.lean) > 0.002 || Math.abs(ov.leanOsc) > 0.002 || Math.abs(ov.twist) > 0.002 || Math.abs(ov.head) > 0.002 || ov.sit > 0.002 || ov.steal > 0.002 || ov.aim > 0.002 || ov.surrender > 0.002
    this.model.position.y = -ov.sit * Math.max(0, Math.min(0.85, this.pelvisH - 0.1 - this.seatH)) + ov.fall * 0.3
    this.model.position.z = -ov.fall * 0.25
    if (!active) return
    this.root.updateMatrixWorld(true)
    const b = this.bones
    const rootQ = this.root.getWorldQuaternion(new THREE.Quaternion())
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQ)
    if (ov.sit > 0.002) {
      for (const s of ['L', 'R']) {
        rotateBoneWorld(b['thigh' + s], new THREE.Quaternion().setFromAxisAngle(right, -1.45 * ov.sit))
        rotateBoneWorld(b['shin' + s], new THREE.Quaternion().setFromAxisAngle(right, 1.4 * ov.sit))
      }
    }
    const lean = ov.lean + Math.sin((t + this.phase) * ov.leanFreq * Math.PI * 2) * ov.leanOsc
    if (Math.abs(lean) > 0.002) {
      for (const n of ['spine1', 'spine3']) rotateBoneWorld(b[n], new THREE.Quaternion().setFromAxisAngle(right, lean * 0.5))
    }
    if (Math.abs(ov.twist) > 0.002) {
      const tw = Math.sin((t + this.phase) * ov.twistFreq * Math.PI * 2) * ov.twist
      rotateBoneWorld(b.spine3, new THREE.Quaternion().setFromAxisAngle(_up, tw))
    }
    if (ov.steal > 0.002) {
      rotateBoneWorld(b.spine1, new THREE.Quaternion().setFromAxisAngle(right, 0.38 * ov.steal))
      rotateBoneWorld(b.spine3, new THREE.Quaternion().setFromAxisAngle(right, 0.3 * ov.steal))
      const d = _v3.copy(ov.stealDir).setY(0).normalize().multiplyScalar(0.55)
      d.y = -0.8; d.normalize()
      aimBone(b.upper_armR, b.forearmR, d.clone(), ov.steal)
      aimBone(b.forearmR, b.handR, d.clone(), ov.steal)
    }
    if (ov.aim > 0.002) {
      const d = ov.aimDir.clone().normalize()
      aimBone(b.upper_armR, b.forearmR, d, ov.aim)
      aimBone(b.forearmR, b.handR, d, ov.aim)
      const dl = d.clone().addScaledVector(right, -0.22).normalize()
      aimBone(b.upper_armL, b.forearmL, dl, ov.aim)
      aimBone(b.forearmL, b.handL, dl, ov.aim)
    }
    if (ov.surrender > 0.002) {
      for (const sd of ['L', 'R']) {
        const dir = new THREE.Vector3(sd === 'L' ? 0.45 : -0.45, 1, 0.25).normalize()
        // note: character-left is world +X when facing +Z, then rotated by the root
        dir.applyQuaternion(rootQ)
        aimBone(b['upper_arm' + sd], b['forearm' + sd], dir, ov.surrender)
        aimBone(b['forearm' + sd], b['hand' + sd], dir, ov.surrender)
      }
    }
    if (Math.abs(ov.head) > 0.002) {
      const h = Math.sin((t + this.phase) * 0.9) * ov.head
      rotateBoneWorld(b.head, new THREE.Quaternion().setFromAxisAngle(_up, h))
    }
  }

  dispose() { this.mixer.stopAllAction() }
}
