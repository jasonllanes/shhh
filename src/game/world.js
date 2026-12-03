// Map loader + collision + navigation. The active map's data lives in the exported `world` object;
// call loadMap(id) to swap maps (it rebuilds colliders, posts, loot spots and the navigation grid).
// Coordinates: x = east, z = south. A yaw of θ means "facing (sin θ, cos θ)" (model forward is +Z).
import { mulberry32 } from './maps/util.js'
import { buildDungeonMap } from './maps/dungeon.js'
import { buildForestMap } from './maps/forest.js'
import { buildOfficeMap } from './maps/office.js'
import { TOPS } from './maps/propTops.js'
import { size as propSize } from './maps/propSizes.js'
import { applyCustomMap } from './customMap.js'

export { mulberry32 }
export let BOUNDS = 50                // playable radius
export const AGENT_R = 0.42
export const world = {}

export function loadMap(id, seed = 1, custom = null, opts = {}) {
  const variant = opts.variant === 2 ? 2 : 1                           // version 1 is the original layout of each map, version 2 a different one
  for (let attempt = 0; attempt < 12; attempt++) {
    for (const k of Object.keys(world)) delete world[k]
    Object.assign(world, { id, variant, colliders: [], posts: [], lootSpots: [], zones: [], doors: [], hides: [], gates: [] })
    const ctx = {
      world,
      circle: (x, z, r, low = false) => world.colliders.push({ type: 'circle', x, z, r, low }),
      box: (x, z, hw, hd, rot = 0, low = false) => world.colliders.push({ type: 'box', x, z, hw, hd, rot, low }),
      doorBox: (x, z, hw, hd, rot, door) => world.colliders.push({ type: 'box', x, z, hw, hd, rot, low: false, door }),
      post: (p) => world.posts.push({ id: world.posts.length, dur: [4, 9], ...p }),
      seed: seed + attempt,
      variant,
    }
    world.cfg = id === 'dungeon' ? buildDungeonMap(ctx) : id === 'office' ? buildOfficeMap(ctx) : buildForestMap(ctx)
    BOUNDS = world.cfg.bounds
    if (custom) applyCustomMap(world, custom, seed + attempt, propSize, mulberry32)       // Map Workshop changes
    fitSeats()
    // quick-reject boxes for the line-of-sight tests
    for (const c of world.colliders) {
      const r = c.type === 'circle' ? c.r : Math.hypot(c.hw, c.hd)
      c.x0 = c.x - r; c.x1 = c.x + r; c.z0 = c.z - r; c.z1 = c.z + r
    }
    bakeNav(world.cfg.navHalf)
    // everything must be reachable from the centre: free pockets that are walled in by scenery are closed off,
    // and chores / treasure that can't be walked to are dropped
    computeReach(world.cfg.center.x, world.cfg.center.z)
    for (let k = 0; k < blocked.length; k++) if (!blocked[k] && !reach[k]) blocked[k] = 1
    world.posts = world.posts.filter((p) => isReachable(p.x, p.z))
    world.lootSpots = world.lootSpots.filter((l) => isReachable(l.x, l.z))
    world.lootSpots.forEach((l, i) => { l.id = i })
    if (world.cfg.minLoot && (world.lootSpots.length < world.cfg.minLoot || world.posts.length < 28)) continue
    world.posts.forEach((p, i) => { p.id = i })
    if (opts.hides) placeHides(seed + attempt)                       // Sanity Mode: somewhere for the citizen to hide
    addStrolls(world.cfg.strollCount ?? 80)
    addGates()
    return world
  }
  throw new Error('could not generate a valid map')
}

