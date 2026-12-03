// Multiplayer glue for the Sim (mixed into Sim.prototype from sim.js).
//
//  Who owns what
//   · every player owns ONE character (a "seat"; its id is the same on every machine) and is the authority for where it walks:
//     it sends `st` (position, facing, flags) ten times a second over the unreliable data channel.
//   · the host is the referee: it runs the bots, the clock and every rule (thefts, catches, who is out, the end), and tells everyone
//     the outcome with reliable `ev` events. A guest that steals or shoots only sends an *intent* (`in`) to the host.
//   · the villager crowd is local decoration on each machine (it is not sent at all) - which is what keeps the traffic tiny.
//  Everything here is a no-op when `this.net` is null (solo play).
import * as THREE from 'three'
import { world, groundHeight } from './world.js'
import { sfx } from './sfx.js'
import * as RULES from './rules.js'
import { consume, input } from './input.js'

export const POSES = ['', 'chat', 'browse', 'sit', 'desk', 'hoe', 'chop', 'draw', 'sweep', 'fish', 'read']
const F = { steal: 1, emote: 2, sit: 4, run: 8, aim: 16, hide: 32, basket: 64, broom: 128 }
const r2 = (v) => Math.round(v * 100) / 100
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const turn = (cur, target, step) => cur + Math.max(-step, Math.min(step, wrap(target - cur)))

