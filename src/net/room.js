// RoomNet: one multiplayer room, as seen from one player's browser.
//
//  Topology   a full WebRTC mesh. Every pair of players has a "direct" link (two data channels: `ev` = reliable & ordered for lobby
//             and game events, `st` = unreliable & unordered for the high-rate position stream). The host is the referee, not a server.
//  Signalling the Supabase Broadcast channel `shhh-<code>`: hello/welcome to join, one offer + one answer per pair (ICE candidates are
//             gathered first, so no trickle messages), and "bye". Nothing else - which is why a whole game is a few dozen Realtime Messages.
//  Fallback   a peer pair whose direct link cannot be made (strict NAT, no TURN) falls back to a relay over the same channel: reliable
//             messages are batched every ~220 ms and the position stream is thinned to the same rate. It works, it is just not free.
//
//  The room itself (members, seats, settings, status) is owned by the host and pushed to everybody as `roster` messages.
import { ICE_SERVERS, forceRelay } from './config.js'
import { getBackend, normCode, NetError } from './backend.js'
import { clean as cleanCustom } from '../game/customMap.js'
import { validRules } from '../game/modes.js'

// ------------------------------------------------------------------ settings --
export const ROOM_DEFAULTS = { mode: 'steal', rules: 'classic', elimEvery: 60, chances: 1, roles: 'choose', map: 'forest', variant: 1, thieves: 1, police: 1, npcs: 40, loot: 5, minutes: 6, alerts: true, instant: false, flash: 2, swap: 1, bots: [] }
const MAPS = ['forest', 'office', 'dungeon']
const clampInt = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d)
export function normalizeSettings(s = {}) {
  const d = ROOM_DEFAULTS
  const mode = ['steal', 'killer', 'sanity'].includes(s.mode) ? s.mode : d.mode
  const out = {
    mode,
    rules: validRules(mode, s.rules),                              // the ruleset on top of the mode (Infection, Tag War, Steal or Die...)
    chances: clampInt(s.chances, 1, 5, d.chances),                 // Classic: wrong shots an officer may make before they are out
    elimEvery: clampInt(s.elimEvery, 20, 180, d.elimEvery),        // Steal or Die: seconds between eliminations
    roles: s.roles === 'random' ? 'random' : 'choose',            // players pick their seats, or the roles are drawn when the host starts
    map: MAPS.includes(s.map) ? s.map : d.map,
    variant: s.variant === 2 && !s.custom ? 2 : 1,
    custom: cleanCustom(s.custom), customId: s.custom && s.customId ? String(s.customId).slice(0, 24) : null,      // a Map Workshop map travels with the room
    thieves: mode === 'killer' ? clampInt(s.thieves, 2, 8, 4) : clampInt(s.thieves, 1, 8, d.thieves),     // (Serial Killer Mode: this is the number of players)
    police: mode === 'killer' ? 0 : clampInt(s.police, 1, 4, d.police),
    npcs: clampInt(s.npcs, 10, 80, d.npcs),
    loot: clampInt(s.loot, 3, 10, d.loot),
    minutes: clampInt(s.minutes, 3, 12, d.minutes),
    alerts: s.alerts !== false,
    instant: s.instant === true,
    flash: mode === 'killer' ? 0 : clampInt(s.flash, 0, 5, d.flash),       // thief skills: how many flashbangs / look swaps each thief gets
    swap: clampInt(s.swap, 0, 5, d.swap),
  }
  // seats the host chose to give to a bot (every other empty seat stays open for a player and is simply dropped if nobody takes it)
  const valid = new Set(slotIds(out))
  out.bots = [...new Set(Array.isArray(s.bots) ? s.bots : [])].filter((x) => valid.has(x))
  return out
}
// seats players can pick, in the order new players are given them (thief, police, thief, police, ...)
export function slotIds(s) {
  const out = []
  for (let i = 0; i < Math.max(s.thieves, s.police); i++) { if (i < s.thieves) out.push(`T${i}`); if (i < s.police) out.push(`P${i}`) }
  return out
}
// the order the game creates its characters in (police first, then thieves); a character's id is its index + 1 on every machine
export const seatOrder = (s) => [...Array.from({ length: s.police }, (_, i) => `P${i}`), ...Array.from({ length: s.thieves }, (_, i) => `T${i}`)]
export const slotKind = (slot) => (slot && slot[0] === 'P' ? 'police' : 'thief')