// Every "sit" / "desk" marker finds the seat under it (chair, stool, couch, log...) and takes its real seat height, so seated
// characters rest on the cushion instead of hovering. Chairs and couches also turn the sitter to face the way the furniture faces.
const SEAT_RE = /(^|\/)(Chair|chair|Stool|stool)|couch|armchair|WoodLog|TreeStump/
const FRONT_RE = /(^|\/)(Chair|chair)|couch|armchair/
function seatHeight(key, s) {
  if (/couch|armchair/.test(key)) return 0.6 * s                  // (measured: the cushion top is ~0.62 at scale 1)
  if (key === 'dun/chair') return 0.5
  const t = TOPS[key]
  if (t) return t[0] * s
  return Math.min(0.7, propSize(key)[1] * s * 0.8)
}
function fitSeats() {
  const list = []
  const add = (key, x, y, z, yaw, s) => {
    if (!SEAT_RE.test(key)) return
    const t = TOPS[key], cs = Math.cos(yaw), sn = Math.sin(yaw)
    const sofa = /couch|armchair/.test(key)                              // (their measured top is the backrest: the seat is the front cushion, ~0.38 forward of the middle)
    const cx = !sofa && t ? t[1] * s : 0, cz = sofa ? 0.38 * s : t ? t[2] * s : 0
    list.push({ key, sofa, s, used: 0, x: x + cx * cs + cz * sn, z: z - cx * sn + cz * cs, y, yaw, h: seatHeight(key, s) })
  }
  for (const p of world.pieces || []) add(p.k, p.x, p.y, p.z, p.yaw, p.s)
  for (const p of world.dungeon?.pieces || []) add('dun/' + p.n, p.x, p.y, p.z, p.yaw, 1)
  for (const post of world.posts) {
    if (post.kind !== 'sit' && post.kind !== 'desk') continue
    let best = null, bd = 0.95
    for (const q of list) { const d = Math.hypot(q.x - post.x, q.z - post.z); if (d < bd) { bd = d; best = q } }
    if (best) {
      post.seat = best.y + best.h; if (FRONT_RE.test(best.key)) post.yaw = best.yaw
      if (best.sofa) {                                                     // sit on the cushion itself; two sitters on one couch take different places
        const off = best.key.includes('armchair') ? 0 : [0, -0.7, 0.7][best.used++ % 3] * best.s
        post.x = best.x + off * Math.cos(best.yaw); post.z = best.z - off * Math.sin(best.yaw)
      }
    }
    else post.seat = 0.3
  }
}

export function zoneAt(x, z) {
  let best = world.zones[0], bd = Infinity
  for (const zn of world.zones) { const d = Math.hypot(zn.x - x, zn.z - z); if (d < bd) { bd = d; best = zn } }
  return best ? best.name : ''
}

// =========================================================== geometry ======
export function groundHeight(x, z) {
  const d = world.dock
  if (d) {
    const dx = x - d.x, dz = z - d.z
    const lx = dx * Math.cos(d.yaw) - dz * Math.sin(d.yaw), lz = dx * Math.sin(d.yaw) + dz * Math.cos(d.yaw)
    if (Math.abs(lx) < d.w / 2 + 0.1 && Math.abs(lz) < d.len / 2) return 0.18
  }
  return world.cfg?.floorY ?? 0
}

function circleVsBox(px, pz, pr, c) {
  const cs = Math.cos(c.rot), sn = Math.sin(c.rot)
  const dx = px - c.x, dz = pz - c.z
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
  const cx = Math.max(-c.hw, Math.min(c.hw, lx)), cz = Math.max(-c.hd, Math.min(c.hd, lz))
  const ox = lx - cx, oz = lz - cz
  const d2 = ox * ox + oz * oz
  if (d2 >= pr * pr) return null
  let nx, nz, pen
  if (d2 < 1e-8) {   // centre inside the box: push out along the shallowest axis
    const px2 = c.hw - Math.abs(lx), pz2 = c.hd - Math.abs(lz)
    if (px2 < pz2) { nx = Math.sign(lx) || 1; nz = 0; pen = px2 + pr } else { nx = 0; nz = Math.sign(lz) || 1; pen = pz2 + pr }
  } else { const d = Math.sqrt(d2); nx = ox / d; nz = oz / d; pen = pr - d }
  return [nx * cs + nz * sn, -nx * sn + nz * cs, pen]
}

// Push a circle out of every collider and keep it inside the playable disc.
export function resolve(pos, r = AGENT_R) {
  for (let it = 0; it < 3; it++) {
    for (const c of world.colliders) {
      if (c.door && c.door.open) continue
      if (c.type === 'circle') {
        const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + r
        if (d < min) { const k = d < 1e-6 ? 0 : (min - d) / d; pos.x += (d < 1e-6 ? min : dx * k); pos.z += dz * k }
      } else {
        if (Math.abs(pos.x - c.x) > Math.max(c.hw, c.hd) + r + 0.1 || Math.abs(pos.z - c.z) > Math.max(c.hw, c.hd) + r + 0.1) continue
        const h = circleVsBox(pos.x, pos.z, r, c)
        if (h) { pos.x += h[0] * h[2]; pos.z += h[1] * h[2] }
      }
    }
  }
  const d = Math.hypot(pos.x, pos.z)
  if (d > BOUNDS) { pos.x *= BOUNDS / d; pos.z *= BOUNDS / d }
  return pos
}

