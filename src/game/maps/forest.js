// Procedural forest: a campfire clearing in the middle and nine points of interest scattered around it on winding
// trails, all inside a dense mixed forest. Built from the KayKit / Quaternius nature packs and the "Map Objects" packs.
// Coordinates: x = east, z = south. A yaw of θ means "facing (sin θ, cos θ)".
import { mulberry32, yawTo, ang } from './util.js'
import { LOOT_NAMES } from './lootNames.js'
import { buildHouse, buildStall, toWorld } from './structures.js'
import { size } from './propSizes.js'
import { GREEN_TREES, AUTUMN_TREES, DEAD_TREES, BUSHES, ROCKS, DECOR, treeScale as treeScaleOf, hugRadius } from './scatter.js'

const TAU = Math.PI * 2
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function buildForestMap({ world, circle, box, doorBox, post, seed, variant = 1 }) {
  const rnd = mulberry32(((seed || 1) * 1597334677 + 31) >>> 0)
  const R = (a, b) => a + rnd() * (b - a)
  const RI = (a, b) => Math.floor(R(a, b + 1))
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[arr[i], arr[j]] = [arr[j], arr[i]] } return arr }

  Object.assign(world, {
    houses: [], stalls: [], paths: [], rocks: [], logs: [], benches: [], lamps: [], trees: [],
    pond: null, dock: null, fire: { x: 0, z: 0 }, fires: [], lilies: [],
    pieces: [],
  })
  const pieces = world.pieces
  const phase = R(0, 100)
  const biomeAutumn = (x, z) => Math.sin(x * 0.045 + phase) + Math.cos(z * 0.052 + phase * 1.7) + Math.sin((x + z) * 0.03 + phase * 0.6) > (variant === 2 ? -0.7 : 1.25)          // (version 2: an autumn forest, mostly red and gold)
  const emit = (k, x, z, yaw = 0, s = 1, y = 0, extra) => pieces.push({ k, x, y, z, yaw, s, ...extra })
  const api = { emit, box, doorBox, doors: world.doors }

  // a model (+ a collider that hugs its real footprint)
  function prop(key, x, z, yaw = 0, s = 1, { y = 0, col = true } = {}) {
    pieces.push({ k: key, x, y, z, yaw, s })
    if (!col) return
    const [w, h, d] = size(key)
    box(x, z, (w * s) / 2 * 0.92, (d * s) / 2 * 0.92, yaw, h * s < 0.95)
  }
  const lamp = (x, z) => { emit('furn/lamp_standing', x, z, 0, 1.0); circle(x, z, 0.3) }
  // a sleeping spot: two bedrolls and a crate (replaces tents)
  function camp(x, z, yaw) {
    const put = (key, lx, lz, lyaw, sc) => { const q = toWorld({ x, z, yaw }, lx, lz); emit(key, q.x, q.z, yaw + lyaw, sc) }
    put('dun/bed_floor', -0.95, 0, 0, 1); put('dun/bed_floor', 0.95, 0, 0, 1); put('rest/crate', 0, 2.1, 0.4, 0.5)
    box(x, z, 1.75, 1.6, yaw, true)
  }
  function fireRing(x, z) { for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; emit(`q/Rock_${(i % 5) + 2}`, x + Math.sin(a) * 0.95, z + Math.cos(a) * 0.95, rnd() * 6, 1.1) } }
  const loot = (kind, x, z, zone, y, ped = false, extra) => world.lootSpots.push({ id: world.lootSpots.length, kind, name: LOOT_NAMES[kind], x, z, zone, y, ped, ring: true, ...extra })
  const local = (c, lx, lz) => ({ x: c.x + lx * Math.cos(c.rot) + lz * Math.sin(c.rot), z: c.z - lx * Math.sin(c.rot) + lz * Math.cos(c.rot) })

  // ------------------------------------------------------ where things go ----
  const hub = { name: 'Campsite', x: 0, z: 0, r: 10.5 }
  const ringR = R(30, 34)
  const a0 = R(0, TAU)
  const KINDS = shuffle(['lumber', 'forge', 'lake', 'cabinA', 'cabinB', 'market', 'picnic', 'stones', 'camp2'])
  const pois = KINDS.map((kind, i) => {
    const a = a0 + (i / KINDS.length) * TAU + R(-0.1, 0.1), rr = ringR + R(-2.5, 2.5)
    // version 2 spreads the places out along a wide oval (east-west) instead of a ring
    const x = Math.sin(a) * rr * (variant === 2 ? 1.22 : 1), z = Math.cos(a) * rr * (variant === 2 ? 0.74 : 1)
    return { kind, x, z, rot: yawTo(x, z, 0, 0), r: kind === 'lake' ? 11 : 8.5, name: '' }
  })

  // ----------------------------------------------------------- the hub ----
  {
    circle(0, 0, 0.9); fireRing(0, 0)
    const logs = 5
    for (let i = 0; i < logs; i++) {
      const a = (i / logs) * TAU + 0.4, x = Math.sin(a) * 3.3, z = Math.cos(a) * 3.3
      const yaw = a + Math.PI / 2
      prop(i % 2 ? 'q/WoodLog' : 'q/WoodLog_Moss', x, z, yaw, 1.1)
      world.logs.push({ x, z, yaw })
      post({ kind: 'sit', x, z, yaw: a + Math.PI, zone: hub.name, dur: [8, 18] })
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.9; post({ kind: 'chat', x: Math.sin(a) * 5.6, z: Math.cos(a) * 5.6, yaw: a + Math.PI, zone: hub.name, dur: [6, 14] }) }
    // tents
    for (let i = 0; i < 2; i++) {
      const a = a0 + 0.5 + i * 2.6, x = Math.sin(a) * 8.3, z = Math.cos(a) * 8.3
      camp(x, z, a + Math.PI)
      post({ kind: 'idle', x: x + Math.sin(a + Math.PI) * 2.6, z: z + Math.cos(a + Math.PI) * 2.6, yaw: a, zone: hub.name, dur: [4, 9] })
    }
    // camp kitchen table
    const tc = { x: Math.sin(a0 + 3.9) * 7.4, z: Math.cos(a0 + 3.9) * 7.4, rot: a0 + 3.9 + Math.PI }
    prop('furn/table_medium_long', tc.x, tc.z, tc.rot, 1)
    loot('dinner', tc.x, tc.z, hub.name, 1.0)
    for (const [lx, lz] of [[-1.7, 0.8], [-1.7, -0.8], [1.7, 0.8], [1.7, -0.8]]) {
      const p = local({ ...tc, rot: tc.rot }, lx, lz)
      prop('furn/chair_stool_wood', p.x, p.z, 0, 0.9)
      post({ kind: 'sit', x: p.x, z: p.z, yaw: yawTo(p.x, p.z, tc.x, tc.z), zone: hub.name, dur: [8, 16] })
    }
    post({ kind: 'sweep', x: 5.3, z: -2.2, yaw: 1.2, zone: hub.name, dur: [6, 12] })
    post({ kind: 'read', x: -4.5, z: 5.8, yaw: 0.5, zone: hub.name, dur: [5, 9] })
    lamp(Math.sin(a0 + 5.2) * 6.2, Math.cos(a0 + 5.2) * 6.2); lamp(Math.sin(a0 + 2.1) * 6.4, Math.cos(a0 + 2.1) * 6.4)
    loot('lantern', Math.sin(a0 + 5.2) * 6.2 + 1.4, Math.cos(a0 + 5.2) * 6.2, hub.name, 0.0, false)
  }

  // -------------------------------------------------------------- POIs ----
  function house(c, nx, nz, roof, zone) {
    const yaw = Math.round(c.rot / (Math.PI / 2)) * (Math.PI / 2)
    const h = { x: c.x, z: c.z, nx, nz, yaw, roof, variant: world.houses.length + 2, index: world.houses.length }
    const b = buildHouse(h, api, rnd)
    h.w = b.w; h.d = b.d; h.door = b.door; h.slots = b.slots; h.inside = b.inside; h.doorObj = b.doorObj
    h.front = (lx, dz) => toWorld(h, lx, h.d / 2 + dz)
    world.houses.push(h)
    post({ kind: 'visit', x: h.door.x, z: h.door.z, yaw, zone, dur: [7, 16], house: world.houses.length - 1 })
    return h
  }
  const zones = [{ name: hub.name, x: 0, z: 0 }]
  for (const p of pois) {
    const c = { x: p.x, z: p.z, rot: p.rot }
    switch (p.kind) {
      case 'lumber': {
        p.name = 'Lumber Camp'
        for (const [lx, lz, key, s] of [[-3, -2, 'res/Wood_Log_Stack', 1.2], [-3, 0.8, 'res/Wood_Log_Stack', 1.2], [3, -2.5, 'res/Wood_Planks_Stack_Large', 1.1], [3.2, 0.2, 'res/Wood_Planks_Stack_Medium', 1.1], [0.5, -3.4, 'res/Pallet_Wood', 1]]) {
          const q = local(c, lx, lz); prop(key, q.x, q.z, c.rot + (rnd() - 0.5) * 0.4, s)
        }
        const t = local(c, 3.2, 0.2); loot('blueprint', t.x, t.z, p.name, 0.62 * 1.1)
        const t2 = local(c, 0.5, -3.4); loot('goldbar', t2.x, t2.z, p.name, 0.3)
        for (const [lx, lz] of [[-0.5, 2.2], [1.8, 3.2], [-2.6, 3.4]]) {
          const q = local(c, lx, lz); prop('q/TreeStump', q.x, q.z, rnd() * TAU, 1.5)
          post({ kind: 'chop', x: q.x + Math.sin(c.rot) * 1.3, z: q.z + Math.cos(c.rot) * 1.3, yaw: c.rot + Math.PI, zone: p.name, dur: [8, 16] })
        }
        const b = local(c, 5.2, 3.2); prop('rpg/bucket_metal', b.x, b.z, 0, 0.8)
        post({ kind: 'sit', x: local(c, -4.8, 2.6).x, z: local(c, -4.8, 2.6).z, yaw: c.rot, zone: p.name, dur: [8, 16] })
        post({ kind: 'idle', x: local(c, 0, 0.6).x, z: local(c, 0, 0.6).z, yaw: c.rot + 1, zone: p.name, dur: [4, 9] })
        break
      }
      case 'forge': {
        p.name = 'Old Forge'
        const an = local(c, -1.5, -1.5), gs = local(c, 2.6, -2.2)
        prop('rpg/anvil', an.x, an.z, c.rot, 1.3)
        prop('rpg/grindstone', gs.x, gs.z, c.rot + Math.PI, 1.1)
        for (const [lx, lz, key, s] of [[-4.2, -2, 'res/Fuel_A_Barrels', 1], [-3.2, 1.8, 'res/Fuel_B_Barrel', 1], [4.4, 0.6, 'res/Stone_Bricks_Stack_Medium', 1.1], [4.4, 2.6, 'res/Stone_Bricks_Stack_Small', 1.1], [0.6, -4.2, 'res/Fuel_C_Barrel', 1]]) {
          const q = local(c, lx, lz); prop(key, q.x, q.z, c.rot + (rnd() - 0.5) * 0.5, s)
        }
        const tb = local(c, 0.4, 2.8); prop('furn/table_medium', tb.x, tb.z, c.rot, 1)
        loot('nuggets', an.x, an.z, p.name, 0.8 * 1.3)
        loot('copper', tb.x, tb.z, p.name, 1.0)
        post({ kind: 'chop', x: an.x + Math.sin(c.rot) * 1.5, z: an.z + Math.cos(c.rot) * 1.5, yaw: c.rot + Math.PI, zone: p.name, dur: [8, 16] })
        post({ kind: 'draw', x: gs.x + Math.sin(c.rot) * 2.0, z: gs.z + Math.cos(c.rot) * 2.0, yaw: c.rot + Math.PI, zone: p.name, dur: [6, 12] })
        post({ kind: 'browse', x: tb.x + Math.sin(c.rot) * 1.7, z: tb.z + Math.cos(c.rot) * 1.7, yaw: c.rot + Math.PI, zone: p.name, dur: [5, 10] })
        post({ kind: 'idle', x: local(c, 2.5, 3.6).x, z: local(c, 2.5, 3.6).z, yaw: c.rot, zone: p.name, dur: [4, 9] })
        break
      }
      case 'lake': {
        p.name = 'Mirror Lake'
        const pd = { x: p.x, z: p.z, r: 6 }
        world.pond = pd
        const dockDir = yawTo(pd.x, pd.z, 0, 0), ringRad = pd.r + 1.5
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU
          const bearing = Math.atan2(Math.cos(a), Math.sin(a))
          if (Math.abs(wrapA(bearing - dockDir)) < ang(26)) continue
          const x = pd.x + Math.cos(a) * ringRad, z = pd.z + Math.sin(a) * ringRad
          const key = pick(['q/Rock_Moss_1', 'q/Rock_Moss_2', 'q/Rock_Moss_3', 'q/Rock_Moss_4', 'q/Rock_5']), sc = R(1.6, 2.2)
          emit(key, x, z, rnd() * TAU, sc)
          circle(x, z, hugRadius(key, sc))
        }
        const sx = Math.sin(dockDir), sz = Math.cos(dockDir)
        world.dock = { x: pd.x + sx * (pd.r - 0.5 + 1.4), z: pd.z + sz * (pd.r - 0.5 + 1.4), yaw: dockDir, len: 10, w: 2 }
        for (let i = 0; i < 5; i++) { const o = (i - 2) * 2.0; emit('res/Pallet_Wood', world.dock.x + sx * o, world.dock.z + sz * o, dockDir, 1.3, -0.21) }
        post({ kind: 'fish', x: pd.x + sx * (pd.r - 2.2), z: pd.z + sz * (pd.r - 2.2), yaw: dockDir + Math.PI, zone: p.name, dur: [10, 22] })
        post({ kind: 'idle', x: pd.x + sx * (pd.r + 3.8) + sz * 2.6, z: pd.z + sz * (pd.r + 3.8) - sx * 2.6, yaw: dockDir + Math.PI, zone: p.name, dur: [5, 10] })
        post({ kind: 'sit', x: pd.x + sx * (pd.r + 4.2) - sz * 3.0, z: pd.z + sz * (pd.r + 4.2) + sx * 3.0, yaw: dockDir + Math.PI, zone: p.name, dur: [8, 16] })
        loot('goldstack', pd.x + sx * (pd.r + 0.9) + sz * 0.55, pd.z + sz * (pd.r + 0.9) - sx * 0.55, p.name, 0.18)
        for (let i = 0; i < 7; i++) { const a = R(0, TAU), d = R(0, pd.r - 1.6); emit('q/Lilypad', pd.x + Math.cos(a) * d, pd.z + Math.sin(a) * d, rnd() * 6, 1.0, 0.1) }
        p.r = 11
        break
      }
      case 'cabinA': case 'cabinB': {
        const A = p.kind === 'cabinA'
        p.name = A ? 'Birch Cabin' : 'Pine Cabin'
        const h = house(c, A ? 3 : 2, 2, A ? '#d96b8f' : '#6fb98f', p.name)
        const sx = Math.sin(h.yaw), sz = Math.cos(h.yaw)
        h.slots.forEach((sl, k) => loot(k === 0 ? (A ? 'portrait' : 'lamp') : (A ? 'books' : 'journal'), sl.x, sl.z, p.name + ' · inside', sl.y, false, { house: h.index, inside: true }))
        prop('q/WoodLog', h.x - Math.cos(h.yaw) * (h.w / 2 + 2) + sx * 0.5, h.z + Math.sin(h.yaw) * (h.w / 2 + 2) + sz * 0.5, h.yaw + Math.PI / 2, 0.9)
        const wl = h.front(-(h.w / 2 + 1.4), 1.8); prop('res/Wood_Log_Stack', wl.x, wl.z, c.rot, 0.9)
        post({ kind: 'sit', x: h.door.x - sz * 1.8, z: h.door.z + sx * 1.8, yaw: h.yaw, zone: p.name, dur: [8, 16] })
        post({ kind: 'sweep', x: h.door.x + sx * 1.8 + sz * 2.4, z: h.door.z + sz * 1.8 - sx * 2.4, yaw: 2, zone: p.name, dur: [6, 12] })
        post({ kind: 'idle', x: h.door.x + sx * 3.4, z: h.door.z + sz * 3.4, yaw: h.yaw + Math.PI, zone: p.name, dur: [4, 9] })
        break
      }
      case 'market': {
        p.name = 'Trader Row'
        for (let i = 0; i < 3; i++) {
          const q = local(c, (i - 1) * 5.4, 0)
          const yaw = c.rot
          const stall = { x: q.x, z: q.z, yaw }
          world.stalls.push(stall)
          const sb = buildStall(stall, emit, rnd)
          box(q.x, q.z, sb.hw, sb.hd, yaw)
          const f = { x: q.x + Math.sin(yaw) * 2.4, z: q.z + Math.cos(yaw) * 2.4 }
          post({ kind: 'browse', x: f.x, z: f.z, yaw: yaw + Math.PI, zone: p.name, dur: [5, 11] })
          if (i === 0) { const l = toWorld(stall, -1.0, 0); loot('silks', l.x, l.z, p.name, 1.0) }
          if (i === 2) { const l = toWorld(stall, 1.0, 0); loot('compass', l.x, l.z, p.name, 1.0) }
        }
        post({ kind: 'idle', x: local(c, 0, 4.6).x, z: local(c, 0, 4.6).z, yaw: c.rot + Math.PI, zone: p.name, dur: [4, 9] })
        break
      }
      case 'picnic': {
        p.name = 'Picnic Meadow'
        prop('furn/rug_rectangle_stripes_A', c.x, c.z, c.rot, 1.7, { col: false })
        prop('furn/table_medium_long', c.x, c.z, c.rot, 1)
        loot('stew', local(c, -0.7, 0).x, local(c, -0.7, 0).z, p.name, 1.0)
        loot('jar', local(c, 0.8, 0).x, local(c, 0.8, 0).z, p.name, 1.0)
        for (const [lx, lz] of [[-1.7, 0.8], [-1.7, -0.8], [1.7, 0.8], [1.7, -0.8]]) {
          const q = local(c, lx, lz); prop('furn/chair_stool_wood', q.x, q.z, 0, 0.9)
          post({ kind: 'sit', x: q.x, z: q.z, yaw: yawTo(q.x, q.z, c.x, c.z), zone: p.name, dur: [8, 16] })
        }
        const ar = local(c, 0, 3.2); prop('furn/armchair', ar.x, ar.z, c.rot + Math.PI, 1)
        post({ kind: 'sit', x: ar.x, z: ar.z, yaw: c.rot + Math.PI, zone: p.name, dur: [8, 16] })
        post({ kind: 'browse', x: local(c, 0, -2.5).x, z: local(c, 0, -2.5).z, yaw: c.rot, zone: p.name, dur: [5, 10] })
        const lp = local(c, 3.8, -2.2); lamp(lp.x, lp.z)
        break
      }
      case 'stones': {
        p.name = 'Standing Stones'
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU + c.rot, x = c.x + Math.sin(a) * 5, z = c.z + Math.cos(a) * 5
          if (Math.abs(wrapA(a - (c.rot))) < 0.45) continue                 // keep the side that faces the camp open
          const key = pick(['q/Rock_Moss_6', 'q/Rock_Moss_7', 'q/Rock_6', 'q/Rock_7']), sc = R(2.6, 3.4)
          emit(key, x, z, rnd() * TAU, sc); circle(x, z, hugRadius(key, sc))
        }
        prop('res/Stone_Bricks_Stack_Medium', c.x, c.z, c.rot, 1.2)
        loot('goldstack', c.x, c.z, p.name, 0.63 * 1.2)
        loot('map', local(c, 0, 2.6).x, local(c, 0, 2.6).z, p.name, 0.0)
        world.lootSpots[world.lootSpots.length - 1].y = 0.0
        post({ kind: 'read', x: local(c, 0, 3.8).x, z: local(c, 0, 3.8).z, yaw: c.rot + Math.PI, zone: p.name, dur: [6, 12] })
        post({ kind: 'idle', x: local(c, 2.6, 2.2).x, z: local(c, 2.6, 2.2).z, yaw: c.rot + 2.5, zone: p.name, dur: [4, 9] })
        post({ kind: 'idle', x: local(c, -2.6, 2.2).x, z: local(c, -2.6, 2.2).z, yaw: c.rot - 2.5, zone: p.name, dur: [4, 9] })
        break
      }
      case 'camp2': {
        p.name = 'Hunters’ Camp'
        camp(c.x, c.z, c.rot)
        const t2 = local(c, 4.6, 1.5); camp(t2.x, t2.z, c.rot + 0.4)
        const fire = local(c, -1.2, 5); circle(fire.x, fire.z, 0.7); fireRing(fire.x, fire.z); world.fires.push({ x: fire.x, z: fire.z })
        for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; const lx = fire.x + Math.sin(a) * 2.4, lz = fire.z + Math.cos(a) * 2.4; prop('q/WoodLog', lx, lz, a + Math.PI / 2, 0.8); post({ kind: 'sit', x: lx, z: lz, yaw: a + Math.PI, zone: p.name, dur: [8, 16] }) }
        const cr = local(c, -4.4, 0.5); prop('rest/crate', cr.x, cr.z, c.rot, 0.55)
        loot('magnifier', cr.x, cr.z, p.name, 0.8 * 0.55)
        post({ kind: 'idle', x: local(c, 0, 3.0).x, z: local(c, 0, 3.0).z, yaw: c.rot, zone: p.name, dur: [4, 9] })
        post({ kind: 'chat', x: local(c, 3.0, 4.4).x, z: local(c, 3.0, 4.4).z, yaw: c.rot + 2, zone: p.name, dur: [6, 12] })
        post({ kind: 'sweep', x: local(c, -3, -2.5).x, z: local(c, -3, -2.5).z, yaw: 0.7, zone: p.name, dur: [6, 12] })
        break
      }
      default: break
    }
    zones.push({ name: p.name, x: p.x, z: p.z })
  }
  world.zones = zones

  // ------------------------------------------------------------ trails ----
  const trails = []
  const trail = (x1, z1, x2, z2, w) => { world.paths.push({ x1, z1, x2, z2, w }); trails.push({ x1, z1, x2, z2, w }) }
  for (const p of pois) {
    const d = Math.hypot(p.x, p.z), ux = p.x / d, uz = p.z / d
    const sx = ux * 6, sz = uz * 6                                       // leave the hub clearing
    const ex = p.x - ux * (p.r * 0.45), ez = p.z - uz * (p.r * 0.45)      // arrive at the POI's near edge
    const off = R(-5, 5), mx = (sx + ex) / 2 - uz * off, mz = (sz + ez) / 2 + ux * off
    trail(sx, sz, mx, mz, 2.6); trail(mx, mz, ex, ez, 2.6)
    p.entry = { x: ex, z: ez }
  }
  for (let k = 0; k < 3; k++) {
    const i = RI(0, pois.length - 1), a = pois[i], b = pois[(i + 1) % pois.length]
    trail(a.entry.x, a.entry.z, b.entry.x, b.entry.z, 2.2)
  }

  // ------------------------------------------------------- the forest ----
  const segDist = (x, z, t) => {
    const vx = t.x2 - t.x1, vz = t.z2 - t.z1, u = Math.max(0, Math.min(1, ((x - t.x1) * vx + (z - t.z1) * vz) / (vx * vx + vz * vz)))
    return Math.hypot(x - t.x1 - vx * u, z - t.z1 - vz * u)
  }
  const clear = (x, z, pad) => {
    if (Math.hypot(x, z) < hub.r + pad) return false
    for (const p of pois) if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return false
    for (const t of trails) if (segDist(x, z, t) < t.w / 2 + pad) return false
    if (world.pond && Math.hypot(x - world.pond.x, z - world.pond.z) < world.pond.r + 3) return false
    for (const c of world.colliders) {
      if (c.type === 'circle') { if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return false }
      else if (Math.hypot(c.x - x, c.z - z) < Math.max(c.hw, c.hd) + pad) return false
    }
    return true
  }
  // groves: pine stands, birch groves, broad-leaf woods and autumn patches, with the odd dead tree
  const PINES = GREEN_TREES.filter((k) => k.includes('PineTree') || k === 'k/Tree_4_A_Color1' || k === 'k/Tree_4_B_Color1')
  const BIRCH = GREEN_TREES.filter((k) => k.includes('BirchTree'))
  const BROAD = GREEN_TREES.filter((k) => k.includes('CommonTree') || k.includes('Willow') || /k\/Tree_[123]/.test(k))
  const ph2 = R(0, 100), ph3 = R(0, 100)
  const grove = (x, z) => Math.sin(x * 0.06 + ph2) + Math.cos(z * 0.07 + ph3) + 0.6 * Math.sin((x - z) * 0.045 + ph2)
  const treeKey = (x, z) => {
    const r = rnd()
    if (r < 0.035) return pick(DEAD_TREES)
    if (biomeAutumn(x, z)) return pick(AUTUMN_TREES)
    const g = grove(x, z)
    if (g < -0.7) return r < 0.8 ? pick(PINES) : pick(BROAD)
    if (g > 0.9) return r < 0.8 ? pick(BIRCH) : pick(BROAD)
    if (g > 0.2) return r < 0.75 ? pick(BROAD) : pick(GREEN_TREES)
    return pick(GREEN_TREES)
  }
  const treeScale = (key) => (key.includes('Bare') ? R(1.2, 1.7) : treeScaleOf(key, R))
  const placed = []
  for (let tries = 0; placed.length < 480 && tries < 26000; tries++) {
    const a = R(0, TAU), r = Math.sqrt(R(0, 1)) * 53
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (!clear(x, z, 1.5)) continue
    if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < 2.6)) continue
    const key = treeKey(x, z), sc = treeScale(key)
    placed.push({ x, z })
    pieces.push({ k: key, x, y: 0, z, yaw: rnd() * TAU, s: sc })
    circle(x, z, 0.3 + 0.1 * sc)
    world.trees.push({ x, z, s: sc })
  }
  // the dense woods around the playable area
  for (let i = 0; i < 520; i++) {
    const a = R(0, TAU), r = R(54, 86)
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const key = treeKey(x, z)
    pieces.push({ k: key, x, y: 0, z, yaw: rnd() * TAU, s: treeScale(key) * R(1.0, 1.35) })
  }
  // undergrowth: bushes (often in clumps of two or three), rocks, fallen logs and stumps
  for (let tries = 0, n = 0; n < 260 && tries < 9000; tries++) {
    const a = R(0, TAU), r = Math.sqrt(R(0, 1)) * 53
    let x = Math.cos(a) * r, z = Math.sin(a) * r
    const clump = rnd() < 0.4 ? 3 : 1
    for (let k = 0; k < clump; k++) {
      const key = pick(BUSHES), sc = key.startsWith('k/') ? R(1.6, 2.3) : R(0.9, 1.5)
      const px = x + (k ? R(-1.6, 1.6) : 0), pz = z + (k ? R(-1.6, 1.6) : 0)
      if (!clear(px, pz, 0.7 + hugRadius(key, sc))) continue
      pieces.push({ k: key, x: px, y: 0, z: pz, yaw: rnd() * TAU, s: sc }); circle(px, pz, hugRadius(key, sc), true); n++
    }
  }
  for (let tries = 0, n = 0; n < 90 && tries < 5000; tries++) {
    const a = R(0, TAU), r = Math.sqrt(R(0, 1)) * 53
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const key = pick(ROCKS), sc = key.startsWith('k/') ? R(1.8, 3) : R(1.6, 3.4)
    if (!clear(x, z, 1.0 + hugRadius(key, sc))) continue
    pieces.push({ k: key, x, y: 0, z, yaw: rnd() * TAU, s: sc }); circle(x, z, hugRadius(key, sc)); n++
  }
  for (let tries = 0, n = 0; n < 34 && tries < 3000; tries++) {
    const a = R(0, TAU), r = Math.sqrt(R(0, 1)) * 52
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (!clear(x, z, 1.7)) continue
    const key = pick(['q/WoodLog', 'q/WoodLog_Moss', 'q/TreeStump', 'q/TreeStump_Moss', 'q/WoodLog'])
    prop(key.replace('_Moss', ''), x, z, rnd() * TAU, 1.3); n++
  }
  // barricades: short runs of dungeon barriers, plus piles of planks, pallets, logs and rubble
  let runs = 0
  for (let tries = 0; runs < 22 && tries < 4000; tries++) {
    const a = R(0, TAU), r = R(14, 50)
    const x0 = Math.cos(a) * r, z0 = Math.sin(a) * r
    const ang2 = R(0, TAU), n = 3 + Math.floor(rnd() * 3), len = 3.0
    const segs = []
    let ok = true
    for (let i = 0; i < n && ok; i++) {
      const cx = x0 + Math.cos(ang2) * len * i, cz = z0 - Math.sin(ang2) * len * i
      if (!clear(cx, cz, 1.3)) ok = false
      segs.push([cx, cz])
    }
    if (!ok) continue
    for (const [cx, cz] of segs) { emit('dun/barrier', cx, cz, ang2, 0.75); box(cx, cz, len / 2, 0.22, ang2, true) }
    runs++
  }
  for (let tries = 0, n = 0; n < 40 && tries < 6000; tries++) {
    const a = R(0, TAU), r = R(10, 51)
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const key = pick(['res/Wood_Planks_Stack_Medium', 'res/Wood_Planks_Stack_Large', 'res/Pallet_Wood', 'res/Wood_Log_Stack', 'dun/rubble_half', 'res/Stone_Bricks_Stack_Medium', 'dun/barrel_large', 'rest/crate'])
    const sc = key.startsWith('dun/rubble') ? 0.7 : key === 'rest/crate' ? 0.55 : key === 'dun/barrel_large' ? 0.8 : R(0.9, 1.2)
    const [fw, , fd] = size(key)
    if (!clear(x, z, 1.2 + Math.max(fw, fd) * sc / 2)) continue
    prop(key, x, z, rnd() * TAU, sc); n++
  }
  // ground cover: flowers, plants and grass tufts (no collision)
  for (let i = 0; i < 1100; i++) {
    const a = R(0, TAU), r = Math.sqrt(R(0, 1)) * 62
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    let onTrail = false
    for (const t of trails) if (segDist(x, z, t) < t.w / 2 + 0.2) { onTrail = true; break }
    if (onTrail || (world.pond && Math.hypot(x - world.pond.x, z - world.pond.z) < world.pond.r + 1.5)) continue
    const key = pick(DECOR)
    pieces.push({ k: key, x, y: 0, z, yaw: rnd() * TAU, s: key.startsWith('k/') ? R(1.4, 2.4) : R(1.0, 2.0) })
  }

  return {
    id: 'forest',
    bounds: 54,
    navHalf: 56,
    center: { x: 0, z: 0 },
    cam: { pitch: 0.2, dist: 4.8, pitchRange: [-0.55, 1.15], distRange: [2.6, 10] },
    minLoot: 10,
    policeSpawn: (i, n) => { const a = (i / Math.max(1, n)) * TAU + rnd(); return { x: Math.sin(a) * 7, z: Math.cos(a) * 7 } },
    strollPoint: (r) => {
      if (r() < 0.45) {                                   // villagers roam the whole forest too, out to the rim, not only along the trails
        const a = r() * TAU, rad = 30 + r() * 21
        return { x: Math.cos(a) * rad, z: Math.sin(a) * rad }
      }
      const t = trails[Math.floor(r() * trails.length)], u = r()
      return { x: t.x1 + (t.x2 - t.x1) * u + (r() - 0.5) * t.w * 0.8, z: t.z1 + (t.z2 - t.z1) * u + (r() - 0.5) * t.w * 0.8 }
    },
    strollCount: 150,
  }
}
