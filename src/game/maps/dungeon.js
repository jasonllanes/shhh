// The dungeon: one big rectangular hall — a perimeter wall (torches, banners, shelves), interior walls with open
// doorways dividing it into eight themed areas around a great hall in the middle. Built only from the KayKit Dungeon Pack.
// Produces colliders, chore posts, loot spots and a render list (world.dungeon.pieces) for src/game/dungeon.js.
// Coordinates: x = east, z = south. A yaw of θ means "facing (sin θ, cos θ)"; wall pieces show their brick face toward +Z.
import { mulberry32 } from './util.js'
import { LOOT_NAMES } from './lootNames.js'

const C = 4, GW = 16, GH = 12
const W = GW * C, H = GH * C
const HX = W / 2, HZ = H / 2

// collider footprints [halfWidth, halfDepth, offsetX, offsetZ, low]
const BOX = {
  table_long: [1, 2, 0, 0, true], table_medium: [1, 1, 0, 0, true], table_small: [0.5, 0.5, 0, 0, true], table_long_tablecloth: [1, 2, 0, 0, true], table_medium_tablecloth: [1, 1, 0, 0, true],
  barrel_large: [0.9, 0.9], barrel_large_decorated: [0.9, 0.9], barrel_small: [0.5, 0.5, 0, 0, true], barrel_small_stack: [0.93, 0.5], keg: [0.9, 1], keg_decorated: [1.75, 1],
  crates_stacked: [1.1, 1.1], box_large: [0.75, 0.75], box_small: [0.5, 0.5, 0, 0, true], box_stacked: [1.75, 1.85],
  chest: [0.85, 0.7, 0, 0, true], chest_gold: [0.85, 0.7, 0, 0, true], trunk_large_A: [0.75, 0.65, 0, 0, true], trunk_large_B: [0.75, 0.65, 0, 0, true], trunk_medium_A: [0.48, 0.44, 0, 0, true],
  bed_decorated: [1.3, 1.53, 0.55, -0.03, true], stool: [0.37, 0.38, 0, 0, true], chair: [0.37, 0.38, 0, 0, true],
  pillar: [0.75, 0.75], column: [0.35, 0.35, 0, 0, true], rubble_half: [1.6, 1.0], coin_stack_large: [0.7, 0.8, 0, 0, true],
}
const THEMES = ['kitchen', 'storeroom', 'barracks', 'treasury', 'library', 'armory', 'cellar', 'shrine']
const NAMES = { hall: 'Great Hall', kitchen: 'Kitchen', storeroom: 'Storeroom', barracks: 'Barracks', treasury: 'Treasury', library: 'Library', armory: 'Armory', cellar: 'Cellar', shrine: 'Shrine' }
const LOOT = {
  hall: ['compass', 'dinner'], kitchen: ['stew'], storeroom: ['silks'], barracks: ['nuggets'],
  treasury: ['goldstack', 'goldbar', 'silver'], library: ['journal', 'books'], armory: ['lantern', 'copper'], cellar: ['jar', 'magnifier'], shrine: ['blueprint', 'map'],
}
const BANNERS = ['banner_red', 'banner_blue', 'banner_green', 'banner_yellow', 'banner_shield_red', 'banner_shield_blue', 'banner_shield_green', 'banner_shield_yellow', 'banner_patternA_red', 'banner_patternB_blue', 'banner_thin_green', 'banner_triple_yellow']