// 2D segment against all non-low colliders: true when the view is blocked.
export function segmentBlocked(x0, z0, x1, z1, includeLow = false) {
  const dx = x1 - x0, dz = z1 - z0
  const len2 = dx * dx + dz * dz
  const sx0 = Math.min(x0, x1), sx1 = Math.max(x0, x1), sz0 = Math.min(z0, z1), sz1 = Math.max(z0, z1)
  for (const c of world.colliders) {
    if (c.low && !includeLow) continue
    if (c.door && c.door.open) continue
    if (c.x1 < sx0 || c.x0 > sx1 || c.z1 < sz0 || c.z0 > sz1) continue
    if (c.type === 'circle') {
      const t = Math.max(0, Math.min(1, ((c.x - x0) * dx + (c.z - z0) * dz) / (len2 || 1)))
      if (Math.hypot(x0 + dx * t - c.x, z0 + dz * t - c.z) < c.r) return true
    } else {
      const cs = Math.cos(c.rot), sn = Math.sin(c.rot)
      const ax = (x0 - c.x) * cs - (z0 - c.z) * sn, az = (x0 - c.x) * sn + (z0 - c.z) * cs
      const bx = (x1 - c.x) * cs - (z1 - c.z) * sn, bz = (x1 - c.x) * sn + (z1 - c.z) * cs
      let t0 = 0, t1 = 1
      const ddx = bx - ax, ddz = bz - az
      const clip = (p, q) => {
        if (Math.abs(p) < 1e-9) return q >= 0
        const t = q / p
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t }
        return true
      }
      if (clip(-ddx, ax + c.hw) && clip(ddx, c.hw - ax) && clip(-ddz, az + c.hd) && clip(ddz, c.hd - az)) return true
    }
  }
  return false
}

// Ray (origin, unit dir in XZ) distance to first non-low collider, up to maxD.
export function rayBlockDistance(ox, oz, dx, dz, maxD) {
  let lo = 0, hi = maxD
  if (!segmentBlocked(ox, oz, ox + dx * maxD, oz + dz * maxD)) return maxD
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (segmentBlocked(ox, oz, ox + dx * mid, oz + dz * mid)) hi = mid; else lo = mid
  }
  return hi
}

// ============================================================ navigation ====
let CELL = 0.8, HALF = 52, N = 130
let blocked = new Uint8Array(1), gScore = new Float32Array(1), came = new Int32Array(1), seen = new Uint32Array(1)
const toCell = (v) => Math.floor((v + HALF) / CELL)
const cellC = (i) => i * CELL - HALF + CELL / 2

function bakeNav(half) {
  HALF = half; N = Math.round((HALF * 2) / CELL)
  blocked = new Uint8Array(N * N); gScore = new Float32Array(N * N); came = new Int32Array(N * N); seen = new Uint32Array(N * N); stamp = 0
  const walk = world.cfg.walkable        // optional: restricts walking to the map's floor (dungeon)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cellC(i), z = cellC(j)
    if (Math.hypot(x, z) > BOUNDS - 0.3 && !walk) { blocked[j * N + i] = 1; continue }
    if (walk && !walk(x, z)) { blocked[j * N + i] = 1; continue }
    let b = 0
    for (const c of world.colliders) {
      if (c.door) continue
      if (c.type === 'circle') { if (Math.hypot(x - c.x, z - c.z) < c.r + AGENT_R + 0.1) { b = 1; break } }
      else if (Math.abs(x - c.x) < Math.max(c.hw, c.hd) + 1.2 && Math.abs(z - c.z) < Math.max(c.hw, c.hd) + 1.2 && circleVsBox(x, z, AGENT_R + 0.1, c)) { b = 1; break }
    }
    blocked[j * N + i] = b
  }
  // a clear lane through every doorway (the gap is only a little wider than a person)
  for (const dr of world.doors) {
    const cs = Math.cos(dr.yaw), sn = Math.sin(dr.yaw)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = cellC(i) - dr.x, dz = cellC(j) - dr.z
      if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
      if (Math.abs(lx) < 0.55 && Math.abs(lz) < 2.2) blocked[j * N + i] = 0
    }
  }
}
export const isFree = (x, z) => { const i = toCell(x), j = toCell(z); return i >= 0 && j >= 0 && i < N && j < N && !blocked[j * N + i] }