export const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Player'
const rid = () => Math.random().toString(36).slice(2, 9) + Math.random().toString(36).slice(2, 5)

// -------------------------------------------------------------------- links --
function gathered(pc, ms = 3000) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve()
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', on); resolve() }
    const on = () => pc.iceGatheringState === 'complete' && done()
    const t = setTimeout(done, ms)
    pc.addEventListener('icegatheringstatechange', on)
  })
}

class Link {
  constructor(room, id, initiator) {
    this.room = room; this.id = id; this.initiator = initiator
    this.state = 'connecting'                 // connecting | direct | closed | relay (gave up: use the Supabase relay)
    this.attempt = 0; this.fails = 0
    this.pc = null; this.ev = null; this.st = null
    this.open = { ev: false, st: false }
    this.timer = 0
  }

  make(attempt) {
    this.teardown()
    this.attempt = attempt
    const pc = (this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS }))
    const chan = (label, id, opts) => {
      const ch = pc.createDataChannel(label, { negotiated: true, id, ...opts })
      ch.onopen = () => { if (this.pc !== pc) return; this.open[label] = true; this.check() }
      ch.onclose = () => { if (this.pc !== pc) return; this.open[label] = false; this.check() }
      ch.onmessage = (e) => this.room._raw(this.id, e.data)
      return ch
    }
    this.ev = chan('ev', 0, { ordered: true })
    this.st = chan('st', 1, { ordered: false, maxRetransmits: 0 })
    pc.onconnectionstatechange = () => { if (this.pc === pc && pc.connectionState === 'failed') this.timeout() }
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.timeout(), 12000)
  }

  async offer() {
    if (this.state === 'relay' || this.state === 'direct') return
    try {
      this.make(this.attempt + 1)
      const pc = this.pc
      await pc.setLocalDescription(await pc.createOffer())
      await gathered(pc)
      if (this.pc === pc) this.room._sig(this.id, { type: 'offer', sdp: pc.localDescription.sdp, a: this.attempt })
    } catch (e) { console.warn('[shhh] offer failed', e); this.timeout() }
  }

  async onOffer(d) {
    if (this.state === 'relay') return
    try {
      if (!this.pc || d.a !== this.attempt || this.state === 'closed') { this.state = 'connecting'; this.make(d.a) }
      const pc = this.pc
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp })
      await pc.setLocalDescription(await pc.createAnswer())
      await gathered(pc)
      if (this.pc === pc) this.room._sig(this.id, { type: 'answer', sdp: pc.localDescription.sdp, a: this.attempt })
    } catch (e) { console.warn('[shhh] answer failed', e) }
  }

  async onAnswer(d) {
    if (!this.pc || d.a !== this.attempt || this.pc.signalingState !== 'have-local-offer') return
    try { await this.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }) } catch (e) { console.warn('[shhh] bad answer', e) }
  }

  check() {
    const up = this.open.ev && this.open.st
    if (up && this.state !== 'direct') {
      this.state = 'direct'; this.fails = 0; clearTimeout(this.timer)
      this.room._linkChanged(this.id)
    } else if (!up && this.state === 'direct') {
      this.state = 'closed'
      this.room._linkChanged(this.id)
      if (this.initiator && !this.room.closed) setTimeout(() => { if (this.state === 'closed' && !this.room.closed) this.offer() }, 1500)
    }
  }

  timeout() {
    if (this.state === 'direct' || this.state === 'relay' || this.room.closed) return
    if (++this.fails >= 3) { this.teardown(); this.state = 'relay'; this.room._linkChanged(this.id); return }
    if (this.initiator) this.offer()
  }

  send(raw, reliable) {
    const ch = reliable ? this.ev : this.st
    if (this.state !== 'direct' || ch?.readyState !== 'open') return false
    try { ch.send(raw); return true } catch { return false }
  }

  teardown() {
    clearTimeout(this.timer)
    const pc = this.pc
    this.pc = null; this.ev = this.st = null; this.open = { ev: false, st: false }
    if (pc) { pc.onconnectionstatechange = null; try { pc.close() } catch { /* already closed */ } }
  }
  close() { this.teardown(); this.state = 'closed' }
}

