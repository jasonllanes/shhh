import * as THREE from 'three'
import { world, resolve, findPath, isFree, segmentBlocked, groundHeight, nearestFreePoint, mulberry32 } from './world.js'
import { Actor, MonsterActor, MONSTER_SCALE, loadMonster, VILLAGER_SLUGS, POLICE_SLUGS, ALL_VILLAGERS, ALL_POLICE, defaultCast, assets } from './actors.js'
import { weapon } from './weapon.js'
import { buildLootMesh, buildLootMarker, lootIcons } from './loot.js'
import { mesh, mat } from './village.js'
import { lib } from './props.js'
import { input, consume, setViewMode, setCursor } from './input.js'
import { Viewmodel, Hands, makeArrow } from './gun.js'
import { sfx, setDark } from './sfx.js'
import { rulesOf } from './modes.js'
import { lootInfo } from './objects.js'
import { DeerActor } from './deer.js'
import * as RULES from './rules.js'
import { buildHide, HIDE_KINDS } from './hides.js'
import { netMethods } from './simnet.js'

// ------------------------------------------------------------ tuning -------
const WALK = 1.9, RUN = 4.8, NPC_RUN = 3.9, CLAW_DMG = 25
const VIEW_RANGE = 26, SPOT_RANGE = 24
const STEAL_TIME = 4.2, STEAL_REACH = 2.7
const FLASH_RANGE = 16, FLASH_TIME = 4.5                     // flashbang: how far it reaches, and for how long the guards are blind
const FIRE_COOLDOWN = 1.0
const MAX_SHOT_RANGE = 48                     // click-to-shoot range in third person
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const HUMAN_FOV_HALF = 0.95, BOT_FOV_HALF = 0.95
const CIVILIANS = VILLAGER_SLUGS.filter((s) => s !== 'male_base' && s !== 'female_base')

const THIEF_NAMES = ['Sneaky Pete', 'Mittens', 'Bubbles', 'Whisper', 'Doughnut', 'Pickle', 'Biscotti', 'Noodle']
const POLICE_NAMES = ['Guard Biscuit', 'Sgt. Waffles', 'Guard Pudding', 'Capt. Muffin', 'Guard Cocoa', 'Sgt. Pretzel']
const KIND_WEIGHT = { desk: 2.2, chop: 1.0, stroll: 2.2, chat: 1.9, browse: 1.1, hoe: 0.9, draw: 0.9, fish: 0.7, sweep: 0.8, sit: 1.0, visit: 0.8, idle: 0.6, read: 0.5 }

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const rand = (a, b) => a + Math.random() * (b - a)
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
const turnToward = (cur, target, maxStep) => { const d = wrap(target - cur); return cur + Math.max(-maxStep, Math.min(maxStep, d)) }
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const r2 = (v) => Math.round(v * 100) / 100

// a crate (real model) for treasure that sits on the ground to rest on
function pedestal(h) {
  const geo = lib.geos['rest/crate']
  if (!geo) return null
  const m = new THREE.Mesh(geo, lib.mats['rest/crate'])
  m.scale.set(0.5, h / 0.8, 0.5); m.position.y = -h; m.castShadow = true
  const g = new THREE.Group(); g.add(m); return g
}

// ------------------------------------------------------------ particles ----
class Fx {
  constructor(root) {
    this.group = new THREE.Group(); root.add(this.group)
    this.parts = []
    const geo = new THREE.OctahedronGeometry(0.09, 0)
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#fff' }))
      m.visible = false; this.group.add(m)
      this.parts.push({ m, life: 0, max: 1, v: new THREE.Vector3(), g: 8, s: 1 })
    }
    this.arrows = []                                          // arrows in flight (the bow)
    if (assets.arrowScene) for (let i = 0; i < 6; i++) { const m = makeArrow(); m.visible = false; this.group.add(m); this.arrows.push({ m, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1, life: 0 }) }
    this.rings = []
    const rg = new THREE.RingGeometry(0.85, 1, 28); rg.rotateX(-Math.PI / 2)
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }))
      m.visible = false; this.group.add(m); this.rings.push({ m, life: 0, max: 1, r: 1 })
    }
    this.lines = []
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1), new THREE.MeshBasicMaterial({ color: '#fff3b0' }))
      m.visible = false; this.group.add(m); this.lines.push({ m, life: 0 })
    }
  }
  burst(x, y, z, color, n = 14, speed = 3.2, size = 1) {
    let k = 0
    for (const p of this.parts) {
      if (p.life > 0) continue
      p.life = p.max = 0.55 + Math.random() * 0.5
      p.m.position.set(x, y, z); p.m.material.color.set(color); p.m.visible = true
      p.v.set((Math.random() - 0.5) * speed, Math.random() * speed * 1.1 + 0.8, (Math.random() - 0.5) * speed)
      p.s = size * (0.7 + Math.random() * 0.8)
      if (++k >= n) break
    }
  }
  ring(x, z, color, r = 3, life = 0.9, y = 0.1) {
    const q = this.rings.find((r2) => r2.life <= 0); if (!q) return
    q.life = q.max = life; q.r = r; q.m.position.set(x, y, z); q.m.material.color.set(color); q.m.visible = true
  }
  // a shot's visible path: an arrow in flight (bow) or a quick tracer line (pistol)
  shot(a, b) {
    if (weapon.kind !== 'bow') return this.line(a, b)
    const q = this.arrows.find((r) => r.life <= 0); if (!q) return this.line(a, b)
    q.from.copy(a); q.to.copy(b); q.t = 0; q.dur = Math.max(0.06, a.distanceTo(b) / 55); q.life = q.dur + 0.25
    q.m.visible = true; q.m.position.copy(a); q.m.lookAt(b)
  }
  line(a, b, color = '#fff3b0') {
    const q = this.lines.find((l) => l.life <= 0); if (!q) return
    q.life = 0.09; q.m.visible = true; q.m.material.color.set(color)
    q.m.position.copy(a).lerp(b, 0.5); q.m.scale.set(1, 1, a.distanceTo(b)); q.m.lookAt(b)
  }
  update(dt) {
    for (const p of this.parts) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) { p.m.visible = false; continue }
      p.v.y -= p.g * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.scale.setScalar(p.s * Math.min(1, p.life / p.max * 1.6))
      p.m.rotation.x += dt * 6; p.m.rotation.y += dt * 5
    }
    for (const q of this.rings) {
      if (q.life <= 0) continue
      q.life -= dt
      if (q.life <= 0) { q.m.visible = false; continue }
      const k = 1 - q.life / q.max
      q.m.scale.setScalar(0.4 + k * q.r); q.m.material.opacity = 0.85 * (1 - k)
    }
    for (const l of this.lines) { if (l.life <= 0) continue; l.life -= dt; if (l.life <= 0) l.m.visible = false }
    for (const q of this.arrows) {
      if (q.life <= 0) continue
      q.life -= dt; q.t += dt
      q.m.position.lerpVectors(q.from, q.to, Math.min(1, q.t / q.dur))
      if (q.life <= 0) q.m.visible = false
    }
  }
}

function makeMarker(color) {
  const g = new THREE.Group()
  const m = mesh(new THREE.ConeGeometry(0.2, 0.42, 4), color, { rx: Math.PI, mat: { emissive: color, emissiveIntensity: 0.7 }, cast: false, receive: false })
  g.add(m)
  g.add(mesh(new THREE.OctahedronGeometry(0.1, 0), '#ffffff', { y: 0.38, mat: { emissive: '#ffffff', emissiveIntensity: 0.6 }, cast: false, receive: false }))
  return g
}

// ============================================================== SIM ========
export class Sim {
  constructor({ settings, demo = false, cb = {}, match = null, net = null }) {
    this.settings = settings
    {                                                        // which character skins this map uses (Map Workshop)
      const ch = settings.custom?.characters, cast = defaultCast(world.id)       // the Office keeps the modern characters; the Forest and Dungeon have the medieval folk
      this.civ = ch ? ALL_VILLAGERS.filter((x) => ch.includes(x)) : []
      this.pol = ch ? ALL_POLICE.filter((x) => ch.includes(x)) : []
      if (!this.civ.length) this.civ = cast.civ
      if (!this.pol.length) this.pol = cast.pol
      weapon.kind = world.id === 'office' ? 'gun' : 'bow'                         // pistol in the Office, the king's bow elsewhere
    }
    this.mode = settings.mode || 'steal'                      // 'steal' | 'killer' | 'sanity'
    this.ghostCycles = 0; this.morphQ = null
    this.sanity = 0; this.ghostT = 0                         // sanity mode: the citizen's sanity (0-100) and the seconds of ghost time left
    this.hurtT = 0; this.shake = 0; this.hurtDir = null
    this.dark = 0                                            // 0-1: how far the world has gone dark (Sanity Mode ghost time)
    this.taskCd = 0                                          // seconds before the next task / theft can be started
    this.puzzleOpen = false                                  // sanity mode: a task puzzle is on screen
    this.gm = 'free'; this.ghost = null                      // online ghost: view mode ('free' | 'police' | 'player') and the free camera's position
    this.chatTarget = null
    this.scoped = false                                      // aiming (third person: the crosshair only shows, and you can only shoot, while scoped)
    this.aimMode = settings.aimMode || 'tap'
    this.demo = demo
    if (settings.mode === 'sanity' && !demo) loadMonster()                  // (3.8 MB, fetched only when it is needed)
    this.cb = cb
    this.match = demo ? null : match                         // a multiplayer round (null: solo, or the menu background)
    this.net = this.match ? net : null                       // the RoomNet that carries it
    this.isAuth = !this.match || !!this.match.host           // the referee runs the rules and the bots (solo: you; online: the host)
    this.rng = this.match ? mulberry32((this.match.seed ^ 0x5bd1e995) >>> 0) : Math.random   // seeded online: every player gets the same treasure, spawns and skins
    this.uiPaused = false                                    // online: the pause menu is open (the world keeps running for the others)
    this.spectating = false                                  // online: out of the round, watching a teammate
    this.seats = []                                          // the characters players sit in, by id - 1
    this.me = null                                           // online: the character I own (this.human may be a teammate I am watching)
    this.root = new THREE.Group()
    this.agentsGroup = new THREE.Group(); this.root.add(this.agentsGroup)
    this.lootGroup = new THREE.Group(); this.root.add(this.lootGroup)
    this.alertGroup = new THREE.Group(); this.root.add(this.alertGroup)
    this.fx = new Fx(this.root)
    this.agents = []
    this.loot = []
    this.hides = []
    this.alerts = []
    this.human = null
    this.status = demo ? 'demo' : 'intro'
    this.introT = 6.6                                        // a few quiet seconds (nobody moves) before the 3-2-1
    this.time = 0
    this.paused = false
    this.timeLeft = (settings.minutes || 6) * 60
    this.stolen = 0
    this.rules = rulesOf(settings)                             // the ruleset on top of the mode: classic | infection | tagwar | race | sod | sanity
    this.elimEvery = Math.max(20, Math.min(180, +settings.elimEvery || 60)); this.elimT = this.elimEvery; this.elimCount = 0       // Steal or Die: seconds between eliminations
    this.respawnQ = []; this.inspMarks = new Map(); this.inspCd = 0; this.elimOrder = []
    this.hunt = this.rules === 'hunt'                          // Herd Hunt: the players are deer in a herd of AI deer; one hunter with a few arrows
    this.herds = []; this.panic = null; this.target = this.hunt ? 0 : (settings.loot || 5); this.convCount = 0
    this.nextId = 1
    this.fireCd = 0
    this.shotRecent = 0
    this.result = null
    this.endT = 0
    this.hudT = 0
    this.suspTickT = 0
    this.witnessT = 0
    this.zoom = 0
    this.heat = 0
    this.shots = 0
    this.stats = { aimNpc: 0, aimThief: 0, misfire: 0, why: {} }
    this.cam = { yaw: 0, pitchT: world.cfg?.cam?.pitch ?? 0.38, pitchF: 0.05, dist0: world.cfg?.cam?.dist ?? 6.6, fov: 58, pos: new THREE.Vector3(0, 30, 60), look: new THREE.Vector3(), orbit: Math.random() * 6.28 }
    this.viewDir = new THREE.Vector3(0, 0, 1)
    this.view = settings.view === 'fps' ? 'fps' : 'tps'      // first / third person
    this.camFollow = settings.camFollow !== false            // third person: camera swings behind where you're facing
    this.camIdle = 0                                         // seconds since the player last moved the camera by hand
    this._follow = 0                                         // how strongly this frame's movement wants the camera to follow
    this.hover = null                                        // person under the cursor (third person)
    this.camera = null
    this._d = new THREE.Vector3()
    this.hlMats = new Map()
    this.revealMats = new Map()
    this.ghostMats = new Map()                               // Sanity Mode: the red glow on the ghosts (citizen's view)
    this.reveal = null                                       // thieves revealed at game over
    this.hoverRing = mesh(new THREE.TorusGeometry(0.62, 0.07, 6, 24), '#ff3355', { rx: Math.PI / 2, mat: { emissive: '#ff1744', emissiveIntensity: 1.3 }, cast: false, receive: false })
    this.hoverRing.visible = false; this.root.add(this.hoverRing)
    this.seatTarget = null
    this.seatRing = mesh(new THREE.TorusGeometry(0.7, 0.07, 6, 24), '#7be07b', { rx: Math.PI / 2, mat: { emissive: '#3ddc6a', emissiveIntensity: 1.3 }, cast: false, receive: false })
    this.seatRing.material = this.seatRing.material.clone(); this.seatRing.material.depthTest = false; this.seatRing.renderOrder = 20
    this.seatRing.visible = false; this.root.add(this.seatRing)
    this.chatRing = mesh(new THREE.TorusGeometry(0.62, 0.07, 6, 24), '#6ec6ff', { rx: Math.PI / 2, mat: { emissive: '#2f9bff', emissiveIntensity: 1.3 }, cast: false, receive: false })
    this.chatRing.material = this.chatRing.material.clone(); this.chatRing.material.depthTest = false; this.chatRing.renderOrder = 20
    this.chatRing.visible = false; this.root.add(this.chatRing)
    this.camPos = new THREE.Vector3()
    this.setup()
    if (this.net) this.net.attachGame((from, m) => this.netMessage(from, m))
  }