// ---------------------------------------------------------- hiding spots ----
// Sanity Mode: lockers (Office) or kegs and crates (Dungeon, Forest) the citizen can climb into. Placed on open, reachable floor away from
// treasure and doors; a locker stands against a wall and faces away from it. Seeded, so every player gets the same ones.
const HIDE_SIZE = { locker: [0.46, 0.32], keg: [0.6, 0.6], crate: [0.62, 0.62] }
function blockDisc(x, z, r) {
  for (let j = toCell(z - r - 0.5); j <= toCell(z + r + 0.5); j++) for (let i = toCell(x - r - 0.5); i <= toCell(x + r + 0.5); i++) {
    if (i < 0 || j < 0 || i >= N || j >= N) continue
    if (Math.hypot(cellC(i) - x, cellC(j) - z) < r + AGENT_R + 0.1) { blocked[j * N + i] = 1; reach[j * N + i] = 0 }
  }
}
function placeHides(seed) {
  const rnd = mulberry32((seed * 7919 + 17) >>> 0)
  const office = world.id === 'office'
  const want = world.id === 'forest' ? 8 : 6
  const posts = world.posts.filter((p) => p.kind !== 'visit' && p.kind !== 'sit' && p.kind !== 'stroll')
  for (let i = posts.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [posts[i], posts[j]] = [posts[j], posts[i]] }
  const dirs = Array.from({ length: 8 }, (_, k) => [Math.sin(k * Math.PI / 4), Math.cos(k * Math.PI / 4)])
  const openAround = (x, z) => dirs.every(([dx, dz]) => isFree(x + dx * 1.0, z + dz * 1.0) || segmentBlocked(x, z, x + dx * 1.0, z + dz * 1.0))      // not in a doorway or a pinch
  const kinds = office ? ['locker'] : ['keg', 'crate']
  // 1) the map's own kegs, barrels and crates: those are the hiding spots (nothing new is placed, they already stand there)
  const NATURAL = { keg: 'keg', barrel_large: 'keg', barrel_large_decorated: 'keg', crates_stacked: 'crate', box_large: 'crate', 'dun/barrel_large': 'keg' }
  const pcs = world.dungeon?.pieces || world.pieces || []
  const found = pcs.map((q) => ({ q, kind: NATURAL[q.n || q.k] })).filter((o) => o.kind && (o.q.s ?? 1) >= 0.7)
  for (let i = found.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [found[i], found[j]] = [found[j], found[i]] }
  for (const { q, kind } of found) {
    if (world.hides.length >= want) break
    const x = q.x, z = q.z
    if (world.hides.some((h) => Math.hypot(h.x - x, h.z - z) < 6)) continue
    if (world.lootSpots.some((l) => Math.hypot(l.x - x, l.z - z) < 2.5)) continue
    if (world.doors.some((dr) => Math.hypot(dr.x - x, dr.z - z) < 3.5)) continue
    let best = -1, bl = -1
    dirs.forEach(([dx, dz], k) => {                                       // the side with the most room in front of it
      const fx = x + dx * 1.45, fz = z + dz * 1.45
      if (!isFree(fx, fz) || !isReachable(fx, fz)) return
      const bd = rayBlockDistance(fx, fz, dx, dz, 4)
      if (bd > bl) { bl = bd; best = k }
    })
    if (best < 0 || bl < 1.5) continue
    world.hides.push({ id: world.hides.length, kind, x, z, yaw: Math.atan2(dirs[best][0], dirs[best][1]), scenery: true, exitD: 1.5 })
  }
  // 2) not enough of those on this map: add a few of our own
  for (const p of posts) {
    if (world.hides.length >= want) break
    for (let t = 0; t < 10; t++) {
      const a = rnd() * 6.283, d = 2.0 + rnd() * 1.8
      let x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d
      if (!isFree(x, z) || !isReachable(x, z) || !openAround(x, z)) continue
      if (world.hides.some((h) => Math.hypot(h.x - x, h.z - z) < 7)) continue
      if (world.lootSpots.some((l) => Math.hypot(l.x - x, l.z - z) < 3)) continue
      if (world.doors.some((dr) => Math.hypot(dr.x - x, dr.z - z) < 4.2)) continue
      if (Math.hypot(x - world.cfg.center.x, z - world.cfg.center.z) < 3) continue
      const kind = kinds[world.hides.length % kinds.length]
      let yaw
      if (kind === 'locker') {                       // against the nearest wall, facing away from it
        let wd = 1e9, wi = -1
        dirs.forEach(([dx, dz], k) => { const bd = rayBlockDistance(x, z, dx, dz, 2.2); if (bd < wd) { wd = bd; wi = k } })
        if (wd > 2.0 || wi < 0) continue
        const [wx, wz] = dirs[wi]
        x += wx * Math.max(0, wd - 0.34); z += wz * Math.max(0, wd - 0.34)
        yaw = Math.atan2(-wx, -wz)
      } else {                                       // facing the most open direction
        let best = -1, bl = -1
        dirs.forEach(([dx, dz], k) => { const bd = rayBlockDistance(x, z, dx, dz, 4); if (bd > bl + 0.01 || (Math.abs(bd - bl) < 0.01 && rnd() < 0.5)) { bl = bd; best = k } })
        if (bl < 2.4) continue
        yaw = Math.atan2(dirs[best][0], dirs[best][1])
      }
      const fx = x + Math.sin(yaw) * 1.2, fz = z + Math.cos(yaw) * 1.2
      if (!isFree(fx, fz) || !isReachable(fx, fz)) continue          // somebody must be able to stand in front of it
      const [hw, hd] = HIDE_SIZE[kind]
      world.colliders.push({ type: 'box', x, z, hw, hd, rot: yaw, low: false, hide: true })
      const c = world.colliders[world.colliders.length - 1]
      const r = Math.hypot(hw, hd); c.x0 = x - r; c.x1 = x + r; c.z0 = z - r; c.z1 = z + r
      blockDisc(x, z, Math.max(hw, hd) * 0.9)
      world.hides.push({ id: world.hides.length, kind, x, z, yaw })
      break
    }
  }
}