// ---------------------------------------------------------------------- room --
export class RoomNet {
  constructor(name) {
    this.me = { id: rid(), name: cleanName(name) }
    this.backend = getBackend()
    this.h = new Map()
    this.reset()
  }

  reset() {
    this.code = ''; this.secret = ''; this.isHost = false; this.hostId = ''
    this.settings = normalizeSettings(); this.status = 'lobby'
    this.members = new Map(); this.links = new Map(); this.lastSeen = new Map()
    this.ch = null; this.closed = false; this.round = 0
    this.gameOn = false; this.app = null; this.inbox = []
    this.rq = new Map(); this.rqT = 0; this.regT = 0; this.regPending = null
    this.stats = { chOut: 0, chIn: 0 }
    this._pings = 0
  }

  on(evt, fn) {
    if (!this.h.has(evt)) this.h.set(evt, new Set())
    this.h.get(evt).add(fn)
    return () => this.h.get(evt)?.delete(fn)
  }
  emit(evt, ...args) { for (const fn of [...(this.h.get(evt) || [])]) { try { fn(...args) } catch (e) { console.error(e) } } }

  // how many players the room takes: every seat that no bot holds (with random roles, the bots are whoever nobody drew)
  capacity() {
    const n = this.settings.thieves + this.settings.police
    return this.settings.roles === 'random' ? n : n - this.settings.bots.length
  }
  snapshot() {
    return {
      code: this.code, isHost: this.isHost, hostId: this.hostId, meId: this.me.id, status: this.status, settings: this.settings,
      capacity: this.capacity(), backend: this.backend.kind, backendLabel: this.backend.label, msgs: this.stats.chOut + this.stats.chIn,
      members: [...this.members.values()].map((m) => ({
        id: m.id, name: m.name, slot: m.slot, you: m.id === this.me.id, host: m.id === this.hostId,
        link: m.id === this.me.id ? 'self' : this.links.get(m.id)?.state || 'connecting',
      })),
    }
  }
  linkOf(id) { return this.links.get(id)?.state || 'connecting' }

  // ---- creating / joining ----
  async create(settings) {
    const s = normalizeSettings(settings)
    const made = await this.backend.createRoom({ hostId: this.me.id, hostName: this.me.name, settings: s, capacity: s.roles === 'random' ? s.thieves + s.police : s.thieves + s.police - s.bots.length })
    this.code = made.code; this.secret = made.secret
    this.isHost = true; this.hostId = this.me.id; this.settings = s; this.status = 'lobby'
    this.members.set(this.me.id, { id: this.me.id, name: this.me.name, slot: 'T0', at: Date.now() })
    try { await this._open() } catch (e) { this.backend.closeRoom(this.code, this.secret).catch(() => {}); this.reset(); throw e }
    this._timers()
    this.emit('change')
    return this.code
  }

  async join(code) {
    code = normCode(code)
    if (code.length !== 6) throw new NetError('An invitation id has 6 letters and numbers.')
    const info = await this.backend.getRoom(code)
    if (!info) throw new NetError("There's no room with that invitation id (or the host has left). Check the id and try again.")
    if (info.status === 'playing') throw new NetError('That round has already started. Ask the host to wait in the room lobby.')
    if (info.members >= info.capacity) throw new NetError('That room is full.')
    this.code = code; this.hostId = info.host_id; this.settings = normalizeSettings(info.settings)
    await this._open()
    const welcome = await new Promise((resolve, reject) => {
      let tries = 0
      const hello = () => this._chSend({ k: 'hello', from: this.me.id, name: this.me.name })
      const t = setInterval(() => { if (++tries > 12) { clearInterval(t); reject(new NetError('The host did not answer. They may have left the room.')) } else hello() }, 1600)
      this._gotWelcome = (p) => { clearInterval(t); resolve(p) }
      this._gotDeny = (p) => { clearInterval(t); reject(new NetError(p.why || "You can't join that room.")) }
      hello()
    }).catch((e) => { this._shutdown(); throw e })
    this._gotWelcome = this._gotDeny = null
    this.hostId = welcome.hostId
    this._applyRoster({ members: welcome.members, settings: welcome.settings, status: welcome.status })
    this.lastSeen.set(this.hostId, performance.now())
    this._timers()
    this.emit('change')
    return this.code
  }