export function buildDungeonMap({ world, box, post, seed, variant = 1 }) {
  const rnd = mulberry32(((seed || 1) * 2654435761 + 97) >>> 0)
  const R = (a, b) => a + rnd() * (b - a)
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[arr[i], arr[j]] = [arr[j], arr[i]] } return arr }
  const lootPool = Object.fromEntries(Object.entries(LOOT).map(([k, v]) => [k, [...v]]))

  const pieces = [], torches = [], cells = []
  const occ = []                                         // footprints already used by furniture
  const add = (n, x, z, yaw = 0, y = 0) => pieces.push({ n, x, y, z, yaw })

  function collide(n, x, z, yaw) {
    const b = BOX[n]; if (!b) return
    const [hw, hd, ox = 0, oz = 0, low = false] = b
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    box(x + ox * cs + oz * sn, z - ox * sn + oz * cs, hw, hd, yaw, low)
    occ.push({ x, z, r: Math.max(hw, hd) })
  }
  // place a piece if there is room around it; returns true when placed
  function put(n, x, z, yaw = 0, y = 0, force = false) {
    const b = BOX[n]
    if (b && !force) { const r = Math.max(b[0], b[1]); if (occ.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 1.1)) return false }
    add(n, x, z, yaw, y); collide(n, x, z, yaw)
    return true
  }

  // ------------------------------------------------------------- zones ----
  // 3 x 3 areas: the great hall in the middle, themed areas around it (open to each other, separated only by pillars)
  // version 1: nine areas of about the same size. Version 2: a huge great hall in the middle with smaller rooms around it
  const xs = variant === 2 ? [0, 4, 12, 16] : [0, 5, 11, 16], zs = variant === 2 ? [0, 3, 9, 12] : [0, 4, 8, 12]
  const themes = shuffle([...THEMES])
  const zones = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const hall = r === 1 && c === 1
    const theme = hall ? 'hall' : themes.shift()
    const x0 = xs[c] * C - HX, x1 = xs[c + 1] * C - HX, z0 = zs[r] * C - HZ, z1 = zs[r + 1] * C - HZ
    zones.push({ r, c, theme, name: NAMES[theme], x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, edgeN: r === 0, edgeS: r === 2, edgeW: c === 0, edgeE: c === 2 })
  }
  const zoneAt = (x, z) => zones.find((q) => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1) || zones[4]

  // ------------------------------------------------------------- floor ----
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = i * C - HX + C / 2, z = j * C - HZ + C / 2
    const zn = zoneAt(x, z)
    let n = 'floor_tile_large'
    if (zn.theme === 'barracks' || zn.theme === 'library') n = 'floor_wood_large_dark'
    else if (zn.theme === 'kitchen') n = 'floor_wood_large'
    else if (zn.theme === 'cellar' || zn.theme === 'storeroom') n = rnd() < 0.2 ? 'floor_dirt_large_rocky' : 'floor_dirt_large'
    else if (rnd() < 0.08) n = 'floor_tile_large_rocks'
    add(n, x, z, Math.floor(rnd() * 4) * (Math.PI / 2), 0)
    cells.push({ x, z })
  }

  // ------------------------------------------------- perimeter wall + pillars ----
  const edges = []
  for (let i = 0; i < GW; i++) {
    const x = i * C - HX + C / 2
    edges.push({ x, z: -HZ, yaw: 0, ix: 0, iz: 1 })               // north wall, brick face toward +Z (inward)
    edges.push({ x, z: HZ, yaw: Math.PI, ix: 0, iz: -1 })         // south wall
  }
  for (let j = 0; j < GH; j++) {
    const z = j * C - HZ + C / 2
    edges.push({ x: -HX, z, yaw: Math.PI / 2, ix: 1, iz: 0 })     // west wall
    edges.push({ x: HX, z, yaw: -Math.PI / 2, ix: -1, iz: 0 })    // east wall
  }
  const WALLS = [['wall', 76], ['wall_cracked', 8], ['wall_broken', 3], ['wall_window_closed', 5], ['wall_archedwindow_gated', 3], ['wall_arched', 3], ['wall_gated', 2]]
  const weighted = (list) => { let t = 0; for (const [, w] of list) t += w; let r = rnd() * t; for (const [n, w] of list) { r -= w; if (r <= 0) return n } return list[0][0] }
  for (const e of edges) {
    const zn = zoneAt(e.x + e.ix, e.z + e.iz)
    let n = weighted(WALLS)
    if ((zn.theme === 'library' || zn.theme === 'kitchen') && rnd() < 0.6) n = 'wall_shelves'
    add(n, e.x, e.z, e.yaw)
    e.piece = n; e.zone = zn
  }
  box(0, -HZ, HX + 1, 0.5, 0); box(0, HZ, HX + 1, 0.5, 0); box(-HX, 0, 0.5, HZ + 1, 0); box(HX, 0, 0.5, HZ + 1, 0)
  for (let i = 0; i <= GW; i++) for (const z of [-HZ, HZ]) { add('pillar', i * C - HX, z); box(i * C - HX, z, 0.75, 0.75, 0) }
  for (let j = 1; j < GH; j++) for (const x of [-HX, HX]) { add('pillar', x, j * C - HZ); box(x, j * C - HZ, 0.75, 0.75, 0) }
  // wall decor: torches everywhere, banners and trophies in the grander areas
  for (const e of edges) {
    const solid = e.piece === 'wall' || e.piece === 'wall_cracked' || e.piece === 'wall_arched'
    if (!solid) continue
    const tx = e.x + e.ix * 0.5, tz = e.z + e.iz * 0.5
    const along = [-e.iz, e.ix]
    if (rnd() < 0.5) {
      const off = pick([-1.2, 1.2]), px = tx + along[0] * off, pz = tz + along[1] * off
      add('torch_mounted', px, pz, e.yaw, 2.15)
      torches.push({ x: px + e.ix * 0.35, y: 2.95, z: pz + e.iz * 0.35 })
    }
    const th = e.zone.theme
    if (e.piece === 'wall' && ['hall', 'armory', 'treasury', 'barracks', 'shrine'].includes(th) && rnd() < 0.4) add(pick(BANNERS), e.x, e.z, e.yaw)
    else if (e.piece === 'wall' && th === 'armory' && rnd() < 0.5) add(pick(['sword_shield', 'sword_shield_gold']), tx, tz, e.yaw, 1.9)
  }
  // interior walls: real wall pieces along the borders between areas, each border segment with one open doorway (framed by pillars)
  const interiorPieces = []
  function borderRun(vertical, fixed, start, end) {
    const n = Math.round((end - start) / C)
    const g = 1 + Math.floor(rnd() * Math.max(1, n - 2))            // the doorway piece (never at an end)
    for (let k = 0; k < n; k++) {
      const c = start + C / 2 + k * C
      const x = vertical ? fixed : c, z = vertical ? c : fixed
      if (k === g) {
        occ.push({ x, z, r: 1.2 })                                 // keep furniture out of the doorway
        for (const off of [-C / 2, C / 2]) { const px = vertical ? fixed : c + off, pz = vertical ? c + off : fixed; if (!pieces.some((q) => q.n === 'pillar' && Math.abs(q.x - px) < 0.1 && Math.abs(q.z - pz) < 0.1)) { add('pillar', px, pz); box(px, pz, 0.75, 0.75, 0) } }
        continue
      }
      const piece = rnd() < 0.82 ? 'wall' : pick(['wall_cracked', 'wall_window_closed', 'wall_arched', 'wall_archedwindow_gated'])
      pieces.push({ n: piece, x, y: 0, z, yaw: vertical ? Math.PI / 2 : 0, int: true })
      if (vertical) box(x, z, 0.5, C / 2, 0); else box(x, z, C / 2, 0.5, 0)
      interiorPieces.push({ x, z, vertical, piece })
    }
  }
  for (const bx of [xs[1] * C - HX, xs[2] * C - HX]) for (let r = 0; r < 3; r++) borderRun(true, bx, zs[r] * C - HZ, zs[r + 1] * C - HZ)
  for (const bz of [zs[1] * C - HZ, zs[2] * C - HZ]) for (let c = 0; c < 3; c++) borderRun(false, bz, xs[c] * C - HX, xs[c + 1] * C - HX)
  for (const bx of [xs[1] * C - HX, xs[2] * C - HX]) for (const bz of [zs[1] * C - HZ, zs[2] * C - HZ]) { add('pillar', bx, bz); box(bx, bz, 0.75, 0.75, 0) }
  // torches on both faces of the interior walls
  for (const w of interiorPieces) {
    if ((w.piece !== 'wall' && w.piece !== 'wall_cracked') || rnd() > 0.32) continue
    for (const side of [1, -1]) {
      const nx = w.vertical ? side : 0, nz = w.vertical ? 0 : side
      const px = w.x + nx * 0.5, pz = w.z + nz * 0.5
      const yaw = w.vertical ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? 0 : Math.PI)
      add('torch_mounted', px, pz, yaw, 2.15)
      torches.push({ x: px + nx * 0.35, y: 2.95, z: pz + nz * 0.35 })
    }
  }

  // ---------------------------------------------------------- furnishings ----
  const loot = (kind, x, z, zone, y) => world.lootSpots.push({ id: world.lootSpots.length, kind, name: LOOT_NAMES[kind], x, z, zone, y, ped: false, ring: true })
  function scatter(zn, n, keys, tries = 80) {               // random props inside an area, kept away from its edges
    let placed = 0
    for (let t = 0; t < tries && placed < n; t++) {
      const x = R(zn.x0 + 2.4, zn.x1 - 2.4), z = R(zn.z0 + 2.4, zn.z1 - 2.4)
      if (put(pick(keys), x, z, rnd() * Math.PI * 2)) placed++
    }
  }
  function nearWall(zn, key, n, gap = 1.1) {                // props standing against the outer wall of an edge area
    let placed = 0
    for (let t = 0; t < 60 && placed < n; t++) {
      let x, z, yaw
      const corner = (zn.edgeN || zn.edgeS) && (zn.edgeW || zn.edgeE)
      const useNS = (zn.edgeN || zn.edgeS) && (!corner || rnd() < 0.5)
      if (useNS && zn.edgeN) { x = R(zn.x0 + 3, zn.x1 - 3); z = -HZ + gap + 0.5; yaw = 0 }
      else if (useNS && zn.edgeS) { x = R(zn.x0 + 3, zn.x1 - 3); z = HZ - gap - 0.5; yaw = Math.PI }
      else if (zn.edgeW) { x = -HX + gap + 0.5; z = R(zn.z0 + 3, zn.z1 - 3); yaw = Math.PI / 2 }
      else if (zn.edgeE) { x = HX - gap - 0.5; z = R(zn.z0 + 3, zn.z1 - 3); yaw = -Math.PI / 2 }
      else { x = R(zn.x0 + 3, zn.x1 - 3); z = R(zn.z0 + 3, zn.z1 - 3); yaw = rnd() * 6.28 }
      if (put(key, x, z, yaw)) placed++
    }
  }
  function lootTable(zn, extra = 0) {                       // small tables, each carrying one of the area's treasures
    for (let k = 0; k <= extra; k++) {
      const spot = lootPool[zn.theme].shift(); if (!spot) return
      for (let t = 0; t < 40; t++) {
        const x = R(zn.x0 + 3, zn.x1 - 3), z = R(zn.z0 + 3, zn.z1 - 3)
        if (!put('table_small', x, z, 0)) continue
        loot(spot, x, z, zn.name, 1.0)
        post({ kind: 'browse', x, z: z + 1.5, yaw: Math.PI, zone: zn.name, dur: [4, 9] })
        if (rnd() < 0.5) add('candle_triple', x + 0.25, z + 0.1, 0, 1.0)
        break
      }
    }
  }
  function stools(x, z, offs, zone) {
    for (const [ox, oz] of offs) if (put('stool', x + ox, z + oz, 0, 0, true)) post({ kind: 'sit', x: x + ox, z: z + oz, yaw: Math.atan2(-ox, -oz), zone, dur: [8, 18] })
  }

  for (const zn of zones) {
    const zone = zn.name
    switch (zn.theme) {
      case 'hall': {
        for (const [dx, dz] of [[-6, -3.4], [6, -3.4], [-6, 3.4], [6, 3.4]]) {
          put(pick(['table_long', 'table_long_tablecloth']), zn.cx + dx, zn.cz + dz, Math.PI / 2, 0, true)
          stools(zn.cx + dx, zn.cz + dz, [[-1.0, -1.7], [1.0, -1.7], [-1.0, 1.7], [1.0, 1.7]], zone)
        }
        const s1 = lootPool.hall.shift(), s2 = lootPool.hall.shift()
        if (s1) loot(s1, zn.cx - 6, zn.cz - 3.4 + 0.6, zone, 1.0)
        if (s2) loot(s2, zn.cx + 6, zn.cz + 3.4 - 0.6, zone, 1.0)
        for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.3; post({ kind: 'chat', x: zn.cx + Math.sin(a) * 3.0, z: zn.cz + Math.cos(a) * 3.0, yaw: a + Math.PI, zone, dur: [6, 14] }) }
        post({ kind: 'sweep', x: zn.cx, z: zn.cz - 6.2, yaw: 0.5, zone, dur: [6, 12] })
        break
      }
      case 'kitchen':
        for (let k = 0; k < 2; k++) { const x = zn.cx + (k ? 2.6 : -2.6), z = zn.cz + R(-1, 1); if (put('table_medium_tablecloth', x, z, 0)) { stools(x, z, [[-1.5, 0], [1.5, 0]], zone); post({ kind: 'browse', x, z: z + 1.7, yaw: Math.PI, zone, dur: [5, 10] }) } }
        nearWall(zn, 'barrel_large', 3); nearWall(zn, 'keg', 2); lootTable(zn)
        post({ kind: 'draw', x: zn.cx, z: zn.cz + 3, yaw: 0, zone, dur: [6, 12] })
        break
      case 'storeroom':
        scatter(zn, 8, ['crates_stacked', 'box_large', 'barrel_large', 'trunk_large_A', 'barrel_small_stack', 'box_stacked']); lootTable(zn)
        post({ kind: 'idle', x: zn.cx, z: zn.cz, yaw: 1, zone, dur: [4, 9] })
        break
      case 'barracks': {
        nearWall(zn, 'bed_decorated', 4, 2.0); lootTable(zn)
        const x = zn.cx, z = zn.cz + 0.5
        if (put('table_small', x, z, 0)) stools(x, z, [[-1.2, 0], [1.2, 0]], zone)
        nearWall(zn, 'chest', 1)
        post({ kind: 'idle', x: zn.cx, z: zn.cz - 2.5, yaw: 0, zone, dur: [5, 12] })
        break
      }
      case 'treasury': {
        nearWall(zn, 'chest_gold', 3); nearWall(zn, 'coin_stack_large', 2); nearWall(zn, 'chest', 1)
        const x = zn.cx, z = zn.cz
        if (put('table_medium', x, z, 0)) { const s1 = lootPool.treasury.shift(); if (s1) loot(s1, x, z, zone, 1.0); post({ kind: 'browse', x, z: z + 1.7, yaw: Math.PI, zone, dur: [5, 10] }) }
        lootTable(zn, 1)
        break
      }
      case 'library':
        lootTable(zn)
        for (let k = 0; k < 2; k++) { const x = zn.cx + (k ? 3 : -3), z = zn.cz + R(-1.5, 1.5); if (put('table_small', x, z, 0)) { put('chair', x + 1.0, z, -Math.PI / 2, 0, true); post({ kind: 'sit', x: x + 1.0, z, yaw: -Math.PI / 2, zone, dur: [8, 16] }) } }
        for (const e of edges) if (e.zone === zn && e.piece === 'wall_shelves' && rnd() < 0.7) post({ kind: 'read', x: e.x + e.ix * 1.7, z: e.z + e.iz * 1.7, yaw: Math.atan2(-e.ix, -e.iz), zone, dur: [6, 12] })
        scatter(zn, 2, ['box_small', 'trunk_medium_A'])
        break
      case 'armory':
        lootTable(zn, 1); nearWall(zn, 'barrel_large_decorated', 2); nearWall(zn, 'crates_stacked', 2)
        if (put('table_long', zn.cx, zn.cz, Math.PI / 2)) post({ kind: 'browse', x: zn.cx, z: zn.cz + 2.8, yaw: Math.PI, zone, dur: [5, 10] })
        break
      case 'cellar':
        lootTable(zn); nearWall(zn, 'keg', 3); nearWall(zn, 'keg_decorated', 1); scatter(zn, 4, ['barrel_large', 'rubble_half', 'barrel_small_stack'])
        post({ kind: 'draw', x: zn.cx, z: zn.cz + 2.5, yaw: 0, zone, dur: [6, 12] })
        break
      case 'shrine':
        lootTable(zn, 1)
        for (const [dx, dz] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) { if (put('column', zn.cx + dx, zn.cz + dz, 0, 0, true)) { add('candle_lit', zn.cx + dx, zn.cz + dz, 0, 1.4); post({ kind: 'idle', x: zn.cx + dx * 0.7, z: zn.cz + dz * 0.7, yaw: Math.atan2(dx, dz), zone, dur: [5, 10] }) } }
        post({ kind: 'read', x: zn.cx, z: zn.cz + 2.2, yaw: Math.PI, zone, dur: [6, 12] })
        break
      default: break
    }
    post({ kind: 'sweep', x: zn.cx + R(-3, 3), z: zn.cz + R(-2, 2), yaw: R(0, 6.28), zone, dur: [6, 12] })
  }

  world.zones = zones.map((q) => ({ name: q.name, x: q.cx, z: q.cz }))
  world.dungeon = { pieces, torches, cells, rooms: zones.map((q) => ({ name: q.name, theme: q.theme, x: q.cx, z: q.cz })), C }

  const hall = zones[4]
  const walkable = (x, z) => Math.abs(x) < HX - 0.6 && Math.abs(z) < HZ - 0.6
  return {
    id: 'dungeon',
    bounds: 60,
    navHalf: 40,
    center: { x: 0, z: 0 },
    floorY: 0.02,
    cam: { pitch: 0.3, dist: 5.2, pitchRange: [0.3, 0.3], distRange: [5.2, 5.2], noIndoor: true },     // fixed angle: no zooming out or tilting up to see over the walls into other rooms
    walkable,
    minLoot: 9,
    policeSpawn: (i, n) => { const a = (i / Math.max(1, n)) * 6.28 + rnd(); return { x: hall.cx + Math.sin(a) * 4, z: hall.cz + Math.cos(a) * 4 } },
    strollPoint: (r) => ({ x: (r() * 2 - 1) * (HX - 3), z: (r() * 2 - 1) * (HZ - 3) }),
    strollCount: 90,
  }
}