// Strolling waypoints so there's always somewhere to wander (unlimited capacity).
function addStrolls(count) {
  const r = mulberry32(1234)
  let n = 0, tries = 0
  while (n < count && tries++ < 4000) {
    const p = world.cfg.strollPoint(r)
    if (!isFree(p.x, p.z)) continue
    world.posts.push({ id: world.posts.length, kind: 'stroll', x: p.x, z: p.z, yaw: r() * 6.28, zone: zoneAt(p.x, p.z), dur: [0.4, 3] })
    n++
  }
}

// Where villagers can leave the map and where new ones turn up: portals (forest, dungeon) or doors (office, from cfg.gates).
// kind: 'portal' | 'door'; role: 'exit' | 'entry'; (x, z) is where it stands, (px, pz) the open ground in front of it that a villager walks to / appears at.
function addGates() {
  world.gates = []
  const clear = (x, z, r) => { for (let k = 0; k < 8; k++) if (!isFree(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)) return false; return isFree(x, z) }
  if (world.cfg.gates) {
    for (const g of world.cfg.gates) {
      const [i, j] = nearestFree(g.px ?? g.x, g.pz ?? g.z)
      world.gates.push({ kind: 'door', ...g, px: cellC(i), pz: cellC(j) })
    }
    return
  }
  const r = mulberry32(4242)
  const c = world.cfg.center, pairs = world.id === 'forest' ? 2 : 1
  const pool = world.posts.filter((p) => p.kind !== 'visit' && clear(p.x, p.z, 1.3)).map((p) => ({ x: p.x, z: p.z, d: Math.hypot(p.x - c.x, p.z - c.z) }))
  pool.sort((a, b) => b.d - a.d)
  const far = pool.slice(0, Math.max(6, Math.floor(pool.length * 0.3)))
  const picked = []
  const take = (role) => {
    const opts = far.filter((q) => picked.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 22))
    const q = (opts.length ? opts : far)[Math.floor(r() * (opts.length ? opts.length : far.length))]
    if (!q) return
    picked.push(q)
    const yaw = Math.atan2(c.x - q.x, c.z - q.z)                      // portals face the middle of the map
    world.gates.push({ kind: 'portal', role, x: q.x, z: q.z, px: q.x + Math.sin(yaw) * 1.6, pz: q.z + Math.cos(yaw) * 1.6, yaw })
  }
  for (let i = 0; i < pairs; i++) { take('exit'); take('entry') }
  for (const g of world.gates) if (!isFree(g.px, g.pz)) { g.px = g.x; g.pz = g.z }
}