  async _open() { this.ch = await this.backend.channel(this.code, (p) => this._onChannel(p)) }

  // ---- the broadcast channel (handshake + signalling + relay) ----
  _chSend(p) { this.stats.chOut++; this.ch?.send(p) }
  _onChannel(p) {
    if (!p || this.closed) return
    this.stats.chIn++
    switch (p.k) {
      case 'hello': if (this.isHost) this._hostHello(p); break
      case 'welcome': if (p.to === this.me.id) this._gotWelcome?.(p); break
      case 'deny': if (p.to === this.me.id) this._gotDeny?.(p); break
      case 'sig': if (p.to === this.me.id) this._onSig(p); break
      case 'relay': this._onRelay(p); break
      case 'bye': this._peerGone(p.from); break
    }
  }

  _hostHello(p) {
    if (!p.from || p.from === this.me.id) return
    let m = this.members.get(p.from)
    if (!m) {
      if (this.status === 'playing') return this._chSend({ k: 'deny', to: p.from, why: 'That round has already started. Ask the host to wait in the room lobby.' })
      if (this.members.size >= this.capacity()) return this._chSend({ k: 'deny', to: p.from, why: 'That room is full.' })
      m = { id: p.from, name: cleanName(p.name), slot: this._freeSlot(), at: Date.now() }
      this.members.set(m.id, m)
      this.lastSeen.set(m.id, performance.now())
    }
    this._chSend({ k: 'welcome', to: p.from, hostId: this.me.id, members: this._memberList(), settings: this.settings, status: this.status })
    this._pushRoster()
  }

  _sig(to, d) { this._chSend({ k: 'sig', from: this.me.id, to, d }) }
  _onSig(p) {
    if (forceRelay) return
    let l = this.links.get(p.from)
    if (!l) { l = new Link(this, p.from, false); this.links.set(p.from, l); this.emit('change') }
    if (p.d?.type === 'offer') l.onOffer(p.d)
    else if (p.d?.type === 'answer') l.onAnswer(p.d)
  }

  // ---- sending ----
  // `reliable=false` is the position stream: it only ever travels over a direct link (or, when a pair gave up on direct, the thinned relay).
  send(to, msg, reliable = true, key = '') {
    if (!to || to === this.me.id || this.closed) return
    const l = this.links.get(to)
    if (l && l.send(JSON.stringify(msg), reliable)) return
    if (!reliable && !(l && l.state === 'relay')) return
    this._relay([to], msg, key)
  }
  bcast(msg, { reliable = true, key = '' } = {}) {
    if (this.closed) return
    const raw = JSON.stringify(msg), via = []
    for (const id of this.members.keys()) {
      if (id === this.me.id) continue
      const l = this.links.get(id)
      if (l && l.send(raw, reliable)) continue
      if (!reliable && !(l && l.state === 'relay')) continue
      via.push(id)
    }
    if (via.length) this._relay(via, msg, key)
  }
  toHost(msg, reliable = true, key = '') { if (this.isHost) this._handle(this.me.id, msg); else this.send(this.hostId, msg, reliable, key) }