  // ------------------------------------------------------------- setup ----
  setup() {
    const s = this.settings
    const posts = world.posts
    if (!this.demo) {
      // everything that makes up the shared world (treasure, spawns, names, skins) is drawn from `rng` - seeded online, so everybody gets the same
      const rng = this.rng
      const rr = (a, b) => a + rng() * (b - a)
      const pk = (arr) => arr[Math.floor(rng() * arr.length)]
      const shuffle = (arr) => { const o = [...arr]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [o[i], o[j]] = [o[j], o[i]] } return o }
      const spots = shuffle(world.lootSpots).slice(0, this.hunt ? 0 : s.loot)
      for (const sp of spots) this.addLoot(sp)
      this.addHides()

      const killer = this.mode === 'killer'
      const nPolice = killer ? 0 : s.police, nThieves = killer ? Math.max(2, s.thieves) : s.thieves     // Steal or Die Mode: everybody is a player, no police
      let humanRole = this.match ? null : killer ? 'thief' : s.role === 'random' ? pick(['thief', 'police']) : s.role
      this.humanRole = humanRole
      const police = [], thieves = []
      const policeNames = this.hunt ? shuffle(['Hunter Oak', 'Hunter Pine', 'Hunter Birch', 'Hunter Ash']) : shuffle(POLICE_NAMES)
      const thiefNames = shuffle(THIEF_NAMES)
      for (let i = 0; i < nPolice; i++) {
        const sp = world.cfg.policeSpawn(i, nPolice)
        const a = this.makeAgent('police', this.mode === 'sanity' ? pk(this.civ) : this.pol[i % this.pol.length], sp.x, sp.z, rng)     // (Sanity Mode: the citizen is an ordinary villager)
        if (this.skillKind() === 'police') { a.flash = s.flash ?? 2; a.swap = s.swap ?? 1 }
        a.name = policeNames[i % policeNames.length]; police.push(a)
      }
      for (let i = 0; i < nThieves; i++) {
        // anywhere on the map (not on top of the guards' start), and not always out at the rim: any chore spot or open ground, drawn from `rng`
        const ctr = world.cfg.center
        const far = posts.filter((q) => q.kind !== 'visit' && Math.hypot(q.x - ctr.x, q.z - ctr.z) > 9 && !thieves.some((o) => Math.hypot(q.x - o.x, q.z - o.z) < 8))
        let p = null
        if (rng() < 0.5) {                                                    // half the time: a random patch of open ground anywhere on the map
          const half = (world.cfg.navHalf || 40) - 6
          for (let k = 0; k < 40 && !p; k++) {
            const x = ctr.x + (rng() * 2 - 1) * half, z = ctr.z + (rng() * 2 - 1) * half
            if (isFree(x, z) && Math.hypot(x - ctr.x, z - ctr.z) > 9 && !thieves.some((o) => Math.hypot(x - o.x, z - o.z) < 8)) p = { x, z }
          }
        }
        if (!p) p = pk(far.length ? far : posts.filter((q) => q.kind !== 'visit'))
        const a = this.makeAgent('thief', pk(this.civ), p.x + rr(-1, 1), p.z + rr(-1, 1), rng)
        a.name = thiefNames[i % thiefNames.length]; thieves.push(a)
        if (this.skillKind() === 'thief') { a.flash = killer ? 0 : (s.flash ?? 2); a.swap = s.swap ?? 1 }               // thief skills: flashbangs and look swaps left
      }
      for (const p of police) p.ammo = Math.max(8, nThieves * 3 + 5)                       // (Herd Hunt: the hunter's arrows)
      if (this.match) this.netSeat(police, thieves)
      else this.human = humanRole === 'police' ? police[0] : thieves[0]
      if (this.human) { this.human.human = true; this.human.name = 'You' }
      this.cam.yaw = this.human ? Math.atan2(world.cfg.center.x - this.human.x, world.cfg.center.z - this.human.z) : 0
      for (const t of thieves) if (!t.human && !t.remote) this.initThiefBot(t)
      for (const p of police) if (!p.human && !p.remote) this.initPoliceBot(p)
      if (this.human) this.human.walkSpeed = 2.0
      if (this.human?.kind === 'police') this.viewmodel = new Viewmodel()
      if (this.human) this.hands = new Hands(this.human.kind === 'police' ? '#1c3260' : '#262b3a')
      input.mode = this.view
      this.refreshCursor()
    }
    // villagers
    const count = this.demo ? 36 : s.npcs
    for (let i = 0; i < count; i++) {
      const p = pick(posts)
      const a = this.makeAgent('npc', pick(this.civ), p.x + rand(-1.5, 1.5), p.z + rand(-1.5, 1.5))
      a.name = this.hunt ? 'Deer' : 'Villager'
      a.st = 'choose'; a.t = Math.random() * 3
    }
    this.buildGates()
    // ensure nobody spawns inside scenery
    for (const a of this.agents) { resolve(a); a.actor.root.position.set(a.x, 0, a.z) }
    this.updateMarkers(0)
  }

  makeAgent(kind, slug, x, z, rng = Math.random) {
    const baseScale = kind === 'police' ? 1 : 0.96 + rng() * 0.08
    const deer = this.hunt && kind !== 'police'                  // (in Herd Hunt everybody but the hunter is a deer)
    const actor = deer ? new DeerActor({ scale: 1.15, stag: rng() < 0.45, coat: Math.floor(rng() * 5) }) : new Actor(slug, { scale: baseScale })
    if (deer) slug = 'deer'
    const a = {
      id: this.nextId++, kind, slug, baseScale, human: false, hp: 100, actor, x, z, yaw: rng() * 6.28, speed: 0,
      alive: true, caught: false, hidden: false, noClip: false, noClipFinal: false,
      path: [], st: 'choose', t: Math.random() * 2, post: null, dest: null,
      walkSpeed: 1.65 + rng() * 0.45, idleAnim: rng() < 0.5 ? 'Idle' : 'Idle2', workAnim: null,
      stealing: false, stealP: 0, stolen: 0, spotted: 0, sprinting: false, emoting: false, working: false,
      aimT: 0, aimTarget: null, susp: new Map(), carryLeft: 0, stuck: 0, frozenT: 0, name: kind, cooldown: 0,
      marker: null, speedTarget: 0, owner: null, remote: false, net: null,
    }
    actor.root.position.set(x, 0, z)
    this.agentsGroup.add(actor.root)
    this.agents.push(a)
    return a
  }

  // Sanity Mode: lockers / kegs / crates the citizen can hide in during ghost time (see world.js placeHides)
  addHides() {
    this.hides = []
    this.hideGroup = new THREE.Group(); this.root.add(this.hideGroup)
    for (const h of world.hides || []) {
      const y = groundHeight(h.x, h.z)
      const g = buildHide(h.kind)
      if (g) { g.position.set(h.x, y, h.z); g.rotation.y = h.yaw; this.hideGroup.add(g) }
      const ring = mesh(new THREE.TorusGeometry(0.95, 0.06, 6, 28), '#7be07b', { rx: Math.PI / 2, mat: { emissive: '#3ddc6a', emissiveIntensity: 1.2, transparent: true, opacity: 0.85 }, cast: false, receive: false })
      ring.position.set(h.x, y + 0.06, h.z); ring.visible = false; this.hideGroup.add(ring)
      this.hides.push({ ...h, group: g, ring })
    }
  }

  hideTaken(spot, by) { return this.agents.some((o) => o !== by && o.hidden && dist(o, spot) < 0.8) }

  enterHide(a, s) {
    a.hideIn = s; a.hidden = true; a.x = s.x; a.z = s.z; a.speed = 0; a.path = []
    a.stealing = false; a.emoting = false; a.actor.root.visible = false
    this.hideLook = { yaw: 0, pitch: 0 }
    if (s.group) s.group.visible = false                    // (only on your own screen: from inside, its walls would block the view; everybody else still sees it)
    sfx.door()
    this.toast('You are hiding. Stay quiet…', 'good', 'tickV2')
  }

  exitHide(a, msg) {
    const s = a.hideIn
    if (!s) return
    a.hideIn = null; a.hidden = false
    if (s.group) s.group.visible = true
    a.x = s.x + Math.sin(s.yaw) * 1.2; a.z = s.z + Math.cos(s.yaw) * 1.2; a.yaw = s.yaw; a.speed = 0
    this.cam.yaw = s.yaw
    sfx.door()
    if (msg) this.toast(msg, 'good', 'tickV2')
  }

  // while hidden: no walking; E (or the end of ghost time) brings you back out
  hiddenUpdate(a, dt) {
    a.speed = 0
    for (const k of ['KeyC', 'KeyQ', 'KeyF', 'KeyR', 'KeyT', 'KeyX', 'KeyV']) consume(k)
    input.lmbPressed = false; input.rmbPressed = false
    const out = consume('KeyE')
    if (this.ghostT <= 0) return this.exitHide(a, 'The ghosts have faded. You came out.')
    if (out) return this.exitHide(a)
    this.prompt = { text: 'Press E to come out', key: 'E' }
  }

  // the view from inside: a fixed eye in the spot, looking out through its hole (you can only turn a little)
  hideCamera(h, dt) {
    const c = this.cam, s = h.hideIn, k = HIDE_KINDS[s.kind], L = this.hideLook || (this.hideLook = { yaw: 0, pitch: 0 })
    L.yaw = clamp(L.yaw - input.dx * 0.0022, -0.6, 0.6); L.pitch = clamp(L.pitch + input.dy * 0.0022, -0.3, 0.3)
    input.dx = input.dy = input.wheel = 0
    const yaw = s.yaw + L.yaw, cp = Math.cos(L.pitch)
    this.viewDir.set(Math.sin(yaw) * cp, -Math.sin(L.pitch), Math.cos(yaw) * cp)
    this.camPos.set(s.x + Math.sin(s.yaw) * 0.1, groundHeight(s.x, s.z) + k.eye, s.z + Math.cos(s.yaw) * 0.1)
    c.pos.copy(this.camPos); c.look.copy(this.camPos).add(this.viewDir)
    c.fov = 56 - this.dark * 14; c.yaw = yaw
    h.actor.root.visible = false
  }

  updateHides(dt) {
    if (!this.hides?.length) return
    const show = this.mode === 'sanity' && this.ghostT > 0 && this.human?.kind === 'police' && !this.human?.hideIn && this.status === 'playing'
    for (const s of this.hides) {
      s.ring.visible = show && !this.hideTaken(s, this.human)
      if (s.ring.visible) s.ring.scale.setScalar(1 + Math.sin(this.time * 5 + s.id) * 0.08)
    }
  }

  addLoot(spot) {
    const group = new THREE.Group()
    group.position.set(spot.x, spot.y, spot.z)
    const item = buildLootMesh(spot.kind)
    group.add(item)
    if (spot.ped) { const ped = pedestal(spot.y); if (ped) group.add(ped) }
    const marker = buildLootMarker()
    marker.group.position.y = spot.ring ? 0.02 : -spot.y
    group.add(marker.group)
    this.lootGroup.add(group)
    const info = lootInfo(spot.kind)
    this.loot.push({ id: this.loot.length, spot, x: spot.x, z: spot.z, group, item, marker, taken: false, claimed: null, bob: Math.random() * 6, value: info.value, time: info.time, tier: info.tier })
  }

  // what a thief bot goes for: treasure (Steal), or in Sanity Mode a task the citizen has already finished (to undo it)
  lootWanted(l) { return this.mode === 'sanity' ? l.taken : !l.taken }

  initThiefBot(a) { a.tb = { mode: 'blend', t: rand(2, 6), wait: 0, chk: 0, target: null }; a.walkSpeed = rand(1.7, 2.0) }
  initPoliceBot(a) { a.pb = { mode: 'choose', t: 0, investigate: null, wait: 0 }; a.walkSpeed = 2.0 }

  // ----------------------------------------------------------- helpers ----
  viewYaw(a) { return a.human ? this.cam.yaw : (a.vyaw ?? a.yaw) }

  canSee(p, t, range = VIEW_RANGE, half = BOT_FOV_HALF) {
    if (t.hidden || p.hidden || p.blindT > 0) return false          // (a flashbang blinds the guards for a few seconds)
    const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz)
    if (d > range) return false
    if (d > 1.5 && Math.abs(wrap(Math.atan2(dx, dz) - this.viewYaw(p))) > half) return false
    return !segmentBlocked(p.x, p.z, t.x, t.z)
  }

  // may this character fire (police; in Steal or Die Mode everybody)
  // (Sanity Mode: the citizen carries no weapon at all; only the ghosts can fire, and only in ghost time)
  // Sanity Mode, ghost time: a ghost turns into a monster and can do one thing only: claw at the citizen
  isMonster(a) { return this.mode === 'sanity' && this.ghostT > 0 && a.kind === 'thief' }
  canKill(a) { if (this.mode === 'killer') return a.kind === 'thief'; if (this.mode === 'sanity') return a.kind === 'thief' ? this.ghostT > 0 : true; return a.kind === 'police' }
  shootable(p, x) {
    if (x === p || x.hidden || x.caught || (x.kind !== 'thief' && !x.alive)) return false
    if (this.mode === 'killer') return true
    if (p.kind === 'police') return x.kind !== 'police'
    return x.kind === 'police'                                // a ghost only goes for the citizen
  }

  livePolice() { return this.agents.filter((a) => a.kind === 'police' && a.alive) }
  freeThieves() { return this.agents.filter((a) => a.kind === 'thief' && !a.caught && a.alive) }

  // Would a guard plausibly notice `a` right now? (range / field-of-view are a little wider than the real spotting rule)
  isSafe(a, range = 30, fov = 1.3) {
    if (this.mode === 'sanity') return true                   // nobody can be shot or arrested in Sanity Mode
    for (const p of this.livePolice()) {
      if (p.hidden) continue
      const d = dist(p, a)
      if (d > range) continue
      if (d < 4) return false
      if (segmentBlocked(p.x, p.z, a.x, a.z)) continue
      if (Math.abs(wrap(Math.atan2(a.x - p.x, a.z - p.z) - this.viewYaw(p))) < fov) return false
    }
    return true
  }

  toast(text, tone = 'info', icon) { this.cb.toast?.({ id: Math.random(), text, tone, icon }) }

  clearPose(a) {
    const t = a.actor.target
    t.lean = t.leanOsc = t.twist = t.head = t.sit = 0
    a.actor.hold('tool', null)
    a.workAnim = null
    a.working = false
  }

  // a free spot close by with nobody standing on it
  openSpotNear(a) {
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * 6.283, r = 2.5 + Math.random() * (3 + i * 0.5)
      const x = a.x + Math.cos(ang) * r, z = a.z + Math.sin(ang) * r
      if (!isFree(x, z)) continue
      let crowd = 0
      for (const o of this.agents) if (o !== a && !o.hidden && Math.hypot(o.x - x, o.z - z) < 1.3) crowd++
      if (!crowd) return { x, z }
    }
    return nearestFreePoint(a.x, a.z)
  }

  // ------------------------------------------------------- movement -------
  setPath(a, x, z, finalNoClip = false, reach = 0.2) {
    a.path = findPath(a.x, a.z, x, z)
    a.dest = { x, z }
    a.reach = reach
    a.noClipFinal = finalNoClip
    a.noClip = false
    a.stuck = 0; a.repaths = 0; a.tripT = 0
  }

  follow(a, dt, speed) {
    if (!a.path.length) { a.speed = 0; return true }
    const w = a.path[0]
    const dx = w.x - a.x, dz = w.z - a.z, d = Math.hypot(dx, dz)
    const last = a.path.length === 1
    if (d < (last ? (a.reach ?? 0.2) : 0.45)) {
      a.path.shift()
      if (!a.path.length) { a.speed = 0; return true }
      return false
    }
    const step = Math.min(d, speed * dt)
    const px = a.x, pz = a.z
    a.x += (dx / d) * step; a.z += (dz / d) * step
    a.speed += (speed - a.speed) * Math.min(1, dt * 10)
    a.yaw = turnToward(a.yaw, Math.atan2(dx, dz), 9 * dt)
    if (last && a.noClipFinal && d < 0.9) a.noClip = true
    if (!a.noClip) resolve(a)
    a.tripT = (a.tripT || 0) + dt
    // stuck handling: re-plan once or twice, then give the destination up (and as a last resort pop to open ground)
    if (Math.hypot(a.x - px, a.z - pz) < step * 0.25) {
      a.stuck += dt
      if (a.stuck > 1.0 && a.dest) {
        a.repaths = (a.repaths || 0) + 1
        if (a.repaths >= 3) {
          const p = nearestFreePoint(a.x, a.z)
          a.x = p.x; a.z = p.z; a.path = []; a.speed = 0; a.aborted = true
          return true
        }
        const d2 = a.dest
        a.path = findPath(a.x, a.z, d2.x + rand(-1.5, 1.5), d2.z + rand(-1.5, 1.5))
        a.stuck = 0
      }
    } else a.stuck = Math.max(0, a.stuck - dt)
    // hard cap on one trip so nobody walks in circles forever
    if (a.tripT > 70) { a.path = []; a.speed = 0; a.aborted = true; return true }
    return false
  }

  // ------------------------------------------------ civilian behaviour ----
  releasePost(a) { if (a.post && a.post.occ === a.id) a.post.occ = null; a.post = null }

  pickPost(a) {
    const cands = world.posts.filter((p) => !p.occ && Math.hypot(p.x - a.x, p.z - a.z) > 4)
    if (!cands.length) { a.t = 1; a.st = 'wait'; return }
    let total = 0; const ws = cands.map((p) => { const w = KIND_WEIGHT[p.kind] || 1; total += w; return w })
    let r = Math.random() * total, post = cands[0]
    for (let i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) { post = cands[i]; break } }
    a.post = post; if (post.kind !== 'stroll') post.occ = a.id
    if (post.kind === 'stroll') {
      let x = post.x, z = post.z
      for (let i = 0; i < 6; i++) { const tx = post.x + rand(-2, 2), tz = post.z + rand(-2, 2); if (isFree(tx, tz)) { x = tx; z = tz; break } }
      this.setPath(a, x, z, false, 1.0)
    } else this.setPath(a, post.x, post.z, !isFree(post.x, post.z), 0.2)
    a.st = 'go'
  }

  arrive(a) {
    const p = a.post
    if (!p || a.aborted) { a.aborted = false; this.releasePost(a); a.st = 'choose'; a.speed = 0; return }
    if (p.kind !== 'stroll') { a.x = p.x; a.z = p.z }
    a.speed = 0; a.noClip = false
    a.st = 'work'; a.working = true
    a.t = rand(p.dur[0], p.dur[1])
    a.workYaw = p.yaw
    this.applyPose(a, p.kind, p.seat ?? 0.3)
    if (p.kind === 'visit') { a.st = 'enter'; a.t = 0.9 }
  }

  // the body language of a chore (online, also what other players' screens show for a bot at work)
  applyPose(a, kind, seat = 0.3) {
    const t = a.actor.target
    a.workAnim = 'Idle'
    switch (kind) {
      case 'chat': a.workAnim = 'Talk'; break
      case 'browse': a.workAnim = 'Idle2'; t.head = 0.5; break
      case 'sit': t.sit = 1; a.actor.seatH = seat; break
      case 'desk': t.sit = 1; a.actor.seatH = seat; t.lean = 0.14; t.leanOsc = 0.05; a.actor.ov.leanFreq = 0.4; t.head = 0.25; break
      case 'hoe': t.lean = 0.35; t.leanOsc = 0.3; a.actor.ov.leanFreq = 0.7; a.actor.hold('tool', 'hoe'); break
      case 'chop': t.lean = 0.3; t.leanOsc = 0.38; a.actor.ov.leanFreq = 0.95; a.actor.hold('tool', 'axe'); break
      case 'draw': t.lean = 0.28; t.leanOsc = 0.25; a.actor.ov.leanFreq = 0.55; a.actor.hold('tool', 'bucket'); break
      case 'sweep': t.lean = 0.22; t.twist = 0.32; a.actor.ov.twistFreq = 0.8; a.actor.hold('tool', 'broom'); break
      case 'fish': a.workAnim = 'Idle2'; a.actor.hold('tool', 'rod'); break
      case 'read': a.workAnim = 'Idle2'; t.head = 0.6; break
      default: break
    }
  }

  endWork(a) {
    const p = a.post
    this.clearPose(a)
    if (p?.kind === 'browse' && Math.random() < 0.6) { a.actor.hold('carry', 'basket'); a.carryLeft = 2 }
    else if (p?.kind === 'draw') { a.actor.hold('carry', 'bucket'); a.carryLeft = 1 }
    else if (a.carryLeft > 0 && --a.carryLeft <= 0) a.actor.hold('carry', null)
    this.releasePost(a)
    a.st = 'choose'
  }

  civilThink(a, dt) {
    if (a.sprinting && a.st !== 'go' && a.st !== 'taskgo' && a.kind === 'npc') a.sprinting = false
    switch (a.st) {
      case 'choose':
        if (a.taskPt) this.endNpcTask(a)
        if (this.npcLeaveStart(a)) break
        if (this.npcTaskStart(a)) break
        if (a.kind === 'npc' && Math.random() < 0.14 && this.tryPair(a)) break; this.pickPost(a); break
      case 'exitgo': {
        const g = a.gate
        if (!g) { a.st = 'choose'; break }
        const arrived = this.follow(a, dt, a.walkSpeed)
        if (a.aborted) { a.aborted = false; a.gate = null; a.st = 'choose'; break }
        if (arrived || Math.hypot(g.px - a.x, g.pz - a.z) < 1.0) this.npcLeave(a, g)
        break
      }
      case 'away':
        a.speed = 0; a.t -= dt
        if (a.t <= 0) this.npcEnter(a)
        break
      case 'taskgo': {                                    // walking to a random spot to go through the same motion a thief makes (never at a treasure)
        const pt = a.taskPt
        if (!pt) { a.st = 'choose'; break }
        if (a.runT > 0) a.runT -= dt
        a.sprinting = a.runT > 0
        const arrived = this.follow(a, dt, a.runT > 0 ? NPC_RUN : a.walkSpeed)
        if (a.aborted) { a.aborted = false; a.st = 'choose'; break }
        if (arrived || Math.hypot(pt.x - a.x, pt.z - a.z) < 0.9) { a.speed = 0; a.st = 'taskdo'; a.t = rand(3, 5.5) }
        break
      }
      case 'taskdo': {
        const pt = a.taskPt
        if (!pt) { a.st = 'choose'; break }
        a.speed = 0; a.stealing = true
        a.yaw = turnToward(a.yaw, pt.yaw, 6 * dt)
        a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); a.actor.target.steal = 1
        a.t -= dt
        if (a.t <= 0) { this.endNpcTask(a); a.st = 'choose' }
        break
      }
      case 'wait': a.t -= dt; a.speed = 0; if (a.t <= 0) a.st = 'choose'; break
      case 'go': {
        // villagers break into a run now and then, for no reason at all
        if (a.runT > 0) a.runT -= dt
        else if (Math.random() < dt * 0.035) a.runT = rand(3, 8)
        a.sprinting = a.runT > 0
        if (this.follow(a, dt, a.runT > 0 ? NPC_RUN : a.walkSpeed)) { a.runT = 0; a.sprinting = false; this.arrive(a) }
        break
      }
      case 'work':
        a.speed = 0
        a.yaw = turnToward(a.yaw, a.workYaw ?? a.yaw, 4 * dt)
        a.t -= dt
        if (a.t <= 0) this.endWork(a)
        break
      case 'enter':
        a.speed = 0; a.yaw = turnToward(a.yaw, a.post.yaw, 6 * dt); a.t -= dt
        if (a.t <= 0) { a.hidden = true; a.actor.root.visible = false; a.t = rand(5, 11); a.st = 'inside' }
        break
      case 'inside':
        a.t -= dt
        if (a.t <= 0) { a.hidden = false; a.actor.root.visible = true; this.endWork(a) }
        break
      case 'meetgo': {
        const b = a.partner
        if (!b || !b.alive || b.hidden || !['meetgo', 'meet'].includes(b.st)) { this.endMeet(a); break }
        if (this.follow(a, dt, a.walkSpeed)) {
          if (a.aborted) { a.aborted = false; this.endMeet(a); break }
          a.st = 'meet'; a.speed = 0; a.t = a.meetT; a.workAnim = a.talking ? 'Talk' : 'Idle2'
        }
        break
      }
      case 'meet': {
        const b = a.partner
        if (!b || !b.alive || b.hidden || !['meetgo', 'meet'].includes(b.st) || b.partner !== a) { this.endMeet(a); break }
        a.speed = 0
        a.yaw = turnToward(a.yaw, Math.atan2(b.x - a.x, b.z - a.z), 6 * dt)
        if (b.st === 'meet') {
          a.t -= dt
          if (a.id < b.id) { a.talkSwap -= dt; if (a.talkSwap <= 0) { a.talkSwap = rand(2.2, 4); a.talking = !a.talking; b.talking = !a.talking } }
          a.workAnim = a.talking ? 'Talk' : 'Idle2'
          a.actor.target.head = a.talking ? 0 : 0.35
          if (a.t <= 0) this.endMeet(a)
        }
        break
      }
      case 'chatted': {
        const b = a.talkWith
        a.speed = 0
        if (b) a.yaw = turnToward(a.yaw, Math.atan2(b.x - a.x, b.z - a.z), 6 * dt)
        a.t -= dt
        a.workAnim = Math.floor(this.time / 2.5) % 2 ? 'Talk' : 'Idle2'
        if (a.t <= 0 || !b) { this.clearPose(a); a.talkWith = null; a.st = 'choose' }
        break
      }
      case 'freeze':
        a.speed = 0; a.t -= dt
        if (a.t <= 0) { a.st = 'choose'; a.frozenT = 0 }
        break
      default: a.st = 'choose'
    }
  }

  // ---- portals and doors: some villagers leave the map for a while and later turn up again at an entrance --------------------------
  buildGates() {
    this.gates = []
    this.gateGroup = new THREE.Group(); this.root.add(this.gateGroup)
    if (this.hunt) return
    for (const g of world.gates || []) {
      const exit = g.role === 'exit'
      const col = exit ? '#ff9a3d' : '#4de1ff'
      const grp = new THREE.Group()
      grp.position.set(g.x, groundHeight(g.x, g.z), g.z); grp.rotation.y = g.yaw || 0
      let spin = null, disc = null
      if (g.kind === 'door') {
        const wood = '#6b4326'
        for (const sx of [-1.15, 1.15]) { const post = mesh(new THREE.BoxGeometry(0.22, 3.0, 0.3), wood); post.position.set(sx, 1.5, 0); grp.add(post) }
        const top = mesh(new THREE.BoxGeometry(2.5, 0.25, 0.3), wood); top.position.set(0, 3.0, 0); grp.add(top)
        disc = mesh(new THREE.BoxGeometry(2.1, 2.85, 0.12), exit ? '#3e6b4a' : '#3d5a80', { mat: { emissive: col, emissiveIntensity: 0.25 } }); disc.position.set(0, 1.45, 0); grp.add(disc)
        const sign = mesh(new THREE.BoxGeometry(1.1, 0.28, 0.1), col, { mat: { emissive: col, emissiveIntensity: 1.1 }, cast: false }); sign.position.set(0, 3.38, 0.05); grp.add(sign)
      } else {
        spin = mesh(new THREE.TorusGeometry(1.35, 0.15, 10, 36), col, { mat: { emissive: col, emissiveIntensity: 1.2 }, cast: false, receive: false }); spin.position.y = 1.65; grp.add(spin)
        disc = mesh(new THREE.CircleGeometry(1.25, 28), col, { mat: { emissive: col, emissiveIntensity: 0.9, transparent: true, opacity: 0.45, side: THREE.DoubleSide }, cast: false, receive: false }); disc.position.y = 1.65; grp.add(disc)
        const base = mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.18, 20), '#5b5568'); base.position.y = 0.09; grp.add(base)
      }
      this.gateGroup.add(grp)
      this.gates.push({ ...g, grp, spin, disc, ph: Math.random() * 6 })
    }
  }
  updateGates(dt) {
    for (const g of this.gates || []) {
      g.ph += dt
      if (g.spin) { g.spin.rotation.z += dt * 1.4; g.disc.material.opacity = 0.38 + Math.sin(g.ph * 3) * 0.12 }
      else if (g.disc?.material) g.disc.material.emissiveIntensity = 0.25 + Math.sin(g.ph * 2.2) * 0.1
    }
  }
  gatePuff(g) { this.fx.burst(g.px, 1.2, g.pz, g.role === 'exit' ? '#ffb86b' : '#8defff', 12, 2.4, 1.0); this.fx.ring(g.px, g.pz, g.role === 'exit' ? '#ffb86b' : '#8defff', 3, 0.7) }
  npcLeaveStart(a) {
    if (a.kind !== 'npc' || !this.gates?.length || (this.net && !this.isAuth) || !(this.status === 'playing' || this.demo)) return false
    if ((a.id * 13) % 10 >= 3 || (a.leaveCd || 0) > this.time || Math.random() > 0.12) return false          // (about a third of the villagers ever use an exit)
    const away = this.agents.filter((o) => o.kind === 'npc' && o.st === 'away').length
    if (away >= Math.max(2, Math.floor(this.agents.filter((o) => o.kind === 'npc').length * 0.15))) return false
    const exits = this.gates.filter((g) => g.role === 'exit')
    if (!exits.length) return false
    const g = pick(exits)
    this.setPath(a, g.px, g.pz, false, 0.8)
    a.gate = g; a.st = 'exitgo'; a.leaveCd = this.time + rand(45, 90)
    return true
  }
  npcLeave(a, g) {
    this.gatePuff(g)
    this.clearPose(a); this.releasePost(a)
    a.hidden = true; a.actor.root.visible = false; a.path = []; a.speed = 0; a.gate = null
    a.st = 'away'; a.t = rand(12, 32)
  }
  npcEnter(a) {
    const ins = this.gates.filter((g) => g.role === 'entry')
    const g = ins.length ? pick(ins) : null
    if (g) { a.x = g.px + rand(-0.4, 0.4); a.z = g.pz + rand(-0.4, 0.4); a.yaw = Math.atan2(world.cfg.center.x - a.x, world.cfg.center.z - a.z); this.gatePuff(g) }
    a.hidden = false; a.actor.root.visible = true; a.path = []; a.speed = 0
    a.st = 'choose'
  }

  // ---- villagers go through the same motion a thief makes, here and there across the map ------------------------------
  // Some villagers (not all of them) now and then walk to a random place and reach out like a thief does. It happens away from the treasure and
  // takes nothing, so the stealing animation alone proves nothing, and the thieves' treasure is never touched.
  isTaskNpc(a) { return a.kind === 'npc' && (a.id * 7) % 10 < 4 }
  npcTaskStart(a) {
    if (this.demo || !['steal', 'killer', 'sanity'].includes(this.mode) || a.kind !== 'npc' || !this.isTaskNpc(a) || (this.net && !this.isAuth) || this.status !== 'playing') return false
    if ((a.taskCd = (a.taskCd || 0)) > this.time || Math.random() > 0.3) return false
    const awayFromLoot = (x, z) => this.loot.every((l) => Math.hypot(l.x - x, l.z - z) > 8)
    let pt = null
    const half = (world.cfg.navHalf || 40) - 4, c = world.cfg.center
    for (let k = 0; k < 30 && !pt; k++) {
      let x, z
      if (Math.random() < 0.5) { const q = pick(world.posts); x = q.x + rand(-1.5, 1.5); z = q.z + rand(-1.5, 1.5) }      // near some chore spot...
      else { x = c.x + rand(-half, half); z = c.z + rand(-half, half) }                                                       // ...or anywhere on the map
      if (isFree(x, z) && dist(a, { x, z }) > 8 && dist(a, { x, z }) < 60 && awayFromLoot(x, z)) pt = { x, z, yaw: Math.random() * 6.283 }
    }
    if (!pt) return false
    this.releasePost(a)
    a.taskPt = pt
    this.setPath(a, pt.x, pt.z, false, 0.5)
    a.st = 'taskgo'; a.taskCd = this.time + rand(20, 45)
    if (Math.random() < 0.25) a.runT = rand(3, 7)
    return true
  }
  endNpcTask(a) { a.taskPt = null; a.stealing = false; a.actor.target.steal = 0; a.runT = 0; a.sprinting = false }

  // --------------------------------------------------------- thief bots ----
  abortThief(a, cool = rand(6, 11)) {
    const tb = a.tb
    this.stats.abort = (this.stats.abort || 0) + 1
    if (tb.target) { tb.target.claimed = null; tb.target = null }
    a.stealing = false; a.stealP = 0
    a.actor.target.steal = 0
    tb.mode = 'blend'; tb.t = cool; a.st = 'choose'; a.path = []
  }

  // Sanity Mode, ghost time: the ghost bots chase the nearest citizen and strike when they catch up (the host rules on it)
  ghostHunt(a, dt) {
    let best = null, bd = 1e9
    for (const p of this.livePolice()) { if (p.hidden) continue; const d = dist(a, p); if (d < bd) { bd = d; best = p } }
    if (!best) {                                         // nobody in sight: whoever hid in a house gets hunted down at the door
      let door = null, dd = 1e9
      for (const p of this.livePolice()) { const hs = this.hideSpotOf(p); if (!p.hidden || !hs) continue; const d = Math.hypot(hs.x - a.x, hs.z - a.z); if (d < dd) { dd = d; door = p } }
      if (!door) return false
      if (a.tb.mode !== 'blend' || a.tb.target) { this.abortThief(a, 1); a.tb.t = 0 }
      a.st = 'hunt'
      if (dd < 2.4) {
        const hs = this.hideSpotOf(door)
        a.speed = 0; a.yaw = turnToward(a.yaw, Math.atan2(hs.x - a.x, hs.z - a.z), 8 * dt)
        a.knock = (a.knock || 0) + dt; a.swipeT = 0.4; a.actor.target.steal = 1; a.stealing = true
        if (a.knock > 2.2) { a.knock = 0; a.stealing = false; a.actor.target.steal = 0; this.expel(door) }
        return true
      }
      a.knock = 0; a.stealing = false; a.actor.target.steal = 0
      a.chase = (a.chase || 0) - dt
      const hs2 = this.hideSpotOf(door)
      if (a.chase <= 0 || !a.path.length) { a.chase = 0.8; this.setPath(a, hs2.x, hs2.z + 0.6, false, 1.5) }
      this.follow(a, dt, 4.4)
      return true
    }
    a.stealing = false; a.actor.target.steal = 0
    if (a.tb.mode !== 'blend' || a.tb.target) { this.abortThief(a, 1); a.tb.t = 0 }
    a.st = 'hunt'; a.hitCd = Math.max(0, (a.hitCd || 0) - dt)
    if (bd < 1.8) {
      a.speed = 0; a.yaw = turnToward(a.yaw, Math.atan2(best.x - a.x, best.z - a.z), 10 * dt)
      a.stealing = a.hitCd > 1.25; a.actor.target.steal = a.stealing ? 1 : 0
      if (a.hitCd <= 0) { a.hitCd = 1.7; this.fx.ring(a.x + Math.sin(a.yaw) * 1.2, a.z + Math.cos(a.yaw) * 1.2, '#b66bff', 2.2, 0.35); this.hitCitizen(best, a) }
      return true
    }
    a.chase = (a.chase || 0) - dt
    if (a.chase <= 0 || !a.path.length) { a.chase = 0.6; this.setPath(a, best.x, best.z, false, 1.2) }
    this.follow(a, dt, 4.4)
    return true
  }

  thiefBotThink(a, dt) {
    const tb = a.tb
    if (this.hunt) return this.herdThink(a, dt)                  // (a bot deer just lives in the herd)
    if (this.mode === 'sanity' && this.ghostT <= 0 && a.st === 'hunt') { a.st = 'choose'; a.stealing = false; a.actor.target.steal = 0; a.path = []; a.knock = 0 }      // (the monster calms down again)
    if (a.blindT > 0) {                                   // flashbanged (Sanity Mode: by the citizen): stops and rubs their eyes
      if (tb.mode === 'approach' || tb.mode === 'steal') this.abortThief(a, 1)
      a.speed = 0; a.path = []; a.actor.target.head = 0.6; a.wasBlind = true
      return
    }
    if (a.wasBlind) { a.wasBlind = false; a.actor.target.head = 0 }
    if (this.mode === 'sanity' && this.ghostT > 0 && this.ghostHunt(a, dt)) return
    switch (tb.mode) {
      case 'blend':
        this.civilThink(a, dt)
        tb.t -= dt
        if (tb.t <= 0 && a.st !== 'enter' && a.st !== 'inside') {
          const options = this.loot.filter((l) => this.lootWanted(l) && !l.claimed)
          if (!options.length) { tb.t = 5; break }
          options.sort((l1, l2) => Math.hypot(l1.x - a.x, l1.z - a.z) - Math.hypot(l2.x - a.x, l2.z - a.z))
          const l = options[Math.random() < 0.3 && options.length > 1 ? 1 : 0]
          l.claimed = a.id; tb.target = l
          this.clearPose(a); this.releasePost(a)
          this.setPath(a, l.x, l.z, false)
          a.path.pop()                                 // stop beside it, not inside the stall
          if (!a.path.length) a.path = [{ x: a.x, z: a.z }]
          tb.mode = 'approach'; tb.wait = 0; tb.chk = 0; a.st = 'hunt'; this.stats.hunts = (this.stats.hunts || 0) + 1
        }
        break
      case 'approach': {
        const l = tb.target
        if (!l || !this.lootWanted(l)) { this.abortThief(a, 3); break }
        const arrived = this.follow(a, dt, a.walkSpeed)
        if (a.aborted) { a.aborted = false; this.abortThief(a, rand(2, 4)); break }
        tb.chk -= dt
        const dl = Math.hypot(l.x - a.x, l.z - a.z)
        if (tb.chk <= 0) {
          tb.chk = 0.35
          if (dl > 6 && !this.isSafe(a, 24, 1.05)) { this.abortThief(a, rand(4, 8)); break }
        }
        if (arrived || dl < STEAL_REACH - 0.5) {
          a.speed = 0
          if (!this.canReachLoot(a, l)) { tb.wait += dt; if (tb.wait > 8) this.abortThief(a, rand(2, 4)) }
          else if (this.isSafe(a, 28, 1.15)) { tb.mode = 'steal'; a.stealP = 0; a.stealing = true; tb.chk = 0 }
          else { tb.wait += dt; if (tb.wait > 6) this.abortThief(a, rand(3, 6)) }
        }
        break
      }
      case 'steal': {
        const l = tb.target
        if (!l || !this.lootWanted(l)) { this.abortThief(a, 3); break }
        a.speed = 0
        a.yaw = turnToward(a.yaw, Math.atan2(l.x - a.x, l.z - a.z), 8 * dt)
        a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); a.actor.target.steal = 1
        a.stealP += dt / (l.time || STEAL_TIME)
        tb.chk -= dt
        if (tb.chk <= 0) { tb.chk = 0.3; if (a.stealP < 0.8 && !this.isSafe(a, 25, 1.1)) { this.abortThief(a, rand(4, 8)); break } }
        if (a.stealP >= 1) { this.completeSteal(a, l); tb.target = null; tb.mode = 'blend'; tb.t = rand(5, 11); a.st = 'choose'; a.stealing = false; a.stealP = 0; a.actor.target.steal = 0 }
        break
      }
      default: tb.mode = 'blend'
    }
  }

  // -------------------------------------------------------- police bots ----
  // Sanity Mode: a citizen bot. It does the tasks, but it also keeps its eyes open: a ghost it catches spoiling its work is remembered (and avoided),
  // and when the sanity is full and the ghosts turn into monsters it runs for a house and hides until the ghost time is over.
  citizenKnows(a, g) { const k = a.pb.known; return !!k && (k.get(g.id) || 0) > this.time }
  citizenNotice(a, g, why = 'spoil') {
    const pb = a.pb
    if (!pb.known) pb.known = new Map()
    const fresh = !this.citizenKnows(a, g)
    pb.known.set(g.id, this.time + 45)
    if (fresh && pb.mode !== 'flee' && pb.mode !== 'hide' && !a.hidden) {                 // stop, turn round and stare at the culprit for a moment
      this.releaseTask(a)
      pb.mode = 'stare'; pb.t = 1.1; pb.look = g; a.path = []; a.speed = 0
    }
  }
  releaseTask(a) {
    const pb = a.pb
    if (pb.target && pb.target.claimed === a.id) pb.target.claimed = null
    pb.target = null; a.stealing = false; a.actor.target.steal = 0
  }
  // what the citizen sees: a ghost caught in the act of spoiling a task is a suspect
  citizenScan(a) {
    for (const g of this.agents) {
      if (g.kind !== 'thief' || !g.alive || g.caught || g.hidden) continue
      if (!this.canSee(a, g, 20, 1.2)) continue
      if (g.stealing && this.ghostT <= 0) this.citizenNotice(a, g, 'caught')
    }
  }
  // a ghost just spoiled a finished task: every citizen bot that could see it remembers who did it
  noticeSpoil(g, l) {
    for (const p of this.livePolice()) {
      if (p.human || p.remote || !p.pb || p.hidden) continue
      if (Math.hypot(p.x - l.x, p.z - l.z) < 24 && this.canSee(p, g, 24, 3.3)) this.citizenNotice(p, g, 'spoil')
    }
  }
  nearestGhost(a, maxD = 1e9) {
    let best = null, bd = maxD
    for (const g of this.agents) { if (g.kind !== 'thief' || !g.alive || g.caught || g.hidden) continue; const d = dist(a, g); if (d < bd) { bd = d; best = g } }
    return best
  }
  // ghost time: get away from the monsters, preferably into a hiding spot (a locker, keg or crate; failing those, a house)
  citizenFlee(a, dt) {
    const pb = a.pb
    if (a.hidden) { a.speed = 0; pb.mode = 'hide'; return true }
    if (pb.mode !== 'flee') { this.releaseTask(a); this.clearPose(a); pb.mode = 'flee'; pb.hideSpot = null; pb.fleeT = 0; pb.wp = false }
    const g = this.nearestGhost(a)
    const gd = g ? dist(a, g) : 99
    const panic = (pb.panic || 0) > this.time || gd < 7
    pb.fleeT -= dt
    if (pb.fleeT <= 0) {
      pb.fleeT = gd < 7 ? 0.3 : 0.7                                                  // (a monster close by: keep re-planning, dodge)
      let spot = pb.hideSpot
      if (!spot || !g || Math.hypot(spot.x - g.x, spot.z - g.z) < 3 || (spot.id !== undefined && this.hideTaken(spot, a))) {
        spot = null
        let bs = 1e9
        const spots = this.hides?.length ? this.hides : world.posts.filter((q) => q.kind === 'visit')
        for (const q of spots) {
          if (pb.avoid && Math.hypot(q.x - pb.avoid.x, q.z - pb.avoid.z) < 3) continue
          if (this.hides?.length && this.hideTaken(q, a)) continue
          const mine = Math.hypot(q.x - a.x, q.z - a.z), theirs = g ? Math.hypot(q.x - g.x, q.z - g.z) : 99
          if (mine > 60 || theirs < mine * 0.9) continue                            // a spot the monster would reach first is no good
          const sc = mine - theirs * 0.2
          if (sc < bs) { bs = sc; spot = q }
        }
        pb.hideSpot = spot
        if (spot) this.setPath(a, spot.x, spot.z, !isFree(spot.x, spot.z), 0.4)
      }
      if (!spot) {                                                                   // nothing to hide in: keep running away from the nearest monster
        let best = null, bs = -1e9
        for (const q of world.posts) {
          if (q.kind === 'visit') continue
          const mine = Math.hypot(q.x - a.x, q.z - a.z)
          if (mine < 6 || mine > 32) continue
          const sc = (g ? Math.hypot(q.x - g.x, q.z - g.z) : 20) - mine * 0.35
          if (sc > bs) { bs = sc; best = q }
        }
        if (best) this.setPath(a, best.x + rand(-1.5, 1.5), best.z + rand(-1.5, 1.5), false, 1.2)
      }
    }
    const arrived = this.follow(a, dt, panic ? RUN - 0.2 : RUN - 0.8)
    if (a.aborted) { a.aborted = false; pb.fleeT = 0 }
    const sp = pb.hideSpot
    if (sp && (arrived || Math.hypot(sp.x - a.x, sp.z - a.z) < 1.0)) {              // in: out of sight until the ghost time passes (a monster at the door can flush them out)
      a.hidden = true; a.actor.root.visible = false; a.speed = 0; a.path = []
      a.x = sp.x; a.z = sp.z
      a.hideDoor = { x: sp.x, z: sp.z }; pb.mode = 'hide'
      this.fx.burst(a.x, 1.1, a.z, '#ffffff', 6, 1.6, 0.8)
    }
    return true
  }
  citizenBotThink(a, dt) {
    const pb = a.pb
    if (!pb.known) pb.known = new Map()
    if (this.ghostT > 0) { this.citizenFlee(a, dt); return }
    if (pb.mode === 'flee' || pb.mode === 'hide') {                                 // the ghost time is over: come out and carry on
      if (a.hidden) { a.hidden = false; a.actor.root.visible = true; a.hideDoor = null; this.fx.burst(a.x, 1.1, a.z, '#ffffff', 8, 2, 0.9) }
      pb.mode = 'choose'; pb.hideSpot = null; pb.avoid = null; a.path = []; a.speed = 0
    }
    pb.scanT = (pb.scanT || 0) - dt
    if (pb.scanT <= 0) { pb.scanT = 0.3; this.citizenScan(a) }
    // a ghost it knows about is close: keep away from it
    if (pb.mode !== 'stare' && pb.mode !== 'avoid') {
      for (const [id, until] of pb.known) {
        if (until <= this.time) { pb.known.delete(id); continue }
        const g = this.agents.find((x) => x.id === id)
        if (g && g.alive && !g.caught && !g.hidden && dist(a, g) < 6.5) {
          this.releaseTask(a)
          let ax = a.x - g.x, az = a.z - g.z; const m = Math.hypot(ax, az) || 1; ax /= m; az /= m
          this.setPath(a, a.x + ax * 11 + rand(-2, 2), a.z + az * 11 + rand(-2, 2), false, 1.5)
          pb.mode = 'avoid'; pb.t = 3
          break
        }
      }
    }
    switch (pb.mode) {
      case 'stare': {
        a.speed = 0; pb.t -= dt
        const g = pb.look
        if (g) a.yaw = turnToward(a.yaw, Math.atan2(g.x - a.x, g.z - a.z), 9 * dt)
        a.actor.target.head = 0.2
        if (pb.t <= 0) { a.actor.target.head = 0; pb.mode = 'choose' }
        break
      }
      case 'avoid':
        pb.t -= dt
        if (this.follow(a, dt, a.walkSpeed + 0.9) || pb.t <= 0) { a.speed = 0; a.path = []; a.aborted = false; pb.mode = 'choose' }
        break
      case 'task': {
        const l = pb.target
        if (!l || l.taken) { if (l) l.claimed = null; pb.target = null; pb.mode = 'choose'; break }
        if (this.follow(a, dt, a.walkSpeed + 0.3) || dist(a, l) < STEAL_REACH - 0.6) {
          a.speed = 0; a.path = []; pb.mode = 'doing'; pb.t = rand(3, 5)
        }
        break
      }
      case 'doing': {
        const l = pb.target
        a.speed = 0
        if (!l || l.taken) { if (l) l.claimed = null; pb.target = null; pb.mode = 'choose'; a.stealing = false; a.actor.target.steal = 0; break }
        a.yaw = turnToward(a.yaw, Math.atan2(l.x - a.x, l.z - a.z), 8 * dt)
        a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); a.actor.target.steal = 1; a.stealing = true
        pb.t -= dt
        if (pb.t <= 0) { a.actor.target.steal = 0; a.stealing = false; l.claimed = null; pb.target = null; this.completeSteal(a, l); pb.mode = 'wander'; pb.t = rand(1.5, 4); a.path = [] }
        break
      }
      case 'wander': {
        if (!a.path.length && pb.wp !== true) { const p = pick(world.posts.filter((q) => q.kind !== 'visit' && q.kind !== 'sit')); this.setPath(a, p.x + rand(-2, 2), p.z + rand(-2, 2), false, 1.2); pb.wp = true }
        const done = this.follow(a, dt, a.walkSpeed)
        pb.t -= dt
        if (done || pb.t <= 0) { a.speed = 0; pb.wp = false; a.path = []; a.aborted = false; pb.mode = 'choose' }
        break
      }
      default: {                                         // choose a task nobody is on yet: nearest first, but not one that lies in a known ghost's corner
        const options = this.loot.filter((l) => !l.taken && !l.claimed)
        if (!options.length) { a.speed = 0; pb.t = 1; break }
        const ghosts = [...pb.known.keys()].map((id) => this.agents.find((x) => x.id === id)).filter((g) => g && g.alive && !g.caught)
        const score = (l) => dist(a, l) + (ghosts.some((g) => Math.hypot(g.x - l.x, g.z - l.z) < 12) ? 45 : 0)
        options.sort((p, q) => score(p) - score(q))
        const l = options[0]
        l.claimed = a.id; pb.target = l
        this.setPath(a, l.x, l.z, false); a.path.pop()
        if (!a.path.length) a.path = [{ x: a.x, z: a.z }]
        pb.mode = 'task'
      }
    }
  }

  policeBotThink(a, dt) {
    const pb = a.pb
    if (this.mode === 'sanity') return this.citizenBotThink(a, dt)
    a.cooldown = Math.max(0, a.cooldown - dt)
    if (a.blindT > 0) {                                  // flashbanged: stands there rubbing their eyes
      if (pb.mode === 'aim') { pb.mode = 'choose'; a.actor.target.aim = 0; a.actor.hold('gun', null) }
      a.speed = 0; a.actor.target.head = 0.6; a.wasBlind = true
      return
    }
    if (a.wasBlind) { a.wasBlind = false; a.actor.target.head = 0; pb.mode = 'choose'; a.path = [] }
    if (pb.mode === 'aim') {
      const tgt = a.aimTarget
      a.speed = 0
      if (!tgt || tgt.hidden || tgt.caught || (tgt.kind !== 'thief' && !tgt.alive)) { pb.mode = 'choose'; a.actor.target.aim = 0; a.actor.hold('gun', null); return }
      a.yaw = turnToward(a.yaw, Math.atan2(tgt.x - a.x, tgt.z - a.z), 10 * dt)
      a.actor.target.aim = 1
      a.actor.hold('gun', 'gun')
      a.actor.ov.aimDir.set(tgt.x - a.x, 0, tgt.z - a.z)
      a.aimT -= dt
      if (a.aimT <= 0) {
        let victim = tgt
        if (tgt.kind === 'npc') { this.stats.aimNpc++; this.stats.why[a.aimWhy] = (this.stats.why[a.aimWhy] || 0) + 1 } else this.stats.aimThief++
        if (Math.random() < 0.12) {      // gut-feeling mistake: pick someone standing near the suspect
          const near = this.agents.filter((o) => o.kind === 'npc' && o.alive && !o.hidden && dist(o, tgt) < 4.5)
          if (near.length) { victim = pick(near); this.stats.misfire++ }
        }
        this.botShoot(a, victim)
        a.cooldown = 3; a.susp.clear()
        pb.mode = 'choose'; a.actor.target.aim = 0; a.actor.hold('gun', null)
      }
      return
    }
    switch (pb.mode) {
      case 'choose': {
        let dest
        if (pb.investigate) { dest = pb.investigate; pb.investigate = null }
        else {
          const p = pick(world.posts.filter((q) => q.kind !== 'visit' && q.kind !== 'sit'))
          dest = { x: p.x + rand(-2, 2), z: p.z + rand(-2, 2) }
        }
        if (!isFree(dest.x, dest.z)) dest = { x: dest.x * 0.9, z: dest.z * 0.9 }
        this.setPath(a, dest.x, dest.z, false, 1.2)
        pb.mode = 'go'
        break
      }
      case 'go':
        if (this.follow(a, dt, a.walkSpeed + 0.2)) { a.aborted = false; pb.mode = 'scan'; pb.t = rand(3, 6); pb.base = a.yaw }
        break
      case 'scan':
        a.speed = 0; pb.t -= dt
        a.yaw = turnToward(a.yaw, pb.base + Math.sin(this.time * 1.0 + a.id) * 1.1, 2.4 * dt)
        a.actor.target.head = 0.5
        if (pb.t <= 0) { pb.mode = 'choose'; a.actor.target.head = 0 }
        break
      default: pb.mode = 'choose'
    }
  }

  botShoot(p, victim) {
    if (this.hunt && (p.ammo ?? 0) <= 0) return
    this.shots++; this.spendAmmo(p)
    sfx.shot()
    this.muzzle(p)
    this.fx.shot(new THREE.Vector3(p.x, 1.3, p.z), new THREE.Vector3(victim.x, 1.1, victim.z))
    this.netShotFx(p, victim.x, 1.1, victim.z)
    this.shootNearby(p)
    this.resolveShot(p, victim)
  }

  muzzle(p) {
    const dx = Math.sin(p.yaw), dz = Math.cos(p.yaw)
    this.fx.burst(p.x + dx * 0.9, 1.3, p.z + dz * 0.9, '#ffe9a0', 8, 2.2, 1.4)
  }

  // Everybody nearby flinches and freezes when a gun goes off.
  shootNearby(p) {
    if (this.hunt) this.spook(p)
    const me = this.human
    if (me && me.human && me !== p && me.alive && !me.caught && !this.spectating && this.status === 'playing' && !me.stealing && dist(me, p) < 22) this.lookAt = { x: p.x, z: p.z, t: 0.9 }
    for (const o of this.agents) {
      if (o === p || o.kind === 'police' || !o.alive || o.hidden || o.human || o.caught || o.remote) continue
      if (o.kind === 'thief' && o.tb && (o.tb.mode === 'steal')) continue
      if (dist(o, p) < 16 && ['go', 'work', 'choose', 'wait', 'meetgo', 'meet'].includes(o.st)) {
        this.clearPose(o); this.releasePost(o)
        o.st = 'freeze'; o.t = rand(1.6, 3); o.speed = 0; o.path = []
        o.yaw = Math.atan2(p.x - o.x, p.z - o.z)
      }
    }
  }

  // ------------------------------------------------------------- rules ----
  // ---- the slow-motion finishing blow --------------------------------------------------------------------------------------
  // Steal Mode: the last guard shoots a villager ('wrong') or any guard shoots the last free thief ('catch').
  // Steal or Die Mode: the stab that leaves one player standing ('stab'). Sanity Mode: a monster claws the last citizen ('claw').
  // The host decides and tells everybody ('cine'); every screen then plays the same scene, and the host applies the outcome when it ends.
  wantsCine(a, v, dmg = 0) {
    if (this.demo || this.cine || this.status !== 'playing' || (this.net && !this.isAuth) || !a || !v || !a.alive) return null
    if (this.mode === 'steal') {
      if (a.kind !== 'police') return null
      if (v.kind === 'npc') return this.livePolice().length === 1 && !this.hunt ? 'wrong' : null
      if (v.kind === 'thief') { const free = this.freeThieves(); return !v.caught && free.length === 1 && free[0] === v ? 'catch' : null }
    } else if (this.mode === 'killer') {
      if (a.kind === 'thief' && v.kind === 'thief' && !v.caught && v.alive && this.freeThieves().length === 2) return 'stab'
    } else if (this.mode === 'sanity') {
      if (a.kind === 'thief' && v.kind === 'police' && v.alive && this.ghostT > 0 && this.livePolice().length === 1 && (v.hp ?? 100) - dmg <= 0) return 'claw'
    }
    return null
  }

  beginCine(shooter, target, kind, remote = false) {
    if (this.cine) return
    const melee = kind === 'stab' || kind === 'claw'
    const gy = (o, y) => groundHeight(o.x, o.z) + y
    const from = new THREE.Vector3(shooter.x + Math.sin(shooter.yaw) * (melee ? 0.5 : 0.7), gy(shooter, melee ? 1.2 : 1.3), shooter.z + Math.cos(shooter.yaw) * (melee ? 0.5 : 0.7))
    const to = new THREE.Vector3(target.x, gy(target, 1.1), target.z)
    const col = kind === 'claw' ? ['#e3c4ff', '#b66bff'] : kind === 'stab' ? ['#f4f8ff', '#9ec5ff'] : ['#fff3b0', '#ffb347']
    const bullet = new THREE.Group()
    bullet.add(mesh(new THREE.SphereGeometry(melee ? 0.13 : 0.09, 10, 8), col[0], { mat: { emissive: col[1], emissiveIntensity: 1.6 }, cast: false, receive: false }))
    const tail = mesh(new THREE.BoxGeometry(melee ? 0.12 : 0.05, 0.05, melee ? 0.9 : 1.1), col[1], { mat: { emissive: col[1], emissiveIntensity: 1.2, transparent: true, opacity: 0.75 }, cast: false, receive: false }); tail.position.z = -0.6; bullet.add(tail)
    bullet.position.copy(from); bullet.lookAt(to); this.root.add(bullet)
    // a beam of light over whoever strikes, a thinner golden one over who is about to be hit
    const good = kind === 'catch'
    const beam = mesh(new THREE.CylinderGeometry(0.45, 0.45, 9, 16, 1, true), good ? '#7be07b' : '#ff4d6d', { mat: { emissive: good ? '#3ddc6a' : '#ff2d55', emissiveIntensity: 1.2, transparent: true, opacity: 0.38, side: THREE.DoubleSide }, cast: false, receive: false })
    beam.position.set(shooter.x, groundHeight(shooter.x, shooter.z) + 4.5, shooter.z); this.root.add(beam)
    const mark = mesh(new THREE.CylinderGeometry(0.22, 0.22, 7, 12, 1, true), '#ffd23f', { mat: { emissive: '#ffb000', emissiveIntensity: 1.3, transparent: true, opacity: 0.4, side: THREE.DoubleSide }, cast: false, receive: false })
    mark.position.set(target.x, groundHeight(target.x, target.z) + 3.5, target.z); this.root.add(mark)
    for (const l of this.fx.lines) { l.life = 0; l.m.visible = false }
    for (const q of this.fx.arrows) { q.life = 0; q.m.visible = false }
    this.cine = {
      t: 0, shooter, target, from, to, bullet, beam, mark, kind, remote, phase: 'fly', fly: melee ? 1.9 : 2.6, impact: 1.8, scale: 0.12, ring: 0,
      camPos: this.camera ? this.camera.position.clone() : from.clone().add(new THREE.Vector3(0, 3, 4)), camLook: from.clone(),
      name: shooter.human ? 'You' : shooter.name, victim: target.human ? 'you' : (target.kind === 'npc' ? 'a villager' : target.name),
    }
    this.fx.ring(shooter.x, shooter.z, good ? '#7be07b' : '#ff4d6d', 5, 1.4)
    this.lookAt = null; input.lmbPressed = false
    if (this.net && this.isAuth && !remote) this.netEmit({ k: 'cine', sh: shooter.id, tg: target.id, kind })
  }

  updateCine(rdt) {
    const c = this.cine
    c.t += rdt
    const up = new THREE.Vector3(0, 1, 0)
    const dir = c.to.clone().sub(c.from); const len = Math.max(1, dir.length()); dir.normalize()
    const side = new THREE.Vector3().crossVectors(dir, up).normalize()
    const sh = c.shooter, melee = c.kind === 'stab' || c.kind === 'claw'
    if (melee && sh.alive && c.phase === 'fly') {                         // the attacker winds up with its arm out, facing the victim
      sh.yaw = turnToward(sh.yaw, Math.atan2(c.to.x - sh.x, c.to.z - sh.z), 0.25)
      sh.actor.ov.stealDir.set(Math.sin(sh.yaw), 0, Math.cos(sh.yaw)); sh.actor.target.steal = 1
    }
    if (c.phase === 'fly') {
      const k = Math.min(1, c.t / c.fly)
      c.bullet.position.lerpVectors(c.from, c.to, k)
      c.bullet.lookAt(c.to)
      c.scale = 0.1 + 0.05 * Math.sin(k * 3.14)
      // frame the attacker, the bullet and the target from the side, then ride along behind the bullet
      const mid = c.from.clone().lerp(c.to, 0.5)
      const wantPos = mid.clone().addScaledVector(side, Math.max(melee ? 3.6 : 4.5, len * 0.7)).add(new THREE.Vector3(0, 1.8, 0))
      const wantLook = k < 0.2 ? c.from.clone().lerp(c.bullet.position, k * 5) : c.bullet.position.clone()
      c.camPos.lerp(wantPos, Math.min(1, rdt * 2.2)); c.camLook.lerp(wantLook, Math.min(1, rdt * 4))
      if (k >= 1) this.cineImpact()
    } else if (c.phase === 'impact' || c.phase === 'hold') {
      c.scale += ((c.phase === 'impact' || (c.phase === 'hold' && c.t < c.fly + c.impact) ? 0.25 : 1) - c.scale) * Math.min(1, rdt * 1.5)
      const wantPos = c.to.clone().addScaledVector(side, 3.2).addScaledVector(dir, -2.2).add(new THREE.Vector3(0, 0.9, 0))
      c.camPos.lerp(wantPos, Math.min(1, rdt * 2.0)); c.camLook.lerp(c.to.clone().add(new THREE.Vector3(0, 0.2, 0)), Math.min(1, rdt * 3))
      if (c.phase === 'impact' && c.t >= c.fly + c.impact) { c.phase = 'hold'; if (!c.remote) this.eliminatePolice(c.shooter, 'innocent') }       // ('wrong': now the guard pays for it)
    }
    c.ring -= rdt; if (c.ring <= 0 && c.phase === 'fly') { c.ring = 0.9; this.fx.ring(c.target.x, c.target.z, '#ffd23f', 3.4, 0.9) }       // the target pulses
    c.beam.material.opacity = 0.3 + Math.sin(this.time * 6) * 0.1
    c.beam.position.set(sh.x, groundHeight(sh.x, sh.z) + 4.5, sh.z)
    c.mark.material.opacity = c.phase === 'fly' ? 0.3 + Math.sin(this.time * 9) * 0.15 : 0
    c.mark.position.set(c.target.x, groundHeight(c.target.x, c.target.z) + 3.5, c.target.z)
  }

  cineImpact() {
    const c = this.cine
    c.phase = 'impact'
    if (c.bullet) { this.root.remove(c.bullet); c.bullet = null }
    const t = c.target
    if (c.kind === 'wrong') {                                                  // a villager goes down (everybody else's screen gets the real state from the host)
      if (!c.remote) { t.alive = false; t.speed = 0; this.clearPose(t); this.releasePost(t); t.actor.target.fall = 1; t.actor.frozen = false }
      this.fx.burst(t.x, 1.0, t.z, '#ff7a90', 22, 3.6, 1.3); this.fx.ring(t.x, t.z, '#ff4d6d', 5, 1.2)
      sfx.gasp()
      return
    }
    // the finishing blow lands: this decides the round
    this.fx.burst(t.x, 1.0, t.z, c.kind === 'claw' ? '#c9a0ff' : c.kind === 'stab' ? '#ff4d6d' : '#ffe27a', 22, 3.6, 1.3)
    this.fx.ring(t.x, t.z, c.kind === 'catch' ? '#7be07b' : '#ff4d6d', 5, 1.2)
    sfx.gasp()
    c.shooter.actor.target.steal = 0
    c.phase = 'hold'
    if (c.remote) return
    if (c.kind === 'catch') this.hitSeat(t, c.shooter)
    else if (c.kind === 'stab') { t.hp = 0; this.netEmit({ k: 'hurt', s: t.id, hp: 0 }); this.applyHurt(t, 0); this.catchThief(t, c.shooter, 'stab') }
    else if (c.kind === 'claw') this.eliminatePolice(t, 'killed')
  }

  endCine() {
    const c = this.cine; if (!c) return
    if (c.bullet) this.root.remove(c.bullet)
    this.root.remove(c.beam); this.root.remove(c.mark); this.cine = null
  }

  updateCineCam() {
    const c = this.cam, k = this.cine
    c.pos.copy(k.camPos); c.look.copy(k.camLook); c.fov = k.phase === 'fly' ? 46 : 38
    this.viewDir.copy(c.look).sub(c.pos).normalize()
  }

  resolveShot(shooter, target) {
    if (this.status === 'ended' && !this.demo) return
    if (this.cine) return
    const cineKind = this.wantsCine(shooter, target)
    if (cineKind) { this.beginCine(shooter, target, cineKind); return }
    const guest = this.net && !this.isAuth                    // online guests only ask: the host rules on every shot
    if (target.kind === 'npc') {
      target.alive = false; target.speed = 0; this.clearPose(target); this.releasePost(target)
      target.actor.frozen = false; this.bloodHit(target, false); target.fallAt = this.time + 0.45          // (a flinch and a little blood first, then they lie down)
      this.fx.burst(target.x, 1.0, target.z, '#ff7a90', 12, 3)
      if (guest) this.net.toHost({ t: 'in', k: 'shot', s: shooter.id, npc: true, nid: target.id })
      else this.wrongShot(shooter)
    } else if (guest) this.net.toHost({ t: 'in', k: 'shot', s: shooter.id, tgt: target.id })
    else this.hitSeat(target, shooter)
  }

  canInvestigate() { return this.rules === 'infection' || this.hunt }

  // ---- Herd Hunt ---------------------------------------------------------------------------------------------------------------
  spendAmmo(p) { if (this.hunt && p.kind === 'police') p.ammo = Math.max(0, (p.ammo ?? 0) - 1) }
  // a shot spooks every deer that is anywhere near it: they bolt away for a few seconds
  spook(p) { this.panic = { x: p.x, z: p.z, t: 7, at: this.time } }
  // the AI deer (villagers and bot players alike): graze, wander near their herd, now and then look up, and run when a shot rings out
  herdThink(a, dt) {
    if (!this.herds.length) this.initHerds()
    const pn = this.panic
    if (pn && this.time - pn.at < pn.t && dist(a, pn) < 36 && a.st !== 'flee' && a.fleeAt !== pn.at) {
      a.fleeAt = pn.at
      let dx = a.x - pn.x, dz = a.z - pn.z; const m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m
      const ang = Math.atan2(dx, dz) + rand(-0.9, 0.9)
      this.setPath(a, a.x + Math.sin(ang) * rand(14, 24), a.z + Math.cos(ang) * rand(14, 24), false, 2)
      a.st = 'flee'; a.t = rand(4, 7); a.grazing = false
    }
    if (a.st !== 'flee') a.sprinting = false
    switch (a.st) {
      case 'flee': {
        a.sprinting = true
        a.t -= dt
        const done = this.follow(a, dt, 5.2)
        if (a.aborted) a.aborted = false
        if (done || a.t <= 0) { a.sprinting = false; a.st = 'look'; a.t = rand(1.5, 3); a.speed = 0 }
        break
      }
      case 'graze': a.speed = 0; a.grazing = true; a.t -= dt; if (a.t <= 0) { a.grazing = false; a.st = 'choose' } break
      case 'look': a.speed = 0; a.grazing = false; a.yaw += Math.sin(this.time * 0.9 + a.id) * 0.4 * dt; a.t -= dt; if (a.t <= 0) a.st = 'choose'; break
      case 'wander': {
        a.grazing = false
        const done = this.follow(a, dt, (a.walkSpeed || 1.8) * 0.85)
        if (a.aborted) { a.aborted = false; a.st = 'choose'; break }
        if (done) { a.speed = 0; if (Math.random() < 0.65) { a.st = 'graze'; a.t = rand(4, 11) } else { a.st = 'look'; a.t = rand(2, 5) } }
        break
      }
      default: {                                                      // choose: a spot near this deer's herd
        const h = this.herds[a.id % this.herds.length]
        let x = a.x, z = a.z
        for (let i = 0; i < 8; i++) { const ax = h.x + rand(-9, 9), az = h.z + rand(-9, 9); if (isFree(ax, az)) { x = ax; z = az; break } }
        this.setPath(a, x, z, false, 0.8)
        a.st = 'wander'
      }
    }
  }
  initHerds() {
    const spots = world.posts.filter((p) => p.kind === 'stroll')
    this.herds = Array.from({ length: 5 }, (_, i) => { const p = spots[Math.floor(Math.random() * spots.length)] || { x: 0, z: 0 }; return { x: p.x, z: p.z, tx: p.x, tz: p.z, t: rand(10, 30) + i } })
  }
  updateHerds(dt) {
    const spots = world.posts.filter((p) => p.kind === 'stroll')
    for (const h of this.herds) {
      h.t -= dt
      if (h.t <= 0 && spots.length) { const p = spots[Math.floor(Math.random() * spots.length)]; h.tx = p.x; h.tz = p.z; h.t = rand(25, 55) }
      const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz)
      if (d > 0.5) { h.x += (dx / d) * Math.min(d, 0.9 * dt); h.z += (dz / d) * Math.min(d, 0.9 * dt) }
    }
  }

  // Infection: the guard's Investigate tool. It looks at who is in front of you and reports "suspicious" or "looks ordinary". It is a judgement aid, not a verdict:
  // it is right more often than not about a thief, and wrong now and then about an innocent villager (see rules.js)
  investigate(a) {
    const dir = this.cam.yaw
    let best = null, bd = 1e9
    for (const x of this.agents) {
      if (x === a || x.hidden || !x.alive || x.caught || x.kind === 'police') continue
      const d = dist(a, x); if (d > 13) continue
      const ang = Math.abs(wrap(Math.atan2(x.x - a.x, x.z - a.z) - dir)); if (ang > 0.45) continue
      if (segmentBlocked(a.x, a.z, x.x, x.z)) continue
      const sc = d + ang * 6; if (sc < bd) { bd = sc; best = x }
    }
    if (!best) { this.toast('Look at somebody (within 13 m) to investigate them', 'bad', 'warningCircle'); return }
    this.inspCd = 3.5
    sfx.pop(); this.fx.ring(best.x, best.z, '#ffb000', 2.6, 0.6)
    if (this.net && !this.isAuth) { this.net.toHost({ t: 'in', k: 'inspect', s: a.id, tgt: best.id }); return }
    this.showInspect(best, RULES.investigateResult(this, best))
  }
  showInspect(x, res) {
    this.inspMarks.set(x.id, { res, until: this.time + 9 })
    this.toast(res ? 'That one is acting suspiciously…' : 'That one looks like an ordinary villager', res ? 'bad' : 'info', res ? 'warningCircle' : 'tickV2')
  }

  // Sanity Mode, ghost time: a swipe of the claws. Whoever is in front of you (within reach) is hit; a citizen hiding in a house is chased out by it
  claw(a) {
    this.fireCd = 0.9; a.swipeT = 0.42
    const dir = a.human ? this.cam.yaw : a.yaw
    this.fx.burst(a.x + Math.sin(dir) * 1.5, 1.3, a.z + Math.cos(dir) * 1.5, '#d9a7ff', 10, 2.6, 1.1)
    this.fx.ring(a.x + Math.sin(dir) * 1.2, a.z + Math.cos(dir) * 1.2, '#b66bff', 2.2, 0.35)
    sfx.shot()
    if (this.net && !this.isAuth) { this.net.toHost({ t: 'in', k: 'claw', s: a.id }); return }
    this.clawHit(a, dir)
  }
  clawHit(a, dir) {
    let best = null, bd = 2.9
    for (const x of this.livePolice()) {
      if (x.hidden) continue
      const d = Math.hypot(x.x - a.x, x.z - a.z)
      if (d >= bd || (d > 1.2 && Math.abs(wrap(Math.atan2(x.x - a.x, x.z - a.z) - dir)) > 1.25)) continue
      bd = d; best = x
    }
    if (best) { this.hitCitizen(best, a); return }
    for (const x of this.livePolice()) { const d = this.hideSpotOf(x); if (x.hidden && d && Math.hypot(d.x - a.x, d.z - a.z) < 3.2) this.expel(x) }       // scratching at the hiding place flushes the citizen out
  }
  hideSpotOf(p) { return p.hideDoor || (p.hideIn ? { x: p.hideIn.x, z: p.hideIn.z } : null) }
  // a citizen hiding in a locker, keg or crate (or a house) is driven out
  expel(p) {
    if (!p.hidden) return
    if (p.hideIn) { this.exitHide(p, 'The monster found you!'); this.hurtFx(null); return }
    const d = p.hideDoor
    p.hidden = false; p.actor.root.visible = true
    if (d) { p.x = d.x + rand(-0.5, 0.5); p.z = d.z + rand(-0.5, 0.5) }
    p.hideDoor = null; p.path = []; p.speed = 0
    if (p.pb) { p.pb.mode = 'flee'; p.pb.hideSpot = null; p.pb.avoid = d || null; p.pb.fleeT = 0 }
    this.fx.burst(p.x, 1.1, p.z, '#ffffff', 10, 2.4)
  }

  // Steal or Die Mode: a quiet knife. You have to be right next to someone (and facing them); it takes three stabs; nothing flashes
  // or bangs, so nobody can tell who did it.
  // who a stab would hit right now: the nearest player or villager within 2.3 m, roughly in front of where you are looking
  stabTargetOf(a) {
    const dir = a.human ? this.cam.yaw : a.yaw
    let best = null, bd = 2.3
    for (const x of this.agents) {
      if (x === a || x.hidden || !x.alive || x.caught || (x.kind !== 'npc' && x.kind !== 'thief')) continue
      const d = Math.hypot(x.x - a.x, x.z - a.z)
      if (d >= bd || Math.abs(wrap(Math.atan2(x.x - a.x, x.z - a.z) - dir)) > 1.2) continue
      bd = d; best = x
    }
    return best
  }
  stab(a) {
    this.fireCd = 0.8
    a.swipeT = 0.35; a.atkT = 6                                  // (the swing shows, and an attack is suspicious for a while)
    const best = this.stabTargetOf(a)
    sfx.shot()
    if (!best) { if (a.human && this.time - (this.missT || -9) > 1.5) { this.missT = this.time; this.toast('Nobody in reach: get within 2 m of someone and face them', 'bad', 'warningCircle') } return }
    a.yaw = Math.atan2(best.x - a.x, best.z - a.z)
    if (best.kind === 'npc') return this.resolveShot(a, best)
    if (this.net && !this.isAuth) this.net.toHost({ t: 'in', k: 'stab', s: a.id, tgt: best.id })
    else this.damage(best, 34, a)
  }

  damage(t, v, by) {
    if (t.caught || !t.alive) return
    if ((t.hp ?? 100) - v <= 0) { const k = this.wantsCine(by, t); if (k) { this.beginCine(by, t, k); return } }          // (the stab that ends the match plays in slow motion)
    t.hp = Math.max(0, (t.hp ?? 100) - v)
    this.netEmit({ k: 'hurt', s: t.id, hp: t.hp })
    this.applyHurt(t, t.hp)
    if (t.hp <= 0) this.catchThief(t, by, 'stab')
  }
  applyHurt(t, hp, by) {
    t.hp = hp; t.lastHit = this.time
    this.bloodHit(t, false)
    if (t.human) { this.hurtT = 0.7; sfx.gasp(); this.hurtFx(by) }
  }
  // the screen shakes, the phone buzzes and a red mark shows on the side the blow came from
  hurtFx(by) {
    const h = this.human
    if (!h) return
    this.shake = 1; this.hurtT = 1.3
    this.hurtDir = by ? wrap(Math.atan2(by.x - h.x, by.z - h.z) - this.cam.yaw) : null
    try { navigator.vibrate?.([70, 40, 110]) } catch { /* not supported */ }
  }
  // Sanity Mode: a monster's claw takes a slice off the citizen's health (which grows back); the last slice is the finishing blow
  hitCitizen(p, by, dmg = CLAW_DMG) {
    if (!p.alive) return
    if ((p.hp ?? 100) - dmg <= 0) {
      const k = this.wantsCine(by, p, dmg)
      if (k) { this.beginCine(by, p, k); return }
      this.fx.burst(p.x, 1.2, p.z, '#c9a0ff', 16, 3.2); this.eliminatePolice(p, 'killed'); return
    }
    p.hp = Math.max(1, (p.hp ?? 100) - dmg)
    this.netEmit({ k: 'hurt', s: p.id, hp: p.hp, by: by.id })
    this.fx.burst(p.x, 1.2, p.z, '#c9a0ff', 12, 3)
    this.applyHurt(p, p.hp, by)
    if (p.pb) { p.pb.panic = this.time + 3; this.releaseTask(p) }
  }

  // a character (not a villager) was hit
  hitSeat(t, by) {
    if (t.kind === 'thief') this.catchThief(t, by, 'shot')
    else if (t.kind === 'police' && this.ghostT > 0) this.eliminatePolice(t, 'killed')
  }

  // a villager was hit: the guards are out (Steal), the shooter is slowed (Steal or Die), the citizen's sanity jumps (Sanity)
  wrongShot(p) {
    if (this.hunt) { this.spook(p); return }                       // Herd Hunt: hitting an ordinary deer costs an arrow and sends the herd running, nothing more
    if (this.mode === 'killer') { this.netEmit({ k: 'slow', s: p.id }); this.applySlow(p) }
    else if (this.mode === 'sanity') this.bumpSanity(25)
    else this.eliminatePolice(p, 'innocent')
  }

  applySlow(a) {
    a.slowT = 5
    if (a.human) { this.toast('Wrong person! You are slowed down…', 'bad', 'warningCircle'); sfx.lose() }
  }

  bumpSanity(v) {
    if (this.ghostT > 0) return
    this.sanity = Math.min(100, this.sanity + v)
    this.toast('Wrong target! The citizen’s sanity is slipping…', 'bad', 'warningCircle')
    if (this.sanity >= 100) this.startGhosts()
  }
  startGhosts() { this.sanity = 100; this.ghostT = 20; this.ghostBanner(true) }
  ghostBanner(on) {
    setDark(on)
    if (on) this.ghostCycles++
    this.thunder(); this.morphQ = { t: 0.16, on }                  // the swap happens while the screen is white: nobody sees who becomes what
    if (on) { sfx.alert(); this.toast(this.human?.kind === 'thief' ? (input.touch ? 'MONSTER TIME! Tap Claw to strike the citizen — it is all you can do!' : 'MONSTER TIME! Claw the citizen — click / Claw is all you can do!') : 'GHOST TIME! Run and hide until it passes!', 'bad', 'warningCircle') }
    else this.toast('The ghosts fade back into villagers.', 'good', 'warningCircle')
  }
  sanityTick(dt) {
    if (this.ghostT > 0) { this.ghostT -= dt; if (this.ghostT <= 0) { this.ghostT = 0; this.sanity = 0; this.ghostBanner(false) } }
    else { this.sanity = Math.min(100, this.sanity + dt * 1.2); if (this.sanity >= 100) this.startGhosts() }
  }

  // Sanity Mode: the task puzzle on screen was solved (or closed)
  puzzleDone(lootId, ok) {
    this.puzzleOpen = false
    this.taskCd = 2
    const l = this.loot[lootId], a = this.human
    if (ok && l && !l.taken && a?.human) this.completeSteal(a, l)
  }

  // ------------------------------------------- teammates take over ----------
  // When the player's thief is caught (or the player's guard is out) and a teammate is still in the game, only that
  // character is out — control passes to the nearest teammate. The round only ends when nobody on the team is left.
  pickTeammate(from) {
    const pool = this.agents.filter((a) => a !== from && a.kind === from.kind && a.alive && !a.caught)
    if (!pool.length) return null
    pool.sort((p, q) => dist(from, p) - dist(from, q))
    return pool[0]
  }

  switchHuman(from, to) {
    from.human = false; from.sitting = false; from.emoting = false; from.stealing = false; from.pc = ''
    this.cancelSeat(from); if (from.seat) { if (from.seat.occ === from.id) from.seat.occ = null; from.seat = null }
    from.actor.root.visible = true
    from.name = from.kind === 'thief' ? 'You (caught)' : 'You (out)'
    // the teammate stops whatever the bot was doing
    if (to.partner) { const o = to.partner; this.endMeet(to); if (o.partner === to) this.endMeet(o) }
    this.clearPose(to); this.releasePost(to)
    if (to.tb?.target) { to.tb.target.claimed = null; to.tb.target = null }
    if (to.tb) to.tb.mode = 'blend'
    if (to.pb?.target) { to.pb.target.claimed = null; to.pb.target = null }
    if (to.pb) to.pb.mode = 'choose'
    to.actor.target.steal = 0; to.actor.target.aim = 0; to.actor.hold('gun', null)
    to.path = []; to.speed = 0; to.stealing = false; to.stealP = 0; to.noClip = false; to.aborted = false
    to.hidden = false; to.actor.root.visible = true
    if (to.st === 'inside' || to.st === 'enter') to.st = 'choose'
    to.botName = to.name; to.name = 'You'; to.human = true; to.walkSpeed = 2.0
    this.human = to
    this.setHover(null); this.seatTarget = null
    this.heat = 0; this.fireCd = 0.6
    this.camIdle = 0
    this.cam.yaw = to.yaw
    this.cb.swap?.(to.botName, from.kind)
    sfx.pop()
  }

  catchThief(t, by, how) {
    if (t.caught) return
    if (this.net && !this.isAuth) return                      // online, only the host rules on a catch
    this.netEmit({ k: 'catch', s: t.id, by: by.id, how })
    this.applyCatch(t, by, how)
  }

  applyCatch(t, by, how) {
    if (t.caught) return
    if (this.rules === 'tagwar' && t.kind === 'thief' && how !== 'purge') return this.convertToGuard(t, by, how)      // Tag War: a caught thief joins the guards for good
    t.caught = true; t.stealing = false; t.stealP = 0; t.speed = 0; t.path = []
    this.clearPose(t); this.releasePost(t)
    t.actor.target.steal = 0
    t.actor.hold('carry', null)
    if (t.tb?.target) { t.tb.target.claimed = null }
    if (how === 'stab' || how === 'purge' || this.hunt) {       // stabbed (or voted out by the score): a flinch, blood, and down they go (hands stay down)
      t.actor.target.surrender = 0
      this.bloodHit(t, true); t.fallAt = this.time + 0.55
      sfx.lose()
    } else {                                                    // busted by the guards: hands up
      t.actor.target.surrender = 1
      this.fx.burst(t.x, 1.6, t.z, '#ffd23f', 22, 4, 1.3); this.fx.ring(t.x, t.z, '#ff7aa8', 5, 1)
      sfx.busted()
    }
    const witness = how === 'witness'
    const bn = by?.name || 'A guard'
    if (how === 'purge') this.elimOrder.push({ id: t.id, name: t.human ? 'You' : t.name, at: Math.round(this.settings.minutes * 60 - this.timeLeft) })
    if (how === 'purge') this.toast(t.human ? 'You had the lowest score. You are out!' : `${t.name} had the lowest score and is out!`, 'bad', 'warningCircle')
    else if (how === 'stab') this.toast(t.human ? 'You were taken out!' : `${t.name} was taken out!`, 'bad', 'warningCircle')
    else this.toast(witness ? `${bn === 'You' ? 'You' : bn} caught ${t.name === 'You' ? 'you' : t.name} red-handed!` : `${bn === 'You' ? 'You' : bn} shot ${t.name === 'You' ? 'you' : t.name}!`, 'good', 'sword')
    this.announceCatch(t, by, how)
    if (t.human) {
      if (this.net) this.beginSpectate(t)                      // online: you become a ghost; the host ends the round when nobody is left
      else if (this.mode === 'killer') this.finish('thieves', how === 'purge' ? 'You had the lowest score.' : `${bn} got you!`, 'Eliminated', this.freeThieves()[0]?.id ?? null)
      else {
        const next = this.pickTeammate(t)
        if (next) { this.toast(`You were caught! Now playing as ${next.name}`, 'bad', 'warningCircle'); this.switchHuman(t, next) }
        else this.finishHuman('Caught', witness ? `${bn} saw you stealing!` : `${bn} caught you!`)
      }
    }
    if (this.net ? this.isAuth : !t.human) this.checkEnd()
  }

  // Tag War: the caught thief becomes a guard (it keeps its body, gains the pistol, and can never be a thief again)
  convertToGuard(t, by, how) {
    t.kind = 'police'; t.converted = true
    t.caught = false; t.alive = true; t.stealing = false; t.stealP = 0; t.speed = 0; t.path = []; t.spotted = 0; t.sus = 0
    this.clearPose(t); this.releasePost(t)
    t.actor.target.steal = 0; t.actor.target.surrender = 0; t.actor.hold('carry', null); t.pc = ''
    if (t.tb?.target) t.tb.target.claimed = null
    t.tb = null
    if (!t.human && !t.remote) { this.initPoliceBot(t); t.st = 'choose' }
    // recruited: it reappears in the middle of the map (a fixed ring around the centre, so every screen agrees on where) and goes on as a guard
    this.fx.burst(t.x, 1.4, t.z, '#6fa8ff', 18, 3, 1.2)
    const ctr = world.cfg.center, ang = (this.convCount++) * 2.399, sp = nearestFreePoint(ctr.x + Math.sin(ang) * 5, ctr.z + Math.cos(ang) * 5)
    t.x = sp.x; t.z = sp.z; t.hidden = false; t.actor.root.visible = true; t.hideIn = null; t.yaw = ang + Math.PI
    this.fx.burst(t.x, 1.4, t.z, '#6fa8ff', 24, 3.6, 1.3); this.fx.ring(t.x, t.z, '#6fa8ff', 5, 1)
    sfx.busted()
    if (t.human) { this.cam.yaw = t.yaw }
    for (const p of this.livePolice()) p.susp?.delete(t.id)
    const me = t.human, bn = by?.name || 'A guard'
    this.announce(me ? 'You were caught — you are a guard now!' : `${t.name} was converted!`, `${bn === 'You' ? 'You' : bn} busted ${me ? 'you' : t.name} · back at the middle as a guard · ${this.toGo()}`, me ? 'bad' : 'good', 'armor', true)
    if (t.human) {
      if (!this.viewmodel) this.viewmodel = new Viewmodel()
      this.hands = new Hands('#1c3260')
      this.toast('You respawned in the middle of the map as a guard. Catch the thieves that are left!', 'good', 'armor')
    }
    if (!this.net || this.isAuth) this.checkEnd()
  }

  // a big banner for everybody: who was caught or spotted, and how many are still to go
  // a hit that draws blood: the victim flinches (the Hit_Head clip), blood sprays, and a puddle spreads on the floor
  bloodHit(t, big) {
    t.hitT = 0.6
    this.fx.burst(t.x, 1.4, t.z, '#c1121f', big ? 30 : 12, big ? 4.4 : 3, big ? 1.25 : 1)
    this.fx.burst(t.x, 1.0, t.z, '#7a0a14', big ? 14 : 5, big ? 2.8 : 2, 1)
    this.bloodSplat(t.x, t.z, big ? 1.1 : 0.45)
    if (big) for (let i = 0; i < 4; i++) this.bloodSplat(t.x + (Math.random() - 0.5) * 2.2, t.z + (Math.random() - 0.5) * 2.2, 0.15 + Math.random() * 0.3)
    if (t.human) { this.hurtT = 0.7; sfx.gasp() }
  }
  bloodSplat(x, z, r) {
    if (!this.bloodGroup) { this.bloodGroup = new THREE.Group(); this.root.add(this.bloodGroup); this.blood = [] }
    const mt = new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? '#8a0f1c' : '#a3121f', transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 18), mt)
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6.28
    m.scale.set(0.01, 0.01 * (0.7 + Math.random() * 0.5), 1)
    m.position.set(x, groundHeight(x, z) + 0.035 + this.blood.length * 0.0006, z)
    this.bloodGroup.add(m)
    this.blood.push({ m, r, t: 0, sy: 0.7 + Math.random() * 0.5 })
    if (this.blood.length > 30) { const o = this.blood.shift(); this.bloodGroup.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose() }
  }
  updateBlood(dt) {
    for (const b of this.blood || []) {
      if (b.t >= 1) continue
      b.t = Math.min(1, b.t + dt / 0.9)
      const e = 1 - Math.pow(1 - b.t, 3)
      b.m.scale.set(b.r * e, b.r * e * b.sy, 1)
    }
  }

  announce(title, sub, tone = 'good', icon = 'sword', big = false) { this.cb.announce?.({ id: Math.random(), title, sub, tone, icon, big }) }
  toGo() {
    const n = this.freeThieves().length, ghost = this.mode === 'sanity'
    if (this.mode === 'killer') return n <= 1 ? 'One player left standing!' : `${n} players still in`
    if (this.hunt) return n === 0 ? 'That was the last deer!' : n === 1 ? '1 deer left' : `${n} deer left`
    if (this.rules === 'tagwar') return n === 0 ? 'No thieves left!' : n === 1 ? '1 thief still free' : `${n} thieves still free`
    if (n === 0) return ghost ? 'That was the last ghost!' : 'That was the last thief!'
    return n === 1 ? (ghost ? '1 ghost to go' : '1 thief to go') : `${n} ${ghost ? 'ghosts' : 'thieves'} to go`
  }
  announceCatch(t, by, how) {
    const who = (a) => (!a ? 'A guard' : a.human ? 'You' : a.name), me = t.human
    const tn = me ? 'you' : t.name, bn = who(by)
    if (how === 'stab' || how === 'purge') {
      const left = this.freeThieves()
      if (this.mode === 'killer' && left.length === 1) {                      // everybody else is out: a banner for all, and a special one for whoever is left
        const w = left[0]
        if (w.human) this.announce('You are the last man standing!', 'Everybody else is out', 'good', 'tickV2', true)
        else this.announce('One man standing!', `${w.name} is the last one alive${me ? ' · you were taken out' : ''}`, me ? 'bad' : 'good', 'sword', true)
        return
      }
      if (how === 'purge') { this.announce(me ? 'You were eliminated!' : `${t.name} was eliminated!`, `Lowest score · ${this.toGo()}`, me ? 'bad' : 'good', 'warningCircle', true); return }
      this.announce(me ? 'You were taken out!' : `${t.name} was taken out!`, this.toGo(), 'bad', 'warningCircle'); return
    }
    const sanity = this.mode === 'sanity'
    // the big centre-screen call-out: "The Guards busted a thief!" (who did it and who it was goes in the small line)
    if (this.hunt) { this.announce(me ? 'The hunter got you!' : 'The hunter got a deer!', `${bn} shot ${me ? 'you' : t.name} · ${this.toGo()}`, me ? 'bad' : 'good', 'sword', true); return }
    this.announce(`The ${sanity ? 'Citizen' : 'Guards'} busted ${me ? 'you' : sanity ? 'a ghost' : 'a thief'}!`,
      `${bn} ${how === 'witness' ? 'caught' : 'shot'} ${tn}${how === 'witness' ? ' red-handed' : ''} · ${this.toGo()}`, me ? 'bad' : 'good', 'sword', true)
  }

  eliminatePolice(p, why) {
    if (!p.alive) return
    if (this.net && !this.isAuth) return
    this.netEmit({ k: 'elim', s: p.id, why })
    this.applyEliminate(p, why)
  }

  applyEliminate(p, why) {
    if (!p.alive) return
    p.alive = false; p.speed = 0; p.path = []; this.clearPose(p)
    p.actor.target.aim = 0; p.actor.hold('gun', null)
    if (why === 'killed') { this.bloodHit(p, true); p.fallAt = this.time + 0.55 }          // the ghosts' strike: a flinch, blood, and then down they go
    else { p.actor.target.fall = 1; this.fx.burst(p.x, 1.2, p.z, '#ffffff', 16, 3.4) }
    sfx.lose()
    this.toast(why === 'killed' ? (p.human ? 'The ghosts got you!' : `${p.name} was taken by the ghosts!`) : p.human ? 'You shot an innocent villager!' : `${p.name} shot an innocent villager and is out!`, 'bad', 'warningCircle')
    if (why === 'innocent') this.announce('The Guards shot a citizen!', `${p.human ? 'You' : p.name} hit an innocent villager and ${p.human ? 'are' : 'is'} out`, 'bad', 'warningCircle', true)
    if (p.human) {
      if (this.net) this.beginSpectate(p)
      else {
        const next = this.pickTeammate(p)
        if (next) { this.toast(`You're out! Now playing as ${next.name}`, 'bad', 'warningCircle'); this.switchHuman(p, next) }
        else this.finishHuman('Oh no!', why === 'killed' ? 'The ghosts got you.' : 'You shot an innocent villager. The village chased you out of town.')
      }
    }
    if (this.net ? this.isAuth : !p.human) this.checkEnd()
  }

  // a theft. Online the host decides (a guest only asks); everybody then shows the same thing, including where the alert ring is
  completeSteal(a, l) {
    if (this.mode === 'sanity' ? !!l.taken === (a.kind === 'police') : l.taken) return       // (Sanity: the citizen finishes open tasks, a ghost undoes finished ones)
    if (this.net && !this.isAuth) { this.net.toHost({ t: 'in', k: 'steal', s: a.id, l: l.id }); return }
    let alert = null
    if (this.settings.alerts) { const ang = Math.random() * 6.28, r = Math.random() * 7; alert = { x: r2(l.x + Math.cos(ang) * r), z: r2(l.z + Math.sin(ang) * r) } }
    this.netEmit({ k: 'steal', s: a.id, l: l.id, al: alert })
    this.applySteal(a, l, alert)
  }

  // Sanity Mode: the citizen finished a task, or a ghost undid one (so the citizen has to go back and do it again)
  applyTask(a, l) {
    const undo = a.kind === 'thief'
    if (!!l.taken === !undo) return
    l.taken = !undo; l.claimed = null
    if (a.human) this.taskCd = 1.8
    this.stolen = Math.max(0, this.stolen + (undo ? -1 : 1))
    const c = undo ? '#c9a0ff' : '#7be07b'
    this.fx.burst(l.x, l.spot.y + 0.5, l.z, c, 20, 3.6, 1.2); this.fx.ring(l.x, l.z, c, 4, 0.9)
    if (this.ghostT <= 0) this.sanity = Math.max(0, Math.min(99, this.sanity + (undo ? 8 : -12)))     // every finished task calms the citizen; a spoiled one rattles them
    const left = this.target - this.stolen
    if (undo) this.noticeSpoil(a, l)
    if (undo) {
      sfx.alert()
      const who = a.human ? 'You' : a.name
      this.announce(`${who} spoiled the ${l.spot.name} task!`, `${left} ${left === 1 ? 'task' : 'tasks'} left for the citizen`, this.human?.kind === 'police' ? 'bad' : 'good', 'warningCircle')
    } else {
      sfx.steal()
      if (this.human?.kind === 'police') this.toast(a.human ? `Task done: ${l.spot.name}!` : `${a.name} finished ${l.spot.name}!`, 'good', lootIcons[l.spot.kind])
      else this.toast(`The citizen finished ${l.spot.name}…`, 'bad', lootIcons[l.spot.kind])
      if (left > 0) this.announce(`Task done: ${l.spot.name}`, `${left} ${left === 1 ? 'task' : 'tasks'} to go`, this.human?.kind === 'police' ? 'good' : 'bad', 'tickV2')
    }
    if (this.isAuth) this.checkEnd()
  }

  // Steal or Die: a treasure that was taken turns up again after a while (the same spot, a fresh object), so there is always something to steal
  applyRespawn(id) {
    const l = this.loot[id]
    if (!l || !l.taken) return
    l.taken = false; l.claimed = null; l.group.visible = true
    this.fx.burst(l.x, l.spot.y + 0.5, l.z, '#9be7ff', 12, 2.4, 1); this.fx.ring(l.x, l.z, '#9be7ff', 3, 0.8)
  }

  applySteal(a, l, alert) {
    if (this.mode === 'sanity') return this.applyTask(a, l)
    if (l.taken) return
    l.taken = true; l.group.visible = false; l.claimed = null
    if (a.human) this.taskCd = 1.8
    this.stolen++; a.stolen++
    RULES.onSteal(this, a, l)
    this.fx.burst(l.x, l.spot.y + 0.5, l.z, '#ffd23f', 20, 3.6, 1.2); this.fx.ring(l.x, l.z, '#ffe27a', 4, 0.9)
    sfx.steal()
    const mine = this.human?.kind === 'thief'
    if (a.human) this.toast(this.rules === 'sod' ? `You swiped the ${l.spot.name}!` : `You swiped the ${l.spot.name}! (+${l.value})`, 'good', lootIcons[l.spot.kind])
    else if (mine) this.toast(`${a.name} swiped the ${l.spot.name}!`, 'good', lootIcons[l.spot.kind])
    if (alert) {
      const al = { x: alert.x, z: alert.z, t: 14, max: 14, zone: l.spot.zone, r: 10 }
      this.alerts.push(al)
      const mesh2 = mesh(new THREE.TorusGeometry(al.r, 0.14, 6, 40), '#ff5a7a', { rx: Math.PI / 2, y: 0.25, mat: { emissive: '#ff2d55', emissiveIntensity: 0.9, transparent: true, opacity: 0.8 }, cast: false, receive: false })
      mesh2.position.x = al.x; mesh2.position.z = al.z
      this.alertGroup.add(mesh2); al.mesh = mesh2
      if (this.human?.kind === 'police') { this.toast(`Something went missing near the ${l.spot.zone}!`, 'bad', 'warningCircle'); sfx.alert() }
      for (const p of this.livePolice()) if (!p.human && p.pb && Math.random() < 0.75) { p.pb.investigate = { x: al.x, z: al.z }; if (p.pb.mode !== 'aim') p.pb.mode = 'choose' }
    }
    if (this.isAuth) this.checkEnd()
  }

  checkEnd() {
    if (this.status === 'ended' || this.demo) return
    if (this.mode !== 'sanity' && RULES.rulesCheckEnd(this)) return
    if (this.mode === 'killer') {
      const need = Math.floor(this.target / 2) + 1
      const nm = (a) => (a.human ? 'You' : a.name)
      const w = this.agents.find((a) => a.kind === 'thief' && !a.caught && a.stolen >= need)
      if (w) return this.finish('thieves', `${nm(w)} grabbed ${need} treasures first!`, null, w.id)
      const live = this.freeThieves()
      if (live.length <= 1) return this.finish('thieves', live[0] ? `${nm(live[0])} ${nm(live[0]) === 'You' ? 'are' : 'is'} the last one standing!` : 'Nobody is left.', null, live[0]?.id ?? null)
      return
    }
    if (this.mode === 'sanity') {
      if (this.stolen >= this.target) return this.finish('police', 'Every task is done — the citizen is safe!')
      if (this.livePolice().length === 0) return this.finish('thieves', 'The ghosts got the citizen!')
      return
    }
    if (this.target > 0 && this.stolen >= this.target) return this.finish('thieves', 'The treasure is gone — every last piece!')
    if (this.livePolice().length === 0) return this.finish('thieves', 'No guards left to chase them.')
    if (this.freeThieves().length === 0) return this.finish('police', 'Every thief has been caught.')
  }

  timeUp() {
    if (this.mode !== 'sanity' && RULES.rulesTimeUp(this)) return
    if (this.mode === 'killer') {
      const best = this.freeThieves().sort((p, q) => q.stolen - p.stolen)[0]
      return this.finish('thieves', best ? `Time's up! ${best.human ? 'You' : best.name} stole the most.` : "Time's up!", null, best?.id ?? null)
    }
    if (this.mode === 'sanity') return this.finish('thieves', "Time's up! The tasks were never finished.")
    this.finish('police', "Time's up! The thieves ran out of daylight.")
  }

  finishHuman(title, reason) {
    // the human is out; decide the team result
    const h = this.human
    const winner = h.kind === 'thief' ? 'police' : 'thieves'
    this.finish(winner, reason, title)
  }

  finish(winner, reason, title, winId) {
    if (this.status === 'ended') return
    if (this.net && !this.isAuth) return                      // online, the host calls the end
    this.netEmit({ k: 'end', winner, reason, title: title || null, winId })
    this.applyEnd(winner, reason, title, winId)
    this.net?.roundEnded()                                    // the room opens up again for the next round
  }

  applyEnd(winner, reason, title, winId) {
    if (this.status === 'ended') return
    for (const a of this.agents) if (a.hideIn) this.exitHide(a)
    this.status = 'ended'; this.endT = 0
    const youWon = winId !== undefined ? (this.me || this.human)?.id === winId : this.human ? (this.human.kind === 'thief' ? winner === 'thieves' : winner === 'police') : false
    this.result = {
      winner, reason, youWon, title: title || (youWon ? 'You win!' : 'Game over'), mode: this.mode,
      winnerName: winId != null ? (this.agents.find((a) => a.id === winId)?.human ? 'You' : this.agents.find((a) => a.id === winId)?.name) : null,
      role: this.human?.kind, stolen: this.stolen, target: this.target,
      timeUsed: Math.round((this.settings.minutes * 60) - this.timeLeft), shots: this.shots,
      thievesFree: this.freeThieves().length, policeLeft: this.livePolice().length,
    }
    // who was who: every player (not the villagers), with the body they ended up in
    this.result.rules = this.rules; this.result.elimOrder = this.elimOrder
    this.result.roster = this.agents.filter((a) => a.kind !== 'npc').map((a) => ({
      name: a.human ? 'You' : a.name, kind: a.kind, you: !!a.human, slug: a.slug === 'monster' ? (a.formSlug || '') : a.slug,
      score: a.score || 0, items: a.bag?.length || 0, converted: !!a.converted,
      caught: !!a.caught, out: !a.alive && !a.caught, winner: winId != null ? a.id === winId : (winner === 'thieves' ? a.kind === 'thief' : a.kind === 'police'),
    }))
    this.result.thieves = this.mode === 'killer' ? [] : this.agents.filter((a) => a.kind === 'thief').map((a) => ({ name: a.human ? 'You' : a.name, caught: !!a.caught }))
    if (youWon) sfx.win(); else if (!title) sfx.lose()
    this.revealThieves()
    this._endTimer = setTimeout(() => this.cb.end?.(this.result), 3200)     // ~3 s to look at where the thieves are before the card appears
  }

  // ------------------------------------------------------------- doors -------
  // Villagers and bots open the door of the house they are heading into; the player opens doors with E.
  canReachLoot(a, l) {
    if (!l.spot.inside) return true
    const h = world.houses[l.spot.house]
    return !!h && (h.doorObj.open || h.inside(a.x, a.z))
  }

  updateDoors(dt) {
    for (const d of world.doors) {
      d.t = Math.max(0, d.t - dt)
      let near = false
      for (const a of this.agents) {
        if (a.hidden || !a.alive) continue
        const dd = Math.hypot(a.x - d.x, a.z - d.z)
        if (dd < 1.5) near = true
        if (!a.human && a.net !== 'human' && a.speed > 0.4 && !d.open) {            // anybody walking up to a closed door opens it (online players press E themselves)
          const dx = a.x - d.x, dz = a.z - d.z, cs = Math.cos(d.yaw), sn = Math.sin(d.yaw)
          const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
          if (Math.abs(lx) < 1.3 && Math.abs(lz) < 2.2 && (Math.sin(a.yaw) * -dx + Math.cos(a.yaw) * -dz) > 0.2) this.setDoor(d, true, 3.5, a.net === 'bot' && this.isAuth)
        }
        if (a.human || a.net === 'human' || dd > 3.0) continue
        const going = a.post && a.post.house === d.house || (a.tb && a.tb.target && a.tb.target.spot.house === d.house && (a.tb.mode === 'approach' || a.tb.mode === 'steal'))
        if (going && !d.open) this.setDoor(d, true, 4, a.net === 'bot' && this.isAuth)
        else if (going) d.t = Math.max(d.t, 2)
      }
      if (d.open && d.t <= 0 && !near) this.setDoor(d, false)
    }
    // the player is inside a house?
    const h = this.human
    let idx = -1
    if (h && !this.demo) for (const hs of world.houses || []) if (hs.inside && hs.inside(h.x, h.z)) { idx = hs.index; break }
    this.insideIdx = idx
  }

  setDoor(d, open, hold = 0, share = false) {
    if (d.open === open) return
    d.open = open; d.t = hold
    if (share) this.net?.bcast({ t: 'door', d: d.id, open, hold })        // online: the others see the door move too
    const h = this.human
    if (h && Math.hypot(h.x - d.x, h.z - d.z) < 14) sfx.door()
  }

  nearestDoor(a, range) {
    let best = null, bd = range
    for (const d of world.doors) { const dd = Math.hypot(d.x - a.x, d.z - a.z); if (dd < bd) { bd = dd; best = d } }
    return best ? { d: best, dist: bd } : null
  }

  // ---------------------------------------------------------- human -------
  humanUpdate(a, dt) {
    const k = input.keys
    const playing = this.status === 'playing'
    const held = (c) => k.has(c)
    if (!playing || this.uiPaused || this.puzzleOpen || this.cine) { a.speed *= 0.8; input.lmbPressed = false; if (this.uiPaused) { a.stealing = false; a.emoting = false; a.actor.target.steal = 0 } return }
    if (a.caught || !a.alive) return
    if (a.hideIn) return this.hiddenUpdate(a, dt)

    const fps = this.view === 'fps'
    this._follow = 0
    const fx = clamp((held('KeyW') ? 1 : 0) - (held('KeyS') ? 1 : 0) - input.sy, -1, 1)       // (input.sx / sy: the touch joystick)
    const rx = clamp((held('KeyD') ? 1 : 0) - (held('KeyA') ? 1 : 0) + input.sx, -1, 1)
    const camYaw = this.cam.yaw
    let cy = camYaw
    if (fps) {
      // first person: the body never swings round when you look behind you. Walking keeps its heading (W stays "straight on" even with the
      // camera turned right back); the heading only follows the view while it is within ~60 degrees, or once you stand still for a moment.
      let bh = a.bodyYaw ?? a.yaw
      if (fx !== 0 || rx !== 0) { a.still = 0; if (Math.abs(wrap(camYaw - bh)) < 1.1) bh = turnToward(bh, camYaw, 10 * dt) }
      else { a.still = (a.still || 0) + dt; if (a.still > 0.3 && !a.stealing && !a.emoting && !a.sitting) bh = turnToward(bh, camYaw, 6 * dt) }
      a.bodyYaw = bh; cy = bh
    }
    let mx = Math.sin(cy) * fx - Math.cos(cy) * rx
    let mz = Math.cos(cy) * fx + Math.sin(cy) * rx
    const ml = Math.hypot(mx, mz)
    if (ml > 0) { mx /= ml; mz /= ml }
    const monster = this.isMonster(a)
    if (monster) { a.sitting = false; a.seatGo = null; a.chatGo = null; a.chatT = 0; a.pc = ''; a.emoting = false; a.stealing = false; a.stealP = 0 }
    const wantRun = held('ShiftLeft') || input.stickRun || monster

    const cPress = consume('KeyC') && !monster && !this.hunt
    if (cPress) {
      if (a.sitting) this.standUp(a)
      else if (a.seatGo) this.cancelSeat(a)
      else if (!a.stealing) { if (this.seatTarget) this.startSit(a, this.seatTarget); else if (ml === 0) { a.sitting = true; a.actor.seatH = 0.3 } }
    }
    if (a.kind === this.skillKind() && !monster) {          // thief skills (Sanity Mode: the citizen's)
      if (consume('KeyT') && !a.stealing) this.useFlash(a)
      if (consume('KeyX') && !a.stealing) this.useSwap(a)
    }
    if (consume('KeyR') && !a.stealing && !monster && !this.hunt) { a.pc = a.pc === 'basket' ? 'broom' : a.pc === 'broom' ? '' : 'basket'; sfx.pop() }      // carry a basket, then a broom, then nothing
    if (a.sitting && ml > 0) this.standUp(a)                // moving stands you back up
    if (a.seatGo) {                                         // walking to the chosen seat by itself
      if (ml > 0 || a.stealing) this.cancelSeat(a)
      else {
        const done = this.follow(a, dt, a.walkSpeed)
        a.sprinting = false
        if (done) {
          const sd = a.seatGo
          if (a.aborted) this.cancelSeat(a)
          else { a.x = sd.x; a.z = sd.z; a.yaw = sd.yaw ?? a.yaw; a.speed = 0; a.noClip = false; a.sitting = true; a.seat = sd; a.seatGo = null; a.actor.seatH = sd.seat ?? 0.3 }
        }
        a.actor.target.sit = a.sitting ? 1 : 0
        this.prompt = null
        return
      }
    }
    const talker = a.kind !== 'police'                       // only the ones who blend in (thieves) talk; police and the citizen do not
    if (consume('KeyQ') && !monster && talker && this.chatTarget && !a.sitting && !a.stealing) this.startChat(a, this.chatTarget)
    if (a.chatGo) {                                         // walking up to the villager by itself
      const n = a.chatGo
      if (ml > 0 || a.stealing || !n.alive || n.hidden) this.cancelChat(a)
      else {
        const done = this.follow(a, dt, a.walkSpeed)
        a.sprinting = false
        if (done) {
          if (a.aborted || Math.hypot(n.x - a.x, n.z - a.z) > 2.8) this.cancelChat(a)
          else { a.speed = 0; a.yaw = Math.atan2(n.x - a.x, n.z - a.z); a.chatT = 7; a.chatWith = n; a.chatGo = null; this.beginNpcTalk(n, a) }
        }
        a.actor.target.sit = 0; this.prompt = null
        return
      }
    }
    if (a.chatT > 0) { a.chatT -= dt; if (ml > 0 || a.stealing) a.chatT = 0; if (a.chatT <= 0) this.endNpcTalk(a) }
    a.emoting = talker && (held('KeyQ') || a.chatT > 0) && ml === 0 && !a.sitting       // chat (everyone can)
    a.actor.target.sit = a.sitting ? 1 : 0
    const ePress = consume('KeyE')
    // --- steal
    a.stealing = false
    this.prompt = null
    const sanityMode = this.mode === 'sanity'
    if ((a.kind === 'thief' || sanityMode) && !a.sitting && !monster) {
      const haunt = sanityMode && a.kind === 'thief'                // Sanity Mode: the citizen does the tasks, a ghost spoils the finished ones
      let near = null, nd = STEAL_REACH
      for (const l of this.loot) { if (!!l.taken !== haunt || !this.canReachLoot(a, l)) continue; const d = Math.hypot(l.x - a.x, l.z - a.z); if (d < nd) { nd = d; near = l } }
      this.nearLoot = near
      const dn = this.nearestDoor(a, 2.4)
      if (near && dn && dn.dist < Math.min(nd - 0.2, 2.0) && !a.stealing) near = null            // standing at a door: E is for the door
      if (near && sanityMode && !haunt) {
        this.prompt = { text: `Press E to do the task: ${near.spot.name}`, key: 'E' }
        if (ePress && !this.puzzleOpen && this.taskCd <= 0) { this.puzzleOpen = true; this.cb.puzzle?.({ loot: near.id, name: near.spot.name }) }
      } else if (near) {
        this.prompt = { text: haunt ? `Hold E to spoil the task: ${near.spot.name}` : `Hold E to steal the ${near.spot.name}`, key: 'E' }
        if (held('KeyE') && this.taskCd <= 0) {
          a.stealing = true
          a.stealP += dt / (near.time || STEAL_TIME)
          a.yaw = turnToward(a.yaw, Math.atan2(near.x - a.x, near.z - a.z), 10 * dt)
          a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw))
          if (a.stealP >= 1) { this.completeSteal(a, near); a.stealP = 0; a.stealing = false }
        }
      }
      if (!a.stealing) a.stealP = Math.max(0, a.stealP - dt * 2)
      a.actor.target.steal = a.stealing ? 1 : 0
    }
    // hiding spots (Sanity Mode, the citizen): in ghost time E climbs in; before that, E just tells you it is a good place to hide
    if (sanityMode && a.kind === 'police' && this.hides.length && !a.stealing && !a.sitting && !this.prompt && !this.nearestDoor(a, 2.4)) {
      let hn = null, hd = 2.1
      for (const s of this.hides) { const d = dist(s, a); if (d < hd && !this.hideTaken(s, a)) { hd = d; hn = s } }
      if (hn) {
        if (this.ghostT > 0) {
          this.prompt = { text: `Press E to hide in the ${hn.kind}`, key: 'E' }
          if (ePress) this.enterHide(a, hn)
        } else {
          this.prompt = { text: `Press E to look at the ${hn.kind}`, key: 'E' }
          if (ePress) this.announce('This is a good spot to hide', 'Come back here when the sanity bar is full and the ghosts come out', 'good', 'tickV2')
        }
      }
    }
    // doors: press E next to one to open or close it
    if (!a.stealing && !this.prompt && !a.sitting && !monster) {
      const dn = this.nearestDoor(a, 2.4)
      if (dn) {
        const d = dn.d
        this.prompt = { text: d.open ? 'Close the door' : 'Open the door', key: 'E' }
        if (ePress) { if (d.open) { if (Math.hypot(a.x - d.x, a.z - d.z) > 1.0) this.setDoor(d, false, 0, true) } else this.setDoor(d, true, 12, true) }
      }
    }

    const locked = (a.stealing && !monster) || a.emoting || a.sitting
    // stamina: running drains it, walking or standing still refills it; at zero you are too tired to run until it has recovered a bit (not in Sanity Mode)
    let runOk = true
    if (this.mode !== 'sanity') {
      const moving = ml > 0 && !locked
      a.stamina = a.stamina ?? 100
      if (a.tired && a.stamina >= 30) a.tired = false
      runOk = !a.tired
      if (wantRun && moving && runOk) { a.stamina = Math.max(0, a.stamina - 22 * dt); if (a.stamina <= 0) a.tired = true }
      else a.stamina = Math.min(100, a.stamina + (moving ? 9 : 20) * dt)
    }
    const wantSpeed = (locked || ml === 0 ? 0 : wantRun && runOk ? (monster ? RUN * 1.08 : RUN) : a.walkSpeed) * (a.slowT > 0 ? 0.45 : 1)
    a.sprinting = wantSpeed === RUN
    a.speed += (wantSpeed - a.speed) * Math.min(1, dt * 12)
    if (a.speed > 0.05 && ml > 0 && !locked) {
      const bx = a.x, bz = a.z
      a.x += mx * a.speed * dt; a.z += mz * a.speed * dt
      resolve(a)
      // safety net: holding a direction but going nowhere (wedged between scenery) -> ease out to the nearest open ground
      a.wedge = Math.hypot(a.x - bx, a.z - bz) < a.speed * dt * 0.25 ? (a.wedge || 0) + dt : 0
      if (a.wedge > 0.7) {
        a.wedge = 0
        const q = nearestFreePoint(a.x, a.z)
        if (Math.hypot(q.x - a.x, q.z - a.z) < 3) { a.x = q.x; a.z = q.z; this.fx.burst(a.x, 0.6, a.z, '#ffffff', 6, 1.6, 0.8) }
      }
      if (fps || !(a.kind === 'police' && this.shotRecent > 0)) a.yaw = turnToward(a.yaw, Math.atan2(mx, mz), 12 * dt)     // (first person too: the body faces the way you walk, even when you look behind you)
    }
    if (fps) { if (ml === 0 && !locked) a.yaw = turnToward(a.yaw, cy, 8 * dt) }       // standing still it faces its heading
    else if (ml > 0 && !locked && !(a.kind === 'police' && this.shotRecent > 0)) this._follow = Math.max(0, fx)   // walking forward: the camera may follow

    if (!this.prompt && !a.stealing && !monster) {
      if (a.sitting) this.prompt = { text: 'Stand up', key: 'C' }
      else if (this.seatTarget) this.prompt = { text: 'Sit here', key: 'C' }
      else if (this.chatTarget) this.prompt = { text: 'Talk to this villager', key: 'Q' }
    }
    if (this.canInvestigate() && a.kind === 'police' && consume('KeyI') && this.inspCd <= 0) this.investigate(a)
    // --- monster: claw
    if (monster) {
      this.fireCd = Math.max(0, this.fireCd - dt)
      a.actor.target.aim = 0; a.actor.hold('gun', null); this.scoped = false
      const key = consume('KeyF'), click = input.lmbPressed
      input.lmbPressed = false; input.rmbPressed = false
      a.swipeT = Math.max(0, (a.swipeT || 0) - dt)
      if (this.fireCd <= 0 && (key || click)) this.claw(a)
      if (a.swipeT > 0) { a.stealing = true; a.yaw = turnToward(a.yaw, this.cam.yaw, 14 * dt); a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); a.actor.target.steal = 1; a.actor.target.twist = 0.5 }
      else { a.actor.target.steal = 0; a.actor.target.twist = 0 }
    } else if (this.canKill(a)) {
      this.fireCd = Math.max(0, this.fireCd - dt)
      this.shotRecent = Math.max(0, this.shotRecent - dt)
      const aiming = !fps && this.shotRecent > 0               // third person: raise the pistol briefly after a shot
      a.actor.target.aim = aiming ? 1 : 0
      a.actor.hold('gun', aiming ? 'gun' : null)
      const key = consume('KeyF')
      const click = input.lmbPressed
      input.lmbPressed = false
      const rp = input.rmbPressed; input.rmbPressed = false
      if (this.mode === 'killer') this.scoped = false                        // (the knife needs no aiming)
      else if (fps || this.aimMode === 'hold') this.scoped = input.rmb            // hold right-click to aim
      else if (rp) this.scoped = !this.scoped                                // tap right-click to scope, tap again to unscope
      if (a.sitting && (key || click)) a.sitting = false      // stand up to shoot
      if (this.mode === 'killer') {
        if (this.fireCd <= 0 && (key || click)) this.stab(a)
        a.swipeT = Math.max(0, (a.swipeT || 0) - dt)
        if (a.swipeT > 0) { a.actor.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); a.actor.target.steal = 1 }
        else if (!a.stealing) a.actor.target.steal = 0
        const near = this.stabTargetOf(a)
        if (near && !this.prompt && !a.sitting) this.prompt = { text: 'Stab', key: 'F' }       // someone is in reach: say how to attack
      }
      else if (this.hunt && (a.ammo ?? 0) <= 0) { if ((key || click) && this.time - (this.missT || -9) > 2) { this.missT = this.time; this.toast('Out of arrows!', 'bad', 'warningCircle') } }
      else if (fps) { if (this.fireCd <= 0 && (key || (click && input.locked))) this.humanFire(a) }
      else if (this.scoped && this.fireCd <= 0 && (key || click)) { if (this.hover) this.tpsFire(a, this.hover); else this.tpsMiss(a) }
    } else {
      this.scoped = false; input.rmbPressed = false
      if (input.lmbPressed && this.seatTarget && !a.sitting && !a.stealing) this.startSit(a, this.seatTarget)     // thieves can just click a seat
      input.lmbPressed = false
    }
  }

  // ---- third person: free cursor. Hover a person and they light up; click and you auto-aim and shoot them.
  updateHover() {
    const h = this.human
    let target = null
    if (h && h.alive && !this.spectating && this.canKill(h) && this.scoped && this.view === 'tps' && this.status === 'playing' && !this.paused && this.camera) {
      const o = this.camera.position
      const d = this._d.set(0, 0, 0.5).unproject(this.camera).sub(o).normalize()            // the centre of the screen: where the crosshair is
      let best = 0.85
      for (const x of this.agents) {
        if (!this.shootable(h, x)) continue
        const gy = groundHeight(x.x, x.z)
        for (const hy of [0.95, 1.55]) {                         // chest and head: distance from the cursor ray
          const px = x.x - o.x, py = gy + hy - o.y, pz = x.z - o.z
          const t = px * d.x + py * d.y + pz * d.z
          if (t < 0 || t > 110) continue
          const ex = px - d.x * t, ey = py - d.y * t, ez = pz - d.z * t
          const dd = Math.sqrt(ex * ex + ey * ey + ez * ez)
          if (dd < best && Math.hypot(x.x - h.x, x.z - h.z) <= MAX_SHOT_RANGE && !segmentBlocked(h.x, h.z, x.x, x.z)) { best = dd; target = x }
        }
      }
    }
    this.setHover(target)
    if (this.hover) {
      const x = this.hover
      this.hoverRing.position.set(x.x, groundHeight(x.x, x.z) + 0.07, x.z)
      this.hoverRing.scale.setScalar(1 + Math.sin(this.time * 8) * 0.07)
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 9)
      for (const m of this.hlMats.values()) m.emissiveIntensity = pulse
    }
  }

  // ---------------------------------------------------------- seats ----------
  // Look at a chair, stool, bench, couch or log: it lights up. Press C (or click, as a thief) and your character walks over and sits.
  updateSeat() {
    const h = this.human
    let target = null
    if (h && !this.hunt && !this.demo && this.status === 'playing' && !this.paused && this.camera && !h.sitting && !h.seatGo && h.alive && !this.spectating) {
      const o = this.camera.position
      const d = this._d.set(0, 0, 0.5).unproject(this.camera).sub(o).normalize()
      let best = 1e9
      for (const p of world.posts) {
        if ((p.kind !== 'sit' && p.kind !== 'desk') || (p.occ && p.occ !== h.id)) continue
        if (Math.hypot(p.x - h.x, p.z - h.z) > 16) continue
        const px = p.x - o.x, py = groundHeight(p.x, p.z) + 0.5 - o.y, pz = p.z - o.z
        const t = px * d.x + py * d.y + pz * d.z
        if (t < 0 || t > 60) continue
        const ex = px - d.x * t, ey = py - d.y * t, ez = pz - d.z * t
        const dd = Math.sqrt(ex * ex + ey * ey + ez * ez)
        if (dd < 0.9 + t * 0.04 && dd < best) { best = dd; target = p }
      }
    }
    this.seatTarget = target
    this.seatRing.visible = !!target
    if (target) {
      this.seatRing.position.set(target.x, groundHeight(target.x, target.z) + 0.08, target.z)
      this.seatRing.scale.setScalar(1 + Math.sin(this.time * 7) * 0.08)
    }
  }

  // ------------------------------------------------- talking to villagers ----
  // Look at a villager (a blue ring) and press Q: you walk over, they turn to you and you talk for a few seconds.
  updateChatTarget() {
    const h = this.human
    let target = null
    if (h && h.human && h.kind !== 'police' && !this.hunt && !this.demo && this.status === 'playing' && !this.paused && !this.uiPaused && !this.puzzleOpen && this.camera && !h.sitting && !h.seatGo && !h.chatGo && h.alive && !this.spectating) {
      const o = this.camera.position
      const d = this._d.set(0, 0, 0.5).unproject(this.camera).sub(o).normalize()
      let best = 1e9
      for (const x of this.agents) {
        if (x.kind !== 'npc' || !x.alive || x.hidden || Math.hypot(x.x - h.x, x.z - h.z) > 14) continue
        const px = x.x - o.x, py = groundHeight(x.x, x.z) + 1.0 - o.y, pz = x.z - o.z
        const t = px * d.x + py * d.y + pz * d.z
        if (t < 0 || t > 40) continue
        const ex = px - d.x * t, ey = py - d.y * t, ez = pz - d.z * t
        const dd = Math.sqrt(ex * ex + ey * ey + ez * ez)
        if (dd < 0.7 + t * 0.03 && dd < best) { best = dd; target = x }
      }
    }
    this.chatTarget = target
    this.chatRing.visible = !!target
    if (target) { this.chatRing.position.set(target.x, groundHeight(target.x, target.z) + 0.08, target.z); this.chatRing.scale.setScalar(1 + Math.sin(this.time * 7) * 0.08) }
  }

  startChat(a, n) {
    this.chatTarget = null
    const d = Math.hypot(a.x - n.x, a.z - n.z) || 1
    let tx = n.x + ((a.x - n.x) / d) * 1.3, tz = n.z + ((a.z - n.z) / d) * 1.3
    if (!isFree(tx, tz)) { const q = nearestFreePoint(tx, tz); tx = q.x; tz = q.z }
    this.setPath(a, tx, tz, false, 0.4)
    a.chatGo = n
    sfx.pop()
  }
  cancelChat(a) { a.chatGo = null; a.path = []; a.aborted = false }
  beginNpcTalk(n, a) {
    if (n.partner) { const o = n.partner; this.endMeet(n); if (o.partner === n) this.endMeet(o) }
    this.clearPose(n); this.releasePost(n)
    n.path = []; n.speed = 0; n.st = 'chatted'; n.t = 7; n.talkWith = a
  }
  endNpcTalk(a) { const n = a.chatWith; a.chatWith = null; if (n && n.st === 'chatted') n.t = 0 }

  startSit(a, seat) {
    if (a.sitting) this.standUp(a)
    if (a.seatGo && a.seatGo.occ === a.id) a.seatGo.occ = null
    seat.occ = a.id                                         // reserved: villagers won't take it
    a.seatGo = seat
    this.setPath(a, seat.x, seat.z, !isFree(seat.x, seat.z), 0.3)
    sfx.pop()
  }

  cancelSeat(a) {
    if (a.seatGo && a.seatGo.occ === a.id) a.seatGo.occ = null
    a.seatGo = null; a.path = []; a.noClip = false; a.aborted = false
  }

  standUp(a) {
    a.sitting = false
    if (a.seat) { if (a.seat.occ === a.id) a.seat.occ = null; a.seat = null }
  }

  // third person: a shot with nobody under the crosshair just goes down range
  tpsMiss(p) {
    this.fireCd = FIRE_COOLDOWN; this.shotRecent = 1.2; this.shots++; this.spendAmmo(p)
    sfx.shot()
    const gy = groundHeight(p.x, p.z)
    p.yaw = Math.atan2(this.viewDir.x, this.viewDir.z)
    p.actor.ov.aimDir.copy(this.viewDir)
    p.actor.target.aim = 1; p.actor.hold('gun', 'gun')
    const muzzle = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.8, gy + 1.3, p.z + Math.cos(p.yaw) * 0.8)
    const end = this.camPos.clone().addScaledVector(this.viewDir, 45)
    this.fx.burst(muzzle.x, muzzle.y, muzzle.z, '#ffe9a0', 8, 2.2, 1.4)
    this.fx.shot(muzzle, end)
    this.netShotFx(p, end.x, end.y, end.z)
    this.shootNearby(p)
  }

  setHover(t) {
    if (t === this.hover) return
    if (this.hover) this.applyHighlight(this.hover, false)
    this.hover = t
    if (t) this.applyHighlight(t, true)
    this.hoverRing.visible = !!t
    this.refreshCursor()
  }

  applyHighlight(agent, on) {
    agent.actor.model.traverse((o) => {
      if (!o.isMesh) return
      if (on) {
        o.userData.origMat = o.userData.origMat || o.material
        let m = this.hlMats.get(o.userData.origMat.uuid)
        if (!m) { m = o.userData.origMat.clone(); m.emissive = new THREE.Color('#ff2a55'); this.hlMats.set(o.userData.origMat.uuid, m) }
        o.material = m
      } else if (o.userData.origMat) o.material = o.userData.origMat
    })
  }

  refreshCursor() {
    const h = this.human
    setCursor('default')
  }

  // quiet = changing it from the pause menu: don't grab the mouse yet (Resume does that)
  setView(v, quiet = false) {
    if (!this.human || this.demo || this.status === 'ended' || v === this.view) return
    this.view = v
    this.setHover(null)
    if (quiet) input.mode = v; else setViewMode(v)
    this.refreshCursor()
    this.cb.view?.(v)
    sfx.pop()
  }

  toggleView() { this.setView(this.view === 'fps' ? 'tps' : 'fps') }

  tpsFire(p, t) {
    this.fireCd = FIRE_COOLDOWN; this.shotRecent = 1.6; this.shots++; this.spendAmmo(p)
    const dx = t.x - p.x, dz = t.z - p.z
    p.yaw = Math.atan2(dx, dz)                                   // auto-aim: turn to face the target...
    p.actor.ov.aimDir.set(dx, -0.3, dz).normalize()
    p.actor.target.aim = 1; p.actor.hold('gun', 'gun')            // raise the pistol right now, even if this shot ends the round
    sfx.shot()
    const gy = groundHeight(p.x, p.z)
    const muzzle = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.8, gy + 1.3, p.z + Math.cos(p.yaw) * 0.8)
    this.fx.burst(muzzle.x, muzzle.y, muzzle.z, '#ffe9a0', 8, 2.2, 1.4)
    this.fx.shot(muzzle, new THREE.Vector3(t.x, groundHeight(t.x, t.z) + 1.0, t.z))
    this.netShotFx(p, t.x, groundHeight(t.x, t.z) + 1.0, t.z)
    this.shootNearby(p)
    this.resolveShot(p, t)                                       // ...and the shot always lands on who you picked
  }

  humanFire(p) {
    this.fireCd = FIRE_COOLDOWN; this.shotRecent = 1.6; this.shots++; this.spendAmmo(p)
    sfx.shot()
    const o = this.camPos, d = this.viewDir
    const muzzle = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.7, 1.35, p.z + Math.cos(p.yaw) * 0.7)
    if (this.viewmodel && this.view === 'fps') { this.viewmodel.kick(); this.camera?.updateMatrixWorld(true); this.viewmodel.flash.getWorldPosition(muzzle) }
    this.fx.burst(muzzle.x, muzzle.y, muzzle.z, '#ffe9a0', 8, 2.2, 1.4)
    let best = null, bt = 70
    for (const x of this.agents) {
      if (!this.shootable(p, x)) continue
      const dx = d.x, dz = d.z, a2 = dx * dx + dz * dz
      if (a2 < 1e-6) continue
      const ox = o.x - x.x, oz = o.z - x.z
      const b = 2 * (ox * dx + oz * dz), c = ox * ox + oz * oz - 0.55 * 0.55
      const disc = b * b - 4 * a2 * c
      if (disc < 0) continue
      const t = (-b - Math.sqrt(disc)) / (2 * a2)
      if (t < 0 || t > bt) continue
      const y = o.y + d.y * t
      if (y < -0.1 || y > 2.1) continue
      if (segmentBlocked(o.x, o.z, o.x + dx * t, o.z + dz * t)) continue
      bt = t; best = x
    }
    const end = best ? new THREE.Vector3(o.x + d.x * bt, o.y + d.y * bt, o.z + d.z * bt) : o.clone().addScaledVector(d, 40)
    this.fx.shot(muzzle, end)
    this.netShotFx(p, end.x, end.y, end.z)
    this.shootNearby(p)
    if (best) this.resolveShot(p, best)
    else this.fx.burst(end.x, Math.max(0.1, end.y), end.z, '#cfd6e6', 6, 2, 0.8)
  }

  // ------------------------------------------------------ suspicion -------
  waitingNearLoot(x) {
    if (x.speed > 0.4 || x.working) return false
    for (const l of this.loot) if (!l.taken && Math.hypot(l.x - x.x, l.z - x.z) < 3) return true
    return false
  }

  suspicionTick(dt) {
    if (this.mode === 'sanity') { this.heat = 0; return }
    let heat = 0
    for (const a of this.agents) a.heatAcc = 0
    for (const p of this.livePolice()) {
      if (p.human || !p.pb) continue
      for (const x of this.agents) {
        if (x === p || x.kind === 'police' || x.hidden || x.caught || (!x.alive)) continue
        const vis = this.canSee(p, x, VIEW_RANGE, BOT_FOV_HALF)
        let rate = vis ? -0.1 : -0.25, why = ''
        if (vis) {
          if (x.sprinting) { rate += x.kind === 'npc' ? 0.25 : 0.75; why = 'sprint' }
          if (x.stealing) { rate += x.kind === 'npc' ? 0.3 : 2; why = 'steal' }
          if (x.emoting || x.sitting) rate -= 0.3
          if (x.pc) rate -= 0.15                                // a basket or a broom makes you look like one of the busy villagers
          if (this.waitingNearLoot(x)) { rate += x.kind === 'npc' ? 0.06 : 0.45; why = why || 'loiter' }
        }
        const v = Math.max(0, Math.min(1.4, (p.susp.get(x.id) || 0) + rate * dt))
        if (v > 0) p.susp.set(x.id, v); else p.susp.delete(x.id)
        if (x.kind === 'thief') x.heatAcc = Math.max(x.heatAcc || 0, Math.min(1, v))
        if (v >= 1 && p.cooldown <= 0 && p.pb.mode !== 'aim') {
          p.pb.mode = 'aim'; p.aimTarget = x; p.aimT = 0.95; p.path = []; p.aimWhy = why || 'decay'
          if (x.human) sfx.gasp(); else if (x.net === 'human' && x.owner) this.net.send(x.owner, { t: 'gasp' })
        }
      }
    }
    heat = this.human?.human && this.human.kind === 'thief' ? Math.min(1, this.human.heatAcc || 0) : 0
    this.heat += (heat - this.heat) * 0.5
    this.netHeat()                                            // online: tell every remote thief how hot it is
  }

  witnessTick() {
    if (this.mode !== 'steal' || !this.settings.instant) return   // (Steal Mode only; and the stealing motion alone proves nothing, villagers do it too: only the strict "red-handed" rule uses it)
    const cops = this.livePolice()
    for (const t of this.agents) {
      if (t.kind !== 'thief' || t.caught || !t.stealing || t.hidden) continue
      for (const p of cops) {
        if (p.hidden || !this.canSee(p, t, SPOT_RANGE, p.human ? HUMAN_FOV_HALF : BOT_FOV_HALF)) continue
        if (this.settings.instant) { this.catchThief(t, p, 'witness'); break }
        else if (t.spotted <= 0) {
          this.netEmit({ k: 'spot', s: t.id })
          this.applySpot(t)
          if (!p.human && p.pb) p.susp.set(t.id, 1.2)
        }
      }
    }
  }

  // -------------------------------------------------------- per frame ----
  update(dt) {
    dt = Math.min(dt, 0.05)
    if (this.paused) return
    if (this.cine) {                                           // slow motion: the world runs at a fraction of the speed, the show at full speed
      if (this.status === 'ended' && this.cine.phase !== 'hold' && !this.cine.remote) this.endCine()
      else { const rdt = dt; this.updateCine(rdt); dt *= this.cine.scale }
    }
    this.time += dt
    // intro
    if (this.status === 'intro') {
      this.introT -= dt
      const n = Math.ceil(this.introT)
      if (n !== this._lastN && n <= 3 && n > 0) { sfx.beep(); this._lastN = n }
      if (this.introT <= 0) { this.status = 'playing'; sfx.go(); this.cb.go?.() }
    }
    const playing = this.status === 'playing'
    if (playing) {
      this.timeLeft -= dt
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.timeUp() }
    }
    if (this.status === 'ended') this.endT += dt

    if (playing && this.human && !this.spectating && consume('KeyV')) this.toggleView()
    this.updateHover()
    this.updateSeat()
    this.updateChatTarget()
    this.updateDoors(dt)

    // ---- agents
    const live = this.status === 'playing' || this.status === 'demo' || this.status === 'ended'        // (villagers and bots stand still through the intro)
    if (this.net) this.netFrame(dt)
    for (const a of this.agents) {
      if (!a.alive || a.caught) { a.speed = 0; continue }
      if (a.human) { if (this.status === 'intro' || this.status === 'playing') this.humanUpdate(a, dt); continue }
      if (a.remote) { if (live) this.remoteStep(a, dt); continue }          // other players and the host's bots: placed from the network
      if (!live) continue
      if (a.kind === 'npc') { if (this.hunt) this.herdThink(a, dt); else this.civilThink(a, dt) }
      else if (a.kind === 'thief') this.thiefBotThink(a, dt)
      else this.policeBotThink(a, dt)
    }

    // ---- jam watchdog: a bot that wants to walk but hasn't got anywhere for a few seconds is stuck in a crowd (or in scenery)
    if (live) for (const a of this.agents) {
      if (a.human || a.remote || a.hidden || !a.alive || a.caught) continue
      if (a.passT > 0) a.passT -= dt
      const w = a.wd || (a.wd = { t: 0, x: a.x, z: a.z, fail: 0 })
      w.t += dt
      if (w.t < 3.5) continue
      const moved = Math.hypot(a.x - w.x, a.z - w.z), wants = a.path && a.path.length > 0 && !a.working && !a.sitting && !a.stealing && !a.noClip
      if (wants && moved < 0.5) {
        w.fail++
        if (w.fail === 1) { a.passT = 3.5; a.stuck = 0 }                 // first: walk through everyone for a few seconds
        else {                                                            // still stuck: step out to open ground away from the crowd and pick a new errand
          const p = this.openSpotNear(a)
          a.x = p.x; a.z = p.z; a.path = []; a.speed = 0; a.aborted = true; a.passT = 1; w.fail = 0
        }
      } else w.fail = 0
      w.t = 0; w.x = a.x; w.z = a.z
    }

    // ---- separation: only walkers push each other; people standing at a chore are never shoved
    const n = this.agents.length
    for (let i = 0; i < n; i++) {
      const a = this.agents[i]; if (a.hidden || a.noClip) continue
      const am = a.speed > 0.2 || a.human
      for (let j = i + 1; j < n; j++) {
        const b = this.agents[j]; if (b.hidden || b.noClip) continue
        if (a.passT > 0 || b.passT > 0) continue                       // (jammed in a crowd: ghost through the others for a moment)
        const bm = b.speed > 0.2 || b.human
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz
        if (!am && !bm) {                                              // two villagers standing on the very same spot: ease them apart
          if (d2 < 0.12 && !a.working && !b.working && !a.sitting && !b.sitting && !a.human && !b.human && !a.remote && !b.remote && !a.stealing && !b.stealing) {
            const d = Math.sqrt(Math.max(d2, 1e-4)), ux = d2 > 1e-6 ? dx / d : Math.cos(i + j), uz = d2 > 1e-6 ? dz / d : Math.sin(i + j)
            a.x -= ux * 0.02; a.z -= uz * 0.02; b.x += ux * 0.02; b.z += uz * 0.02
          }
          continue
        }
        if (d2 > 0.45 || d2 < 1e-6) continue
        const d = Math.sqrt(d2), push = 0.68 - d
        const wa = am && !a.remote ? 1 : 0, wb = bm && !b.remote ? 1 : 0, sum = wa + wb
        if (sum === 0) continue
        a.x -= (dx / d) * push * (wa / sum); a.z -= (dz / d) * push * (wa / sum)
        b.x += (dx / d) * push * (wb / sum); b.z += (dz / d) * push * (wb / sum)
      }
    }
    // separation can nudge people into scenery, so keep everyone out of it
    for (const a of this.agents) if (!a.hidden && !a.noClip && !a.remote && a.speed > 0.2) resolve(a)

    // ---- rules
    if (!this.net || this.isAuth) RULES.susTick(this, dt)
    RULES.rulesTick(this, dt)
    if (this.inspCd > 0) this.inspCd -= dt
    if (this.hunt && this.herds.length) this.updateHerds(dt)
    if (playing && this.isAuth) {
      this.witnessT -= dt; if (this.witnessT <= 0) { this.witnessT = 0.12; this.witnessTick() }
      this.suspTickT -= dt; if (this.suspTickT <= 0) { this.suspTickT = 0.3; this.suspicionTick(0.3) }
    }
    if (this.taskCd > 0) this.taskCd -= dt
    if (this.morphQ && (this.morphQ.t -= dt) <= 0) { const q = this.morphQ; this.morphQ = null; this.morphGhosts(q.on) }
    this.dark += ((this.mode === 'sanity' && this.ghostT > 0 ? 1 : 0) - this.dark) * Math.min(1, dt * 1.5)
    if (this.hurtT > 0) this.hurtT -= dt
    for (const t of this.agents) { if (t.spotted > 0) t.spotted -= dt; if (t.slowT > 0) t.slowT -= dt; if (t.blindT > 0) t.blindT -= dt; if (t.hitT > 0) t.hitT -= dt; if (this.mode === 'sanity' && t.kind === 'police' && t.alive && (t.hp ?? 100) < 100 && this.time - (t.lastHit ?? -99) > 2.5) t.hp = Math.min(100, t.hp + 9 * dt); if (t.fallAt && this.time >= t.fallAt) { t.fallAt = 0; t.actor.target.fall = 1 } }
    if (this.mode === 'sanity' && !this.demo) { if (this.isAuth) { if (playing) this.sanityTick(dt) } else if (this.ghostT > 0) this.ghostT = Math.max(0, this.ghostT - dt) }
    for (let i = this.alerts.length - 1; i >= 0; i--) {
      const al = this.alerts[i]; al.t -= dt
      al.mesh.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(this.time * 3))
      al.mesh.visible = this.human?.kind === 'police'
      if (al.t <= 0) { this.alertGroup.remove(al.mesh); this.alerts.splice(i, 1) }
    }

    // ---- apply to actors
    for (const a of this.agents) this.applyActor(a, dt)
    this.updateLoot(dt)
    this.updateGates(dt)
    this.updateHides(dt)
    this.updateBlood(dt)
    this.updateMarkers(dt)
    this.updateGhostGlow()
    if (this.reveal) this.updateReveal(dt)
    this.fx.update(dt)
    this.updateCamera(dt)
    this.netTick(dt)
    this.hudT -= dt
    if (this.hudT <= 0) { this.hudT = 0.1; this.cb.hud?.(this.hudState()) }
  }

  // ---- skills (the thieves'; in Sanity Mode the citizen's) ---------------------------------
  skillKind() { return this.mode === 'sanity' ? 'police' : this.hunt ? 'none' : 'thief' }
  // Flashbang: every guard within range with a clear line to the thief goes blind for a few seconds. Everybody runs this from the same event.
  useFlash(a) {
    if (!a.human || this.mode === 'killer' || this.status !== 'playing') return
    if (!(a.flash > 0)) { this.toast(this.mode === 'killer' ? 'No flashbangs in this mode' : 'No flashbangs left!', 'bad', 'warningCircle'); return }
    a.flash--
    this.net?.bcast({ t: 'flash', s: a.id })
    this.applyFlash(a)
  }
  applyFlash(a) {
    this.fx.burst(a.x, 1.4, a.z, '#ffffff', 26, 5, 1.6); this.fx.ring(a.x, a.z, '#ffffff', 9, 0.8)
    sfx.flash()
    let hit = 0
    const sanity = this.mode === 'sanity'                       // (Sanity Mode: the citizen blinds the ghosts)
    const targets = sanity ? this.agents.filter((x) => x.kind === 'thief' && x.alive && !x.caught) : this.livePolice()
    const foe = sanity ? 'ghosts' : 'police', foes = sanity ? 'ghost' : 'guard'
    for (const p of targets) {
      if (p.hidden || dist(p, a) > FLASH_RANGE || segmentBlocked(a.x, a.z, p.x, p.z)) continue
      p.blindT = FLASH_TIME; hit++
      if (p.pb?.mode === 'aim') { p.pb.mode = 'choose'; p.actor.target.aim = 0; p.actor.hold('gun', null) }
    }
    const me = this.me || this.human
    const who = a.human || a === this.me ? 'You' : a.name
    if (me && me !== a && me.kind !== a.kind) { if (me.blindT > 0) this.announce('Flashbang!', 'You are blinded for a few seconds', 'bad', 'warningCircle'); else if (dist(me, a) < 40) this.announce('Flashbang!', `${who} blinded the ${foe}`, 'bad', 'warningCircle') }
    else if (me === a) this.announce('Flashbang!', hit ? `${hit} ${hit === 1 ? foes : foes + 's'} blinded — ${sanity ? 'get to the tasks' : 'run'}!` : `No ${foes} was close enough`, hit ? 'good' : 'bad', 'warningCircle')
  }

  // Switch look: the thief takes the appearance of another villager (the guards lose track of them)
  useSwap(a) {
    if (!a.human || this.status !== 'playing') return
    if (!(a.swap > 0)) { this.toast('No look swaps left!', 'bad', 'warningCircle'); return }
    const pool = this.civ.filter((s) => s !== a.slug)
    if (!pool.length) return
    a.swap--
    const slug = pool[Math.floor(Math.random() * pool.length)]
    this.net?.bcast({ t: 'skin', s: a.id, slug })
    this.reskin(a, slug)
    this.toast(`You look like someone else now! (${a.swap} swap${a.swap === 1 ? '' : 's'} left)`, 'good', 'tickV2')
  }
  reskin(a, slug) {
    if (!ALL_VILLAGERS.includes(slug) || slug === a.slug) return
    this.swapActor(a, new Actor(slug, { scale: a.baseScale ?? a.actor.scale }))
    a.slug = slug
    this.fx.burst(a.x, 1.0, a.z, '#d9d2ff', 18, 2.6, 1.2)
    a.spotted = 0
    for (const p of this.livePolice()) p.susp?.delete(a.id)            // the guards lose track of them
  }

  // put a different body on a character (the pose, position and carried things carry over)
  swapActor(a, na) {
    const old = a.actor
    Object.assign(na.ov, old.ov); Object.assign(na.target, old.target)
    na.seatH = old.seatH; na.frozen = old.frozen
    for (const [slot, pr] of Object.entries(old.props)) na.hold(slot, pr.kind)
    if (old.curName) na.play(old.curName, 0)
    na.root.visible = old.root.visible
    na.root.position.copy(old.root.position); na.root.rotation.y = old.root.rotation.y
    this.agentsGroup.remove(old.root); old.dispose()
    this.agentsGroup.add(na.root)
    if (this.hover === a) this.setHover(null)
    if (a.glow) { a.glow = false; if (a.aura) { this.agentsGroup.remove(a.aura); a.aura.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }); a.aura = a.auraMesh = null } }
    a.actor = na
  }

  // ---- Sanity Mode: ghost time turns the ghosts into the bone crawler monster (and back, as somebody else), behind a thunder flash ----
  thunder() { this.cb.thunder?.(); sfx.thunder() }
  morphGhosts(on) {
    for (const a of this.agents) {
      if (a.kind !== 'thief') continue
      if (on) {
        if (!assets.monster || a.slug === 'monster') continue
        a.formSlug = a.slug
        this.swapActor(a, new MonsterActor({ scale: MONSTER_SCALE }))
        a.slug = 'monster'
        this.fx.burst(a.x, 1.0, a.z, '#ff3030', 22, 3.2, 1.4)
      } else if (a.slug === 'monster') {
        const pool = this.civ.filter((s) => s !== a.formSlug)                 // back to a normal villager - but not the one they were before
        const list = pool.length ? pool : this.civ
        const slug = list[(a.id * 7 + this.ghostCycles * 13) % list.length]
        this.swapActor(a, new Actor(slug, { scale: a.baseScale ?? 1 }))
        a.slug = slug; a.formSlug = null; a.spotted = 0
        this.fx.burst(a.x, 1.0, a.z, '#d9d2ff', 18, 2.6, 1.2)
        for (const p of this.livePolice()) p.susp?.delete(a.id)
      }
    }
  }

  // what a player carries (a basket in the left hand, a broom in the right; the pistol or bow takes the right hand when it is raised)
  applyCarry(a) {
    const act = a.actor, c = a.pc || ''
    act.hold('carry', c === 'basket' ? 'basket' : null)
    act.hold('tool', c === 'broom' && !act.props.gun ? 'broom' : null)
  }

  applyActor(a, dt) {
    const act = a.actor
    if (a.hidden) return
    if (a.human || a.net === 'human') this.applyCarry(a)
    // pick the base animation
    let name = a.idleAnim, ts = 1
    let form = 1
    if (a.hitT > 0) { name = 'Hit_Head'; ts = 0.8; act.target.lean = -0.45 * Math.min(1, a.hitT / 0.35); a.hitLean = true }      // just hit: flinch and arch back (also while falling)
    else if (a.hitLean) { a.hitLean = false; act.target.lean = 0 }
    else if (!a.alive || a.caught) { name = a.caught ? 'Idle' : 'Idle' }
    else if (a.emoting) name = 'Talk'
    else if (a.speed > 0.2) { if (a.speed > 3.2 || (form > 1.15 && a.speed > 1.6)) { name = 'Run'; ts = Math.max(0.7, a.speed / (4.4 * form)) } else { name = 'Walk'; ts = Math.max(0.6, a.speed / (1.65 * form)) } }
    else if (a.workAnim) name = a.workAnim
    else if (a.stealing || (a.kind === 'thief' && a.tb?.mode === 'steal')) name = 'Idle'
    if (!a.alive && a.actor.ov.fall > 0.9) act.frozen = true
    if (this.hunt && a.slug === 'deer') act.target.head = (a.grazing || a.emoting) ? 1 : 0           // (head down to graze)
    act.play(name, 0.25, ts)
    act.root.position.set(a.x, groundHeight(a.x, a.z) + 0.045, a.z)
    act.root.rotation.y = a.yaw
    act.update(dt, this.time)
  }

  updateLoot(dt) {
    const san = this.mode === 'sanity'
    for (const l of this.loot) {
      if (l.taken && !san) continue
      l.bob += dt
      l.item.position.y = 0.025 + (Math.sin(l.bob * 2.2) * 0.5 + 0.5) * 0.04
      l.item.rotation.y += dt * (l.taken ? 0.25 : 0.9)
      const m = l.marker
      if (san) {                                                   // tasks: yellow while they are waiting, green once finished (a ghost can spoil those)
        if (l.shown !== l.taken) {
          l.shown = l.taken
          m.ring.material = l.taken ? mat('#7be07b', { emissive: '#3ddc6a', emissiveIntensity: 1.1, transparent: true, opacity: 0.85 }) : mat('#ffe27a', { emissive: '#ffcf3f', emissiveIntensity: 1.1, transparent: true, opacity: 0.85 })
          m.sparks.forEach((sp) => { sp.visible = !l.taken })
        }
        m.group.visible = true
      } else m.group.visible = !(this.human?.kind === 'police' && this.status !== 'ended')       // the guards do not get the treasure's glow
      m.ring.scale.setScalar(1 + Math.sin(l.bob * 3) * 0.07)
      m.sparks.forEach((s, i) => {
        const a = l.bob * 1.6 + (i * Math.PI * 2) / 3
        s.position.set(Math.cos(a) * 0.5, 0.35 + Math.sin(l.bob * 2 + i) * 0.2 + 0.4, Math.sin(a) * 0.5)
        s.rotation.y += dt * 3
      })
    }
  }

  // Sanity Mode, the citizen's point of view: every ghost body blinks and glows red, so you can see them and keep away
  updateGhostGlow() {
    const on = this.mode === 'sanity' && this.ghostT > 0 && this.human?.kind === 'police' && !this.reveal && !this.demo        // (the ghosts only show themselves once the sanity bar is full)
    const blink = 0.5 + 0.5 * Math.sin(this.time * 7.5)
    const strong = Math.pow(blink, 1.4)
    for (const a of this.agents) {
      if (a.kind !== 'thief') continue
      const show = on && a.alive && !a.caught && !a.hidden && this.status !== 'intro'
      if (show && !a.glow) {
        a.glow = true
        a.actor.model.traverse((o) => {
          if (!o.isMesh) return
          o.userData.origMat = o.userData.origMat || o.material
          let m = this.ghostMats.get(o.userData.origMat.uuid)
          if (!m) { m = o.userData.origMat.clone(); m.emissive = new THREE.Color('#ff1414'); this.ghostMats.set(o.userData.origMat.uuid, m) }
          o.material = m
        })
        const aura = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 2.3, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ff2020', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
        aura.position.y = 1.15
        a.aura = new THREE.Group(); a.aura.add(aura); a.auraMesh = aura
        this.agentsGroup.add(a.aura)
      } else if (!show && a.glow) {
        a.glow = false
        if (!this.reveal) a.actor.model.traverse((o) => { if (o.isMesh && o.userData.origMat) o.material = o.userData.origMat })
        if (a.aura) { this.agentsGroup.remove(a.aura); a.aura.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }); a.aura = a.auraMesh = null }
      }
      if (a.glow && a.aura) {
        a.aura.position.set(a.x, groundHeight(a.x, a.z), a.z)
        a.auraMesh.material.opacity = 0.1 + 0.4 * strong
      }
    }
    for (const m of this.ghostMats.values()) m.emissiveIntensity = 0.1 + 1.5 * strong
  }

  updateMarkers(dt) {
    const h = this.human
    for (const a of this.agents) {
      let want = null
      if (h && a.alive && !a.caught && !a.hidden) {
        if (a === h && !this.spectating) want = this.view === 'fps' && this.status === 'playing' ? null : '#ffd23f'
        else if (this.mode === 'sanity' && a.kind === 'thief' && h.kind === 'police') want = this.ghostT > 0 ? '#ff2d2d' : null
        else if (this.inspMarks.get(a.id)?.until > this.time && h.kind === 'police') want = this.inspMarks.get(a.id).res ? '#ff9f1a' : '#8fe39b'
        else if (this.mode === 'sanity' && this.ghostT > 0 && a.kind === 'thief') want = '#c9a0ff'
        else if (a.kind === h.kind && a.kind !== 'npc' && this.mode !== 'killer') want = a.kind === 'thief' ? '#ff6fa5' : '#5fa8ff'
        else if (a.spotted > 0 && h.kind === 'police') want = '#ff3355'
        else if (a.kind === 'police' && h.kind === 'thief' && this.mode !== 'sanity') want = '#ff2d2d'          // thieves can always see where the guards are (Sanity Mode: the ghosts have to work out who the citizen is)
      }
      if (want && !a.marker) { a.marker = makeMarker(want); a.marker.userData.color = want; this.agentsGroup.add(a.marker) }
      if (a.marker) {
        if (!want) { a.marker.visible = false }
        else {
          if (a.marker.userData.color !== want) { a.marker.userData.color = want; a.marker.children[0].material = mat(want, { emissive: want, emissiveIntensity: 0.7 }) }
          a.marker.visible = true
          a.marker.position.set(a.x, groundHeight(a.x, a.z) + 2.55 + Math.sin(this.time * 3 + a.id) * 0.1 - a.actor.ov.sit * 0.3, a.z)
          a.marker.rotation.y += dt * 2
        }
      }
    }
  }

  // ----------------------------------------------------------- camera -----
  updateCamera(dt) {
    const c = this.cam
    if (this.cine) return this.updateCineCam()
    if (this.status === 'demo' || !this.human) {
      c.orbit += dt * 0.06
      const r = 58, h = 26
      c.pos.set(Math.sin(c.orbit) * r, h + Math.sin(c.orbit * 2) * 3, Math.cos(c.orbit) * r)
      c.look.set(0, 3, 0); c.fov = 50
      return
    }
    if (this.spectating && this.gm === 'free') return this.updateGhostCam(dt)
    const h = this.human
    const police = h.kind === 'police'
    const fpsOn = this.view === 'fps' && this.status === 'playing'
    const active = this.status === 'playing' || this.status === 'intro' || this.status === 'ended'
    if (h.hideIn && this.status === 'playing') return this.hideCamera(h, dt)
    // ---- look input
    if (this.view === 'fps') {
      const sens = 0.0022 * (1 - this.zoom * 0.45)
      if (active) { c.yaw -= input.dx * sens; c.pitchF = clamp(c.pitchF + input.dy * sens, -1.45, 1.45) }
    } else if (active) {                     // third person: right-drag, left/right arrows and the wheel
      const manual = input.dx !== 0 || input.dy !== 0 || input.keys.has('ArrowLeft') || input.keys.has('ArrowRight')
      this.camIdle = manual ? 1.2 : Math.max(0, this.camIdle - dt)
      c.yaw -= input.dx * 0.0024
      const pr = world.cfg.cam.pitchRange || [-0.25, 1.15]
      c.pitchT = clamp(c.pitchT + input.dy * 0.0024, pr[0], pr[1])
      if (this.status === 'playing') {
        c.yaw += ((input.keys.has('ArrowLeft') ? 1 : 0) - (input.keys.has('ArrowRight') ? 1 : 0)) * 1.9 * dt
        const dr = world.cfg.cam.distRange || [3.2, 16]
        c.dist0 = clamp(c.dist0 + input.wheel * 0.006, dr[0], dr[1])
        // auto-follow: ease the camera round behind the way the character is facing (paused while you're steering it yourself)
        if (this.camFollow && this.camIdle <= 0 && this._follow > 0 && h.alive && !h.caught) c.yaw += wrap(h.yaw - c.yaw) * Math.min(1, dt * 0.9 * this._follow)
      }
    }
    // a shot went off nearby: you turn to look at whoever fired, like everybody around you (grab the mouse or the screen to take the view back)
    const L = this.lookAt
    if (L) {
      if (!active || Math.abs(input.dx) > 30 || h.stealing || this.puzzleOpen) this.lookAt = null
      else {
        const want = Math.atan2(L.x - h.x, L.z - h.z)
        c.yaw += wrap(want - c.yaw) * Math.min(1, dt * 9)
        if (!h.sitting && h.speed < 0.4) h.yaw = turnToward(h.yaw, want, 9 * dt)
        if (this.view === 'fps') h.bodyYaw = turnToward(h.bodyYaw ?? h.yaw, want, 9 * dt)
        if ((L.t -= dt) <= 0) this.lookAt = null
      }
    }
    input.dx = input.dy = input.wheel = 0
    // aim down sights (first person, right mouse button)
    if (this.status === 'playing') this.zoom += ((this.scoped && input.locked ? 1 : 0) - this.zoom) * Math.min(1, dt * 9)      // right mouse: zoom / aim down sights
    else this.zoom *= 0.9
    h.actor.root.visible = !fpsOn && !h.hidden

    if (fpsOn) {
      const bob = Math.sin(this.time * (6 + h.speed)) * 0.022 * Math.min(1, h.speed / 3)
      const cp = Math.cos(c.pitchF), sp = Math.sin(c.pitchF)
      this.viewDir.set(Math.sin(c.yaw) * cp, -sp, Math.cos(c.yaw) * cp)
      const sitDrop = h.actor.ov.sit * Math.max(0, Math.min(0.85, h.actor.pelvisH - 0.1 - h.actor.seatH))
      const eyeWant = h.slug === 'deer' ? (h.emoting ? 0.8 : 1.35) : 1.62                        // (a deer sees the world from a deer's height, and ducks its head to graze)
      this.eyeY = (this.eyeY ?? eyeWant) + (eyeWant - (this.eyeY ?? eyeWant)) * 0.18
      this.camPos.set(h.x, groundHeight(h.x, h.z) + this.eyeY + bob - sitDrop, h.z)
      c.pos.copy(this.camPos); c.look.copy(this.camPos).add(this.viewDir)
      c.fov = 76 - this.zoom * 26 - this.dark * 18
      return
    }

    let yaw = c.yaw, pitch = c.pitchT, dist = c.dist0 - this.zoom * 2.4, fov = 62 - this.zoom * 12 - this.dark * 15                // (ghost time: tunnel vision)
    const indoors = this.insideIdx >= 0 && !world.cfg.cam.noIndoor
    if (indoors) { pitch = Math.max(pitch, 1.0); dist = Math.min(dist, 8) }
    let shoulder = world.cfg.cam.shoulder ?? 0.5            // (the camera looks a little to the character's right, so the character sits just left of centre)
    let tx = h.x, tz = h.z, ty = 1.45 + (h.actor.ov.sit * -0.3)
    if (this.status === 'intro') {
      const k = Math.max(0, Math.min(1, this.introT / 3.6))
      const e = k * k
      yaw += e * 2.2; pitch = pitch + e * 0.5; dist += e * 26; fov = 58
    } else if (this.status === 'ended') {
      const k = Math.min(1, this.endT / 2)
      dist += k * 4; shoulder *= 1 - k
      if (this.camIdle <= 0) c.yaw += dt * 0.12                  // slow turn until you take over with right-drag
    }
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    const rx = -fz, rz = fx
    tx += rx * shoulder; tz += rz * shoulder
    const cp = Math.cos(pitch)
    if (world.cfg.walkable) {
      // Dungeon: a normal chase camera behind the character, kept inside the hall so the outside of the walls never shows
      let d = dist
      for (let i = 0; i < 12; i++) {
        const px = tx - fx * cp * d, pz = tz - fz * cp * d
        if (world.cfg.walkable(px, pz) && world.cfg.walkable(px - fx * 0.6, pz - fz * 0.6)) break
        d *= 0.82
      }
      d = Math.max(d, 1.6)
      this.camPos.set(tx - fx * cp * d, ty + Math.sin(pitch) * d, tz - fz * cp * d)
    } else {
      // camera collision (2D)
      let d = dist
      for (let i = 0; i < 6; i++) {
        const px = tx - fx * cp * d, pz = tz - fz * cp * d
        if (indoors && ty + Math.sin(pitch) * d > 3.9) break                       // above the (hidden) roof: nothing in the way
        if (!segmentBlocked(h.x, h.z, px - fx * 0.5, pz - fz * 0.5)) break
        d *= 0.82
      }
      d = Math.max(d, 1.6)
      this.camPos.set(tx - fx * cp * d, ty + Math.sin(pitch) * d, tz - fz * cp * d)
    }
    this.camPos.y = Math.max(0.5, this.camPos.y)
    c.pos.copy(this.camPos)
    c.look.set(tx, ty, tz)
    c.fov = fov
    this.viewDir.copy(c.look).sub(c.pos).normalize()
  }

  applyCamera(camera, dt = 0.016) {
    this.camera = camera
    camera.position.copy(this.cam.pos)
    camera.lookAt(this.cam.look)
    if (this.shake > 0) {                                           // hit: the picture rattles for a moment
      const k = this.shake * this.shake * 0.16
      camera.position.x += (Math.random() - 0.5) * k; camera.position.y += (Math.random() - 0.5) * k * 0.7; camera.position.z += (Math.random() - 0.5) * k
      camera.rotateZ((Math.random() - 0.5) * k * 0.18)
      this.shake = Math.max(0, this.shake - dt * 2.6)
    }
    if (camera.fov !== this.cam.fov) { camera.fov = this.cam.fov; camera.updateProjectionMatrix() }
    camera.updateMatrixWorld()
    const vm = this.viewmodel
    if (vm) {
      if (vm.group.parent !== camera) camera.add(vm.group)
      const h = this.human
      vm.update(dt, { speed: h.speed, ads: this.zoom, visible: this.view === 'fps' && this.status === 'playing' && h.alive && !this.paused && !h.emoting && !h.sitting && this.canKill(h) })
    }
    const hd = this.hands
    if (hd) {
      if (hd.group.parent !== camera) camera.add(hd.group)
      const h = this.human
      hd.update(dt, { mode: h.emoting ? 'talk' : h.stealing ? 'steal' : 'none', visible: this.view === 'fps' && this.status === 'playing' && h.alive && !this.paused && h.slug !== 'deer' })       // (a deer has no hands)
    }
  }

  // ----------------------------------------------- villagers talking in pairs ----
  // Two villagers walk up to each other, face each other and take turns talking — so a player who chats isn't the only one.
  tryPair(a) {
    if (a.kind !== 'npc' || a.partner) return false
    const cands = this.agents.filter((b) => b !== a && b.kind === 'npc' && !b.partner && !b.hidden && b.alive && ['go', 'wait', 'choose'].includes(b.st) && dist(a, b) > 3 && dist(a, b) < 26)
    if (!cands.length) return false
    cands.sort((p, q) => dist(a, p) - dist(a, q))
    const b = cands[Math.floor(Math.random() * Math.min(3, cands.length))]
    let mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
    if (!isFree(mx, mz)) { const q = nearestFreePoint(mx, mz); mx = q.x; mz = q.z }
    const dx = b.x - a.x, dz = b.z - a.z, dl = Math.hypot(dx, dz) || 1
    const nx = -dz / dl, nz = dx / dl
    const spot = (s) => { const x = mx + nx * 0.7 * s, z = mz + nz * 0.7 * s; return isFree(x, z) ? { x, z } : nearestFreePoint(x, z) }
    const pa = spot(1), pb = spot(-1)
    const t = rand(8, 15)
    for (const [x, pos, other, talking] of [[a, pa, b, true], [b, pb, a, false]]) {
      this.clearPose(x); this.releasePost(x)
      this.setPath(x, pos.x, pos.z, false, 0.35)
      x.st = 'meetgo'; x.partner = other; x.meetT = t; x.talking = talking; x.talkSwap = rand(2, 3.5); x.aborted = false
    }
    return true
  }

  endMeet(a) {
    this.clearPose(a)
    a.partner = null; a.talking = false
    a.st = 'choose'; a.t = 0
  }

  // ------------------------------------------------- game-over reveal -------
  // Whoever wins, show everybody where the thieves were: pink glow, a beam of light, a ring and a name tag.
  revealThieves() {
    if (this.demo || this.reveal || this.mode === 'killer') return
    this.reveal = []
    const names = []
    for (const a of this.agents) {
      if (a.kind !== 'thief') continue
      a.hidden = false; a.actor.root.visible = true
      names.push(a.human ? 'you' : a.name)
      a.actor.model.traverse((o) => {
        if (!o.isMesh) return
        o.userData.origMat = o.userData.origMat || o.material
        let m = this.revealMats.get(o.userData.origMat.uuid)
        if (!m) { m = o.userData.origMat.clone(); m.emissive = new THREE.Color('#ff2fa0'); m.emissiveIntensity = 0.8; this.revealMats.set(o.userData.origMat.uuid, m) }
        o.material = m
      })
      const g = new THREE.Group()
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 16, 14, 1, true), new THREE.MeshBasicMaterial({ color: '#ff4fb8', transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
      beam.position.y = 8; g.add(beam)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 28), new THREE.MeshBasicMaterial({ color: '#ff7ac8' }))
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; g.add(ring)
      const cv = document.createElement('canvas'); cv.width = 400; cv.height = 90
      const cx = cv.getContext('2d'), label = a.human ? 'YOU ARE THE THIEF' : 'THIEF · ' + a.name
      cx.fillStyle = '#ff2fa0'; cx.strokeStyle = '#3a2542'; cx.lineWidth = 8
      cx.beginPath(); cx.roundRect(8, 8, 384, 74, 34); cx.fill(); cx.stroke()
      cx.fillStyle = '#fff'; cx.font = '700 32px Fredoka, system-ui, sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'
      cx.lineWidth = 6; cx.strokeStyle = '#7a1a5a'; cx.strokeText(label, 200, 47); cx.fillText(label, 200, 47)
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }))
      tag.scale.set(4.4, 1.0, 1); tag.position.y = 3.6; tag.renderOrder = 999; g.add(tag)
      this.root.add(g)
      this.reveal.push({ a, g, ring, tag, beam })
    }
    this.toast(names.length === 1 ? `The thief was ${names[0]}!` : `The thieves were ${names.join(' & ')}!`, 'good', 'warningCircle')
  }

  updateReveal(dt) {
    const pulse = 0.6 + 0.4 * Math.sin(this.time * 8)
    for (const m of this.revealMats.values()) m.emissiveIntensity = 0.45 + 0.55 * pulse
    for (const r of this.reveal) {
      r.g.position.set(r.a.x, groundHeight(r.a.x, r.a.z), r.a.z)
      r.ring.scale.setScalar(1 + 0.18 * Math.sin(this.time * 6)); r.ring.rotation.z += dt
      r.beam.material.opacity = 0.22 + 0.16 * pulse
      r.tag.position.y = 3.6 + 0.12 * Math.sin(this.time * 4 + r.a.id)
      if (this.camera) { const f = Math.max(0.45, Math.min(2.4, this.camera.position.distanceTo(r.g.position) / 20)); r.tag.scale.set(4.4 * f, 1.0 * f, 1) }   // constant size on screen
    }
  }

  // -------------------------------------------------------------- HUD -----
  hudState() {
    const h = this.human
    const policeLeft = this.livePolice().length
    return {
      status: this.status,
      introT: Math.max(0, this.introT),
      timeLeft: this.timeLeft,
      stolen: this.stolen,
      target: this.target,
      role: (this.spectating && this.me ? this.me : h)?.kind || null,
      mode: this.mode, sanity: this.sanity, ghostT: this.ghostT,
      cine: this.cine ? { who: this.cine.name, victim: this.cine.victim, phase: this.cine.phase, kind: this.cine.kind, you: !!this.cine.target.human } : null,
      alive: this.mode === 'killer' ? this.freeThieves().length : 0,
      canKill: !!h && this.canKill(h),
      monster: !!h && !this.spectating && this.isMonster(h),
      scoped: this.scoped,
      ghostView: this.spectating ? this.gm : null,
      players: this.net ? this.netPlayers() : null,
      team: this.mode === 'killer' || !h ? null : this.agents.filter((a) => a.kind === h.kind && a.kind !== 'npc').map((a) => ({ id: a.id, name: a.human || a === this.me ? 'You' : a.name, out: !!(a.caught || !a.alive) })),
      rules: this.rules, stamina: h?.stamina ?? 100, tired: !!h?.tired,
      bag: (h?.bag || []).slice(-10).map((b) => ({ kind: b.kind, value: this.rules === 'sod' ? 0 : b.value })),
      sod: this.rules === 'sod' ? { next: Math.max(0, this.elimT), every: this.elimEvery, alive: this.freeThieves().length } : null,
      hunt: this.hunt ? { ammo: this.livePolice().filter((x) => x.human || x.net === 'human').reduce((n, x) => n + (x.ammo ?? 0), 0) || (h?.ammo ?? 0), deer: this.freeThieves().length } : null,
      inspect: this.canInvestigate() && h?.kind === 'police' ? { cd: Math.max(0, this.inspCd) } : null,
      hp: h ? h.hp : 100, hurt: this.hurtT > 0, hurtK: Math.min(1, this.hurtT / 1.3), hurtDir: this.hurtDir ?? null,
      prompt: this.prompt,
      stealP: h?.kind === 'thief' ? h.stealP : 0,
      heat: this.heat,
      blind: Math.max(0, (this.me || h)?.blindT || 0),
      hiding: h?.hideIn ? h.hideIn.kind : null,
      skills: (this.me || h)?.kind === this.skillKind() ? { flash: (this.me || h).flash || 0, swap: (this.me || h).swap || 0, flashOn: this.mode !== 'killer' } : null,
      zoom: this.zoom,
      camLock: (world.cfg.cam.distRange || [0, 1])[0] === (world.cfg.cam.distRange || [0, 1])[1],       // a fixed-angle map: no camera zoom
      view: this.view,
      hover: !!this.hover,
      seat: !!this.seatTarget,
      fireCd: this.fireCd,
      thievesFree: this.freeThieves().length,
      policeLeft,
      alerts: this.alerts.length,
      paused: this.paused || this.uiPaused,
      mp: this.net ? this.netHud() : null,
      spectating: this.spectating,
      tasks: this.loot.map((l) => ({ id: l.id, kind: l.spot.kind, name: l.spot.name, zone: l.spot.zone, taken: l.taken })).filter((t) => !this.loot[t.id].lost),
    }
  }

  dispose() {
    clearTimeout(this._endTimer)
    if (this.mode === 'sanity') setDark(false)
    this.net?.detachGame()
    this.setHover(null); setCursor('default')
    this.viewmodel?.group.removeFromParent()
    this.hands?.group.removeFromParent()
    for (const a of this.agents) { a.actor.dispose(); this.agentsGroup.remove(a.actor.root) }
    this.root.removeFromParent()
    this.agents = []
  }
}

Object.assign(Sim.prototype, netMethods)