// flood fill of the walkable grid from a point, to validate generated maps
let reach = new Uint8Array(1)
function computeReach(x, z) {
  reach = new Uint8Array(N * N)
  const [si, sj] = nearestFree(x, z)
  const stack = [sj * N + si]; reach[sj * N + si] = 1
  while (stack.length) {
    const cur = stack.pop(), ci = cur % N, cj = (cur / N) | 0
    for (let d = 0; d < 4; d++) {
      const ni = ci + (d === 0 ? 1 : d === 1 ? -1 : 0), nj = cj + (d === 2 ? 1 : d === 3 ? -1 : 0)
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue
      const k = nj * N + ni
      if (blocked[k] || reach[k]) continue
      reach[k] = 1; stack.push(k)
    }
  }
}
function isReachable(x, z) { const [i, j] = nearestFree(x, z); return !!reach[j * N + i] }

export function nearestFreePoint(x, z) {
  const [i, j] = nearestFree(x, z)
  return { x: cellC(i), z: cellC(j) }
}

function nearestFree(x, z) {
  const ci = toCell(x), cj = toCell(z)
  for (let r = 0; r < 14; r++) {
    let best = null, bd = Infinity
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue
      if (i < 0 || j < 0 || i >= N || j >= N || blocked[j * N + i]) continue
      const d = (i - ci) ** 2 + (j - cj) ** 2
      if (d < bd) { bd = d; best = [i, j] }
    }
    if (best) return best
  }
  return [ci, cj]
}
function gridLOS(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.35)
  for (let k = 1; k < n; k++) { if (!isFree(a.x + (dx * k) / n, a.z + (dz * k) / n)) return false }
  return true
}

class Heap {
  constructor() { this.a = [] }
  push(n, p) { const a = this.a; a.push([n, p]); let i = a.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (a[q][1] <= a[i][1]) break;[a[q], a[i]] = [a[i], a[q]]; i = q } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][1] < a[m][1]) m = l; if (r < a.length && a[r][1] < a[m][1]) m = r; if (m === i) break;[a[m], a[i]] = [a[i], a[m]]; i = m } } return top[0] }
  get size() { return this.a.length }
}
let stamp = 0
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]

// Returns an array of {x,z} waypoints (smoothed), ending exactly at (tx,tz).
export function findPath(sx, sz, tx, tz) {
  const start = nearestFree(sx, sz), goal = nearestFree(tx, tz)
  const sI = start[1] * N + start[0], gI = goal[1] * N + goal[0]
  stamp++
  const open = new Heap()
  seen[sI] = stamp; gScore[sI] = 0; came[sI] = -1
  open.push(sI, 0)
  let found = sI === gI
  let guard = 0
  while (open.size && !found && guard++ < 40000) {
    const cur = open.pop()
    if (cur === gI) { found = true; break }
    const ci = cur % N, cj = (cur / N) | 0
    for (const [di, dj, cost] of NB) {
      const ni = ci + di, nj = cj + dj
      if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue
      const ni2 = nj * N + ni
      if (blocked[ni2]) continue
      if (di && dj && (blocked[cj * N + ni] || blocked[nj * N + ci])) continue
      const g = gScore[cur] + cost
      if (seen[ni2] !== stamp || g < gScore[ni2]) {
        seen[ni2] = stamp; gScore[ni2] = g; came[ni2] = cur
        const h = Math.hypot(ni - goal[0], nj - goal[1])
        open.push(ni2, g + h * 1.05)
      }
    }
  }
  if (!found) return [{ x: tx, z: tz }]
  const raw = []
  for (let c = gI; c !== -1; c = came[c]) raw.push({ x: cellC(c % N), z: cellC((c / N) | 0) })
  raw.reverse()
  raw.push({ x: tx, z: tz })
  // string pulling
  const out = []
  let a = { x: sx, z: sz }, i = 0
  while (i < raw.length) {
    let j = raw.length - 1
    while (j > i && !gridLOS(a, raw[j])) j--
    out.push(raw[j]); a = raw[j]; i = j + 1
  }
  return out
}