export const netMethods = {
  // ------------------------------------------------------------------ setup ---
  // who sits where: seat i is the character with id i + 1 (police first, then thieves - the same order on every machine)
  netSeat(police, thieves) {
    this.seats = [...police, ...thieves]
    const me = this.net.me.id
    for (const a of this.seats) {
      const seat = this.match.seats[a.id - 1]
      a.owner = seat?.owner || null
      if (a.owner === me) { this.human = a; this.me = a }
      else if (a.owner) { a.net = 'human'; a.remote = true; a.name = seat.name || a.name }
      else { a.net = 'bot'; a.remote = !this.isAuth }            // the host plays the bots; everybody else just watches them
    }
  },

  netMessage(from, m) {
    switch (m.t) {
      case 'st': return this.netState(from, m)
      case 'bots': return this.netBots(from, m)
      case 'ev': return this.netEvent(from, m)
      case 'in': return this.isAuth && this.netIntent(from, m)
      case 'shot': return this.netShot(from, m)
      case 'door': { const d = world.doors.find((x) => x.id === m.d); if (d) this.setDoor(d, m.open, m.hold || 0); return }
      case 'heat': this.heat += (m.v - this.heat) * 0.5; return
      case 'gasp': sfx.gasp(); return
      case 'insp': { const x = this.agents.find((q) => q.id === m.id); if (x) this.showInspect(x, !!m.res); return }
      case 'flash': { const a = this.seats[m.s - 1]; if (a && a.kind === this.skillKind() && a.owner === from && this.mode !== 'killer') this.applyFlash(a); return }
      case 'skin': { const a = this.seats[m.s - 1]; if (a && a.kind === this.skillKind() && a.owner === from) this.reskin(a, m.slug); return }
    }
  },

  netEmit(ev) { this.net?.bcast({ t: 'ev', ...ev }) },

  // ---------------------------------------------------------------- sending ---
  netFlags(a) {
    let f = 0
    if (a.stealing) f |= F.steal
    if (a.emoting) f |= F.emote
    if (a.sitting) f |= F.sit
    if (a.sprinting) f |= F.run
    if (a.actor.target.aim > 0.5 || (a === this.me && this.shotRecent > 0)) f |= F.aim
    if (a.hidden) f |= F.hide
    if (a.pc === 'basket') f |= F.basket; else if (a.pc === 'broom') f |= F.broom
    return f
  },
  netPose(a) { return a.st === 'work' && a.post ? Math.max(0, POSES.indexOf(a.post.kind)) : 0 },

  netTick(dt) {
    const net = this.net
    if (!net || this.status === 'demo') return
    this._nt = (this._nt ?? 0) - dt
    if (this._nt > 0) return
    this._nt = 0.1
    const me = this.me
    if (me) {
      const f = this.netFlags(me)
      const key = `${f}|${r2(me.x)}|${r2(me.z)}|${r2(me.yaw)}|${r2(this.cam.yaw)}`
      this._nIdle = (this._nIdle || 0) + 0.1
      // standing still and nothing changed: only a heartbeat twice a second
      if (me.speed > 0.05 || key !== this._nKey || this._nIdle >= 0.5) {
        this._nKey = key; this._nIdle = 0
        net.bcast({ t: 'st', s: me.id, x: r2(me.x), z: r2(me.z), y: r2(me.yaw), v: r2(me.speed), f, c: r2(this.cam.yaw), h: r2(me.actor.seatH || 0) }, { reliable: false, key: `st${me.id}` })
      }
    }
    if (this.isAuth) {                                           // the host: all the bots and the clock in one message
      const l = []
      for (const a of this.agents) {
        if (a.net !== 'bot' || a.remote) continue
        l.push([a.id, r2(a.x), r2(a.z), r2(a.yaw), r2(a.speed), this.netFlags(a), this.netPose(a), r2(a.actor.seatH || 0)])
      }
      net.bcast({ t: 'bots', tl: r2(this.timeLeft), sn: r2(this.sanity), gt: r2(this.ghostT), l }, { reliable: false, key: 'bots' })
    }
  },

  // a shot for everybody to see (the result of it is the host's call)
  netShotFx(p, x, y, z) { this.net?.bcast({ t: 'shot', s: p.id, x: r2(x), y: r2(y), z: r2(z) }) },

  netHeat() {
    if (!this.net) return
    for (const a of this.agents) {
      if (a.net !== 'human' || a.kind !== 'thief' || !a.owner) continue
      const v = r2(Math.min(1, a.heatAcc || 0))
      if (v > 0 || a.heatSent > 0) this.net.send(a.owner, { t: 'heat', v }, false)
      a.heatSent = v
    }
  },

  // ---------------------------------------------------------------- receiving ---
  netState(from, m) {
    const a = this.seats[m.s - 1]
    if (!a || !a.remote || a.net !== 'human' || a.owner !== from) return
    this.netSet(a, m.x, m.z, m.y, m.v, m.f, 0, m.h)
    a.vyaw = m.c
  },

  netBots(from, m) {
    if (this.isAuth || from !== this.net.hostId) return
    if (Math.abs(this.timeLeft - m.tl) > 0.4) this.timeLeft = m.tl
    if (m.sn != null) {
      const was = this.ghostT > 0
      this.sanity = m.sn
      if (Math.abs(this.ghostT - m.gt) > 0.5 || (m.gt > 0) !== was) this.ghostT = m.gt
      if (m.gt > 0 && !was) this.ghostBanner(true); else if (m.gt <= 0 && was) this.ghostBanner(false)
    }
    for (const e of m.l) {
      const a = this.seats[e[0] - 1]
      if (!a || a.net !== 'bot' || !a.remote) continue
      this.netSet(a, e[1], e[2], e[3], e[4], e[5], e[6], e[7])
    }
  },

  netSet(a, x, z, yaw, speed, f, pose, seatH) {
    const n = a.nt, t = this.time
    if (n && t > n.at + 0.03) {                                   // how fast it is really moving, for smooth extrapolation
      const dt = Math.min(0.5, t - n.at)
      const vx = (x - n.x) / dt, vz = (z - n.z) / dt
      a.vx = (a.vx || 0) * 0.4 + vx * 0.6; a.vz = (a.vz || 0) * 0.4 + vz * 0.6
      if (speed < 0.1) a.vx = a.vz = 0
    }
    a.nt = { x, z, yaw, speed, at: t }
    if (!n) { a.x = x; a.z = z; a.yaw = yaw }                     // first sight of it: it is simply there
    this.netApply(a, f, pose, seatH)
  },

  // glide a remote character towards where its owner says it is
  remoteStep(a, dt) {
    const n = a.nt
    if (!n) return
    const age = Math.min(0.25, this.time - n.at)
    const tx = n.x + (a.vx || 0) * age, tz = n.z + (a.vz || 0) * age
    const dx = tx - a.x, dz = tz - a.z
    if (Math.hypot(dx, dz) > 6) { a.x = tx; a.z = tz }
    else { const k = 1 - Math.exp(-dt * 14); a.x += dx * k; a.z += dz * k }
    a.yaw = turn(a.yaw, n.yaw, 14 * dt)
    a.speed += (n.speed - a.speed) * Math.min(1, dt * 10)
    if (this.time - n.at > 1.5) a.speed *= 0.9                    // gone quiet: stop walking on the spot
  },

  // the body language a character's flags describe
  netApply(a, f, pose, sh) {
    const act = a.actor, t = act.target
    a.stealing = !!(f & F.steal); a.emoting = !!(f & F.emote); a.sprinting = !!(f & F.run)
    if (a.net === 'human') a.pc = f & F.basket ? 'basket' : f & F.broom ? 'broom' : ''
    if (a.net === 'human') { const sit = !!(f & F.sit); a.sitting = sit; t.sit = sit ? 1 : 0; if (sit) act.seatH = sh || 0.3 }
    t.steal = a.stealing ? 1 : 0
    if (a.stealing) act.ov.stealDir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw))
    const aim = !!(f & F.aim)
    if (aim) { t.aim = 1; act.hold('gun', 'gun'); act.ov.aimDir.set(Math.sin(a.yaw), -0.1, Math.cos(a.yaw)) }
    else if (a.aimOn) { t.aim = 0; act.hold('gun', null) }
    a.aimOn = aim
    const hide = !!(f & F.hide)
    if (hide !== !!a.hidden) { a.hidden = hide; act.root.visible = !hide }
    if (a.net === 'bot' && pose !== (a.pk || 0)) {                // a bot's chore (chopping, sitting at a desk...)
      this.clearPose(a); a.pk = pose
      if (pose) this.applyPose(a, POSES[pose], sh || 0.3)
    }
  },

  netShot(from, m) {
    const p = this.seats[m.s - 1]
    if (!p || !p.remote || (p.net === 'human' ? p.owner !== from : from !== this.net.hostId)) return
    sfx.shot()
    const muzzle = new THREE.Vector3(p.x + Math.sin(p.yaw) * 0.8, groundHeight(p.x, p.z) + 1.3, p.z + Math.cos(p.yaw) * 0.8)
    this.fx.burst(muzzle.x, muzzle.y, muzzle.z, '#ffe9a0', 8, 2.2, 1.4)
    this.fx.shot(muzzle, new THREE.Vector3(m.x, m.y, m.z))
    this.shootNearby(p)
  },

  // what the host decided
  netEvent(from, m) {
    if (from !== this.net.hostId) return
    const A = (id) => this.seats[id - 1]
    switch (m.k) {
      case 'steal': { const a = A(m.s), l = this.loot[m.l]; if (a && l) this.applySteal(a, l, m.al); break }
      case 'cine': { const sh = this.agents.find((x) => x.id === m.sh), tg = this.agents.find((x) => x.id === m.tg); if (sh && tg && !this.cine) this.beginCine(sh, tg, m.kind, true); break }
      case 'respawn': this.applyRespawn(m.l); break
      case 'strike': { const a = A(m.s); if (a) this.applyStrike(a, m.left); break }
      case 'catch': { const t = A(m.s) || this.agents.find((q) => q.id === m.s); if (t) this.applyCatch(t, m.by ? A(m.by) : null, m.how); break }
      case 'elim': { const p = A(m.s); if (p) this.applyEliminate(p, m.why); break }
      case 'spot': { const t = A(m.s); if (t) this.applySpot(t); break }
      case 'end': this.applyEnd(m.winner, m.reason, m.title || undefined, m.winId); break
      case 'hurt': { const a = A(m.s); if (a) this.applyHurt(a, m.hp, m.by ? A(m.by) : null); break }
      case 'slow': { const a = A(m.s); if (a) this.applySlow(a); break }
      case 'own': this.netOwn(A(m.s), m.o, m.n); break
    }
  },

  // what a guest asks of the host
  netIntent(from, m) {
    const a = this.seats[m.s - 1]
    if (!a || a.owner !== from || !a.alive || a.caught || this.status !== 'playing') return
    if (m.k === 'steal') {
      const l = this.loot[m.l]
      if (l && (a.kind === 'thief' || this.mode === 'sanity')) this.completeSteal(a, l)       // (Sanity Mode: the citizen finishes tasks)
    } else if (m.k === 'inspect' && this.rules === 'infection' && a.kind === 'police') {
      const x = this.agents.find((q) => q.id === m.tgt)
      if (x && !x.hidden && x.alive && x.kind !== 'police' && Math.hypot(x.x - a.x, x.z - a.z) < 16) this.net.send(from, { t: 'insp', id: x.id, res: RULES.investigateResult(this, x) })
    } else if (m.k === 'claw' && this.isMonster(a)) {
      this.clawHit(a, a.yaw)
    } else if (m.k === 'stab' && this.mode === 'killer') {
      const t = this.seats[m.tgt - 1]
      if (t && Math.hypot(t.x - a.x, t.z - a.z) < 3.6) this.damage(t, 34, a)
    } else if (m.k === 'shot' && this.canKill(a)) {
      if (m.tgt) { const t = this.seats[m.tgt - 1]; if (t && this.shootable(a, t)) { const k = this.wantsCine(a, t); if (k) this.beginCine(a, t, k); else this.hitSeat(t, a) } }
      else if (m.npc) { const n = this.agents.find((x) => x.id === m.nid && x.kind === 'npc'); const k = n && this.wantsCine(a, n); if (k) this.beginCine(a, n, k); else this.wrongShot(a) }
    }
  },

  applySpot(t) {
    t.spotted = 7
    this.announce(t.human ? 'An officer spotted you stealing!' : `${t.name} was spotted stealing!`, `${this.toGo()} · the police are closing in`, 'bad', 'warningCircle')
    if (this.human?.kind === 'police') { this.toast(`Spotted ${t.name} stealing! Find the glowing mark!`, 'good', 'warningCircle'); sfx.alert() }
  },

  // ------------------------------------------------- players leaving / bots ---
  // (the host) someone's connection is gone: a bot takes their character over, mid-round
  netPeerLeft(id) {
    if (!this.isAuth || !this.net) return
    for (const a of this.seats) {
      if (a.owner !== id) continue
      this.netEmit({ k: 'own', s: a.id, o: null, n: a.name })
      this.netOwn(a, null, a.name)
    }
  },

  netOwn(a, owner, name) {
    if (!a || owner) return
    const wasHuman = a.net === 'human'
    a.owner = null; a.net = 'bot'; a.remote = !this.isAuth; a.sitting = false
    if (wasHuman && name) a.name = `${name} (bot)`
    if (this.isAuth) {
      a.stealing = false; a.stealP = 0; a.actor.target.steal = 0; a.actor.target.sit = 0; a.path = []; a.speed = 0; a.st = 'choose'
      if (a.kind === 'thief') this.initThiefBot(a); else this.initPoliceBot(a)
    }
    if (wasHuman) this.toast(`${name || 'A player'} left. A bot takes over.`, 'info', 'warningCircle')
  },

  // ------------------------------------------------------------------ ghost ---
  // Out of the round (caught, shot, or killed): you become a ghost. G cycles the view: free camera -> police -> the other players;
  // Tab picks the next one to watch. The host ends the round when it is over.
  ghostPool(m) {
    const o = this.seats.filter((a) => a !== this.me && a.alive && !a.caught)
    return m === 'police' ? o.filter((a) => a.kind === 'police') : o.filter((a) => a.kind !== 'police')
  },

  beginSpectate(from) {
    this.spectating = true
    this.ghost = { x: from.x, y: 2.3, z: from.z }
    this.cam.pitchF = 0.25
    this.setGhostMode('free', true)
  },

  setGhostMode(m, first = false) {
    const me = this.me
    let to = null
    if (m !== 'free') {
      const pool = this.ghostPool(m)
      if (!pool.length) m = 'free'
      else { pool.sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z)); to = pool[0] }
    }
    this.gm = m
    this.setHover(null); this.seatTarget = null; this.chatTarget = null; this.prompt = null
    me.actor.root.visible = true
    if (m === 'free') { this.human = me; this.cam.yaw = this.cam.yaw || me.yaw }
    else { this.human = to; if (this.view !== 'tps') this.setView('tps', true); this.cam.yaw = to.yaw; this.camIdle = 0 }
    if (first) { sfx.pop(); this.cb.swap?.('', me.kind, true) }
    else this.toast(m === 'free' ? 'Free cam' : `Watching ${to.name}`, 'info')
  },

  netFrame() {
    if (!this.spectating) return
    this.prompt = null
    if (consume('KeyG')) {
      const order = ['free', 'police', 'player']
      for (let i = 1; i <= 3; i++) {
        const next = order[(order.indexOf(this.gm) + i) % 3]
        if (next === 'free' || this.ghostPool(next).length) { this.setGhostMode(next); break }
      }
    }
    if (this.gm === 'free') return
    const h = this.human
    if (this.status === 'playing' && (!h.alive || h.caught)) { this.setGhostMode(this.gm); return }
    if (consume('Tab')) {
      const pool = this.ghostPool(this.gm)
      if (pool.length > 1) { this.human = pool[(pool.indexOf(h) + 1) % pool.length]; this.cam.yaw = this.human.yaw; this.setHover(null) }
    }
  },

  // the ghost's free camera: fly with WASD along where you look, Space up, C down, Shift faster
  updateGhostCam(dt) {
    const c = this.cam, g = this.ghost, k = input.keys
    const active = this.status === 'playing' || this.status === 'ended'
    if (active) { c.yaw -= input.dx * 0.0022; c.pitchF = Math.max(-1.45, Math.min(1.45, c.pitchF + input.dy * 0.0022)) }
    input.dx = input.dy = input.wheel = 0
    const fwd = Math.max(-1, Math.min(1, (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) - input.sy)), rt = Math.max(-1, Math.min(1, (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + input.sx))
    const up = (k.has('Space') ? 1 : 0) - (k.has('KeyC') ? 1 : 0)
    const sp = (k.has('ShiftLeft') || input.stickRun ? 16 : 7) * dt
    const cp = Math.cos(c.pitchF), sn = Math.sin(c.pitchF)
    const vx = Math.sin(c.yaw) * cp, vy = -sn, vz = Math.cos(c.yaw) * cp
    if (active) {
      g.x += (vx * fwd - Math.cos(c.yaw) * rt) * sp; g.z += (vz * fwd + Math.sin(c.yaw) * rt) * sp
      g.y = Math.max(0.6, Math.min(45, g.y + (vy * fwd + up) * sp))
    }
    this.viewDir.set(vx, vy, vz)
    this.camPos.set(g.x, g.y, g.z)
    c.pos.copy(this.camPos); c.look.copy(this.camPos).add(this.viewDir); c.fov = 70
  },

  // who is in the round (names only: it never says who is on which side)
  netPlayers() {
    const me = this.me
    return this.seats.filter((a) => a.net === 'human' || a === me).map((a) => ({ id: a.id, name: a === me ? 'You' : a.name, out: !!(a.caught || !a.alive), mate: !!me && a !== me && this.mode !== 'killer' && a.kind === me.kind }))
  },

  // ----------------------------------------------------------------- HUD -----
  netHud() {
    const net = this.net
    let link = 'direct'
    for (const m of net.members.keys()) {
      if (m === net.me.id) continue
      const s = net.linkOf(m)
      if (s === 'relay' || s === 'closed') { link = 'relay'; break }
      if (s !== 'direct') link = 'connecting'
    }
    return { players: this.seats.filter((a) => a.net === 'human' || a === this.me).length, link }
  },
}