  _relay(to, msg, key) {
    const k = key || Math.random().toString(36)
    const cur = this.rq.get(k)
    if (cur) { for (const id of to) cur.to.add(id); cur.msg = msg } else this.rq.set(k, { to: new Set(to), msg })
    if (!this.rqT) this.rqT = setTimeout(() => this._flushRelay(), 300)
  }
  _flushRelay() {
    this.rqT = 0
    if (!this.rq.size) return
    const items = [...this.rq.values()].map((x) => ({ to: [...x.to], msg: x.msg }))
    this.rq.clear()
    this._chSend({ k: 'relay', from: this.me.id, items })
  }
  _onRelay(p) {
    for (const it of p.items || []) if (it.to?.includes(this.me.id)) this._handle(p.from, it.msg)
  }

  // ---- receiving ----
  _raw(from, raw) { let m; try { m = JSON.parse(raw) } catch { return } this._handle(from, m) }
  _handle(from, m) {
    if (!m || this.closed) return
    this.lastSeen.set(from, performance.now())
    switch (m.t) {
      case 'ping': return
      case 'roster': if (from === this.hostId && !this.isHost) this._applyRoster(m); return
      case 'slot': if (this.isHost) this._hostSlot(from, m.slot); return
      case 'kick': if (from === this.hostId && m.id === this.me.id) this._left('The host removed you from the room.'); return
      case 'start': if (from === this.hostId && !this.isHost) { this.gameOn = true; this.status = 'playing'; this.emit('start', m) } return
      case 'bye': this._peerGone(from); return
      default:
        if (this.app) this.app(from, m)
        else if (this.gameOn && this.inbox.length < 400) this.inbox.push([from, m])
    }
  }

  // ---- the roster (host-owned, pushed to everybody) ----
  _memberList() { return [...this.members.values()].map((m) => ({ id: m.id, name: m.name, slot: m.slot })) }
  _freeSlot() {
    const taken = new Set([...this.members.values()].map((m) => m.slot))
    const bots = new Set(this.settings.bots)
    return slotIds(this.settings).find((s) => !taken.has(s) && !bots.has(s)) || null
  }
  _pushRoster() {
    this.bcast({ t: 'roster', hostId: this.hostId, members: this._memberList(), settings: this.settings, status: this.status })
    this._syncLinks()
    this._regPatch({ members: this.members.size, capacity: this.capacity(), status: this.status, settings: this.settings })
    this.emit('change')
  }
  _applyRoster(m) {
    this.settings = normalizeSettings(m.settings); this.status = m.status || 'lobby'
    const next = new Map()
    for (const x of m.members || []) next.set(x.id, { ...(this.members.get(x.id) || {}), id: x.id, name: x.name, slot: x.slot })
    this.members = next
    if (!next.has(this.me.id)) { this._left('You were removed from the room.'); return }
    this._syncLinks()
    this.emit('change')
  }
  _syncLinks() {
    for (const id of this.members.keys()) {
      if (id === this.me.id || this.links.has(id)) continue
      const l = new Link(this, id, this.me.id > id)         // the pair's "larger" id makes the offer, so both never offer at once
      this.links.set(id, l)
      if (forceRelay) l.state = 'relay'
      else if (l.initiator) l.offer()
    }
    for (const [id, l] of this.links) if (!this.members.has(id)) { l.close(); this.links.delete(id) }
  }
  _linkChanged(id) { console.debug('[shhh] link', id, this.links.get(id)?.state); this.emit('change') }

  // ---- host actions ----
  setSettings(patch) {
    if (!this.isHost || this.status === 'playing') return
    this.settings = normalizeSettings({ ...this.settings, ...patch })
    const valid = new Set(slotIds(this.settings))
    for (const m of this.members.values()) if (m.slot && !valid.has(m.slot)) m.slot = null       // that seat no longer exists
    const held = new Set([...this.members.values()].map((m) => m.slot))
    this.settings.bots = this.settings.bots.filter((x) => !held.has(x))                          // a seat with a player in it is not a bot's
    for (const m of this.members.values()) if (!m.slot) m.slot = this._freeSlot()
    this._pushRoster()
  }
  // the host gives an open seat to a bot (or takes it back)
  setBot(slot, on) {
    if (!this.isHost || this.status === 'playing' || this.settings.roles === 'random' || !slotIds(this.settings).includes(slot)) return
    if ([...this.members.values()].some((m) => m.slot === slot)) return
    const bots = new Set(this.settings.bots)
    if (on) bots.add(slot); else bots.delete(slot)
    this.settings = { ...this.settings, bots: [...bots] }
    this._pushRoster()
  }
  pickSlot(slot) {
    if (this.isHost) this._hostSlot(this.me.id, slot)
    else this.toHost({ t: 'slot', slot })
  }
  _hostSlot(id, slot) {
    const m = this.members.get(id)
    if (!m || this.status === 'playing' || this.settings.roles === 'random' || !slotIds(this.settings).includes(slot)) return
    if ([...this.members.values()].some((o) => o.id !== id && o.slot === slot)) return
    m.slot = slot
    this.settings = { ...this.settings, bots: this.settings.bots.filter((x) => x !== slot) }     // sitting in a bot's seat takes it over
    this._pushRoster()
  }
  // the host moves a player to the first free seat of a team ('thief' | 'police')
  assignTeam(id, kind) {
    const m = this.members.get(id)
    if (!this.isHost || !m || this.status === 'playing' || this.settings.roles === 'random') return
    const taken = new Set([...this.members.values()].filter((o) => o.id !== id).map((o) => o.slot))
    const slot = slotIds(this.settings).find((x) => slotKind(x) === kind && !taken.has(x))
    if (!slot) return
    m.slot = slot
    this.settings = { ...this.settings, bots: this.settings.bots.filter((x) => x !== slot) }
    this._pushRoster()
  }
  kick(id) {
    if (!this.isHost || id === this.me.id || !this.members.has(id)) return
    this.send(id, { t: 'kick', id })
    setTimeout(() => this._peerGone(id), 400)
  }
  // returns an error message, or null when the round was started
  startRound() {
    if (!this.isHost || this.status === 'playing') return 'Only the host can start.'
    const st = this.settings
    const random = st.roles === 'random'
    const order = seatOrder(st)
    if (random && this.members.size > order.length) return 'There are more players than seats. Add some in the settings.'
    if (!random && [...this.members.values()].some((m) => !m.slot)) return 'Everyone needs a seat first. Add more thief or police seats.'
    let bySlot = new Map([...this.members.values()].map((m) => [m.slot, m]))
    let kept = order
    if (random) {                                              // draw the roles: every player gets a random seat (nobody drew it: a bot plays it)
      const slots = [...order].sort(() => Math.random() - 0.5)
      bySlot = new Map([...this.members.values()].map((m, i) => [slots[i], m]))
    } else {                                                   // seats nobody sat in and no bot was given are dropped: they are not played at all
      const bots = new Set(st.bots)
      kept = order.filter((x) => bySlot.has(x) || bots.has(x))
      const t = kept.filter((x) => slotKind(x) === 'thief').length, p = kept.length - t
      if (st.mode === 'killer') { if (kept.length < 2) return 'A race needs at least two players. Wait for friends, or give an open seat to a bot.' }
      else if (!t) return `Nobody is on the ${st.mode === 'sanity' ? 'ghost' : 'thief'} side yet. Wait for a player, or give an open seat to a bot.`
      else if (!p) return `Nobody is on the ${st.mode === 'sanity' ? 'citizen' : 'police'} side yet. Wait for a player, or give an open seat to a bot.`
    }
    // the round is played with exactly the seats that are taken (police first, then thieves: a character's id is its place in that list)
    const play = { ...st, thieves: kept.filter((x) => slotKind(x) === 'thief').length, police: kept.filter((x) => slotKind(x) === 'police').length, bots: [] }
    const keptP = kept.filter((x) => slotKind(x) === 'police'), keptT = kept.filter((x) => slotKind(x) === 'thief')
    const seats = [...keptP, ...keptT].map((slot, i) => ({ sid: i + 1, slot, kind: slotKind(slot), owner: bySlot.get(slot)?.id || null, name: bySlot.get(slot)?.name || null }))
    const msg = { t: 'start', round: ++this.round, seed: Math.floor(Math.random() * 2147483647), settings: play, seats, host: this.me.id }
    this.status = 'playing'; this.gameOn = true
    this._pushRoster()
    this.bcast(msg)
    this.emit('start', msg)
    return null
  }
  roundEnded() {
    if (!this.isHost || this.status === 'lobby') return
    this.status = 'lobby'; this._pushRoster()
  }

  // ---- the game attaches here while a round runs ----
  attachGame(fn) { this.app = fn; for (const [from, m] of this.inbox.splice(0)) fn(from, m) }
  detachGame() { this.app = null; this.gameOn = false; this.inbox.length = 0 }

  // ---- the room's row in the registry (REST, not Realtime) ----
  _regPatch(patch) {
    if (!this.isHost || !this.code) return
    this.regPending = { ...(this.regPending || {}), ...patch }
    clearTimeout(this.regT)
    this.regT = setTimeout(() => {
      const p = this.regPending; this.regPending = null
      this.backend.updateRoom(this.code, this.secret, p).catch(() => {})
    }, 600)
  }

  // ---- liveness ----
  _timers() {
    this.tickT = setInterval(() => this._tick(), 1000)
    if (this.isHost) this.beatT = setInterval(() => this._regPatch({}), 60000)
  }
  _tick() {
    if (this.closed) return
    const t = performance.now(), n = ++this._pings
    // this tab was frozen or throttled (a busy frame, a background tab): messages that arrived meanwhile are not processed yet, so nobody has "gone quiet"
    if (t - (this._lastTick || t) > 3000) for (const id of this.lastSeen.keys()) this.lastSeen.set(id, t)
    this._lastTick = t
    const watched = this.isHost ? [...this.members.keys()].filter((id) => id !== this.me.id) : [this.hostId]
    for (const id of watched) {
      const l = this.links.get(id), direct = l?.state === 'direct'
      if (n % (direct ? 2 : 6) === 0) this.send(id, { t: 'ping' }, true, 'ping')
      const seen = this.lastSeen.get(id)
      if (seen == null) { this.lastSeen.set(id, t); continue }
      if (t - seen > (direct ? 15000 : 40000)) { console.warn('[shhh] no word from', id, 'for', Math.round(t - seen), 'ms (link', l?.state || 'none', ')'); if (this.isHost) this._peerGone(id); else this._left('Lost the connection to the host.'); return }
    }
    if (n % 5 === 0) this.emit('change')                   // refreshes the message counter and link badges
  }

  _peerGone(id) {
    if (!id || id === this.me.id || this.closed) return
    if (id === this.hostId && !this.isHost) { this._left('The host left, so the room was closed.'); return }
    this.links.get(id)?.close(); this.links.delete(id); this.lastSeen.delete(id)
    if (this.isHost && this.members.has(id)) {
      this.members.delete(id)
      this.emit('peer-left', id)
      this._pushRoster()
    }
  }

  _left(reason) { if (this.closed) return; this.emit('left', reason); this.leave() }

  _shutdown() {
    this.closed = true
    clearInterval(this.tickT); clearInterval(this.beatT); clearTimeout(this.rqT); clearTimeout(this.regT)
    for (const l of this.links.values()) l.close()
    this.links.clear()
    this.ch?.close(); this.ch = null
  }

  async leave() {
    if (this.closed) return
    try { this.bcast({ t: 'bye' }) } catch { /* ignore */ }
    this._chSend({ k: 'bye', from: this.me.id })
    this._flushRelay()
    if (this.isHost && this.code) this.backend.closeRoom(this.code, this.secret).catch(() => {})
    this.closed = true
    this.detachGame()
    clearInterval(this.tickT); clearInterval(this.beatT); clearTimeout(this.regT)
    setTimeout(() => { clearTimeout(this.rqT); for (const l of this.links.values()) l.close(); this.links.clear(); this.ch?.close(); this.ch = null }, 200)
  }

  // the page is closing: say goodbye now, no time for anything else
  unload() {
    if (this.closed || !this.code) return
    this._chSend({ k: 'bye', from: this.me.id })
    if (this.isHost) this.backend.closeBeacon(this.code, this.secret)
  }
}
