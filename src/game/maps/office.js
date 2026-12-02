// The office: a 60 × 40 m floor of the VNB Low Poly Office Set. An open-plan hall of desk clusters and a lounge atrium runs through
// the middle; eight themed rooms (manager, meeting, archive, break room, supply closet, lounge, copy room, accounting vault)
// sit behind real swinging doors on either side. Furniture is mixed from the Office set and the "Map Objects" packs
// (furniture bits, restaurant bits, RPG tools, resource bits). A new arrangement (room order, colour schemes, desk contents) every round.
// Coordinates: x = east, z = south. A yaw of θ means "front faces (sin θ, cos θ)". In every office model the FRONT is local +z.
import { mulberry32 } from './util.js'
import { LOOT_NAMES } from './lootNames.js'
import { OFFICE } from './officeMeta.js'
import { size as propSize } from './propSizes.js'
import { TOPS } from './propTops.js'

const S = 1.25                       // the whole office is scaled up a little so doorways are comfortable
const U = 2 * S                      // length of one wall piece (2.5 m)
const X0 = -30, X1 = 30, Z0 = -20, Z1 = 20
const HALL_N = -7.5, HALL_S = 7.5    // the open-plan hall runs between these two walls
const DOOR_OPEN = [0.4687, 1.5313]   // the doorway inside a Wall_Standard_Door piece (model metres)
const LEAF_W = 0.9657

const THEMES = ['manager', 'meeting', 'archive', 'breakroom', 'supply', 'lounge', 'print', 'vault']
const NAMES = { manager: 'Manager’s Office', meeting: 'Meeting Room', archive: 'Archive', breakroom: 'Break Room', supply: 'Supply Closet', lounge: 'Lounge', print: 'Copy Room', vault: 'Accounting Vault' }
const LOOT = {
  manager: ['laptop', 'goldbar', 'portrait'], meeting: ['projector', 'blueprint', 'journal'], archive: ['books', 'magnifier', 'journal'], breakroom: ['espresso', 'dinner', 'stew'],
  supply: ['lantern', 'compass', 'copper', 'map'], lounge: ['lamp', 'portrait', 'silks'], print: ['briefcase', 'silver', 'projector'], vault: ['goldstack', 'goldbar', 'nuggets', 'silver'],
}

export function buildOfficeMap({ world, box, doorBox, post, seed, variant = 1 }) {
  const rnd = mulberry32(((seed || 1) * 2246822519 + 13) >>> 0)
  const R = (a, b) => a + rnd() * (b - a)
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
  const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[arr[i], arr[j]] = [arr[j], arr[i]] } return arr }
  const lootPool = Object.fromEntries(Object.entries(LOOT).map(([k, v]) => [k, shuffle([...v])]))
  Object.assign(world, { houses: [], stalls: [], paths: [], rocks: [], logs: [], benches: [], lamps: [], trees: [], pieces: [], floorRect: { x0: X0, x1: X1, z0: Z0, z1: Z1 } })
  const pieces = world.pieces
  const lootSpots = world.lootSpots
  const occ = []                                                      // placed footprints (circles) for the random scatter helpers
  const surfaces = []                                                 // tables, desks, counters, shelves: things can stand on them
  // the height of the surface under (x, z) that is closest to `hint` (null when there is none)
  function surfaceAt(x, z, hint) {
    let best = null, bd = 0.45
    for (const f of surfaces) {
      for (const [bx, bz, hw, hd, yaw] of f.boxes) {
        const dx = x - bx, dz = z - bz, cs = Math.cos(yaw), sn = Math.sin(yaw)
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
        if (Math.abs(lx) <= hw + 0.04 && Math.abs(lz) <= hd + 0.04) { const d = Math.abs(f.top - hint); if (d < bd) { bd = d; best = f.top } }
      }
    }
    return best
  }

  // -------------------------------------------------------------- placing ----
  // size / footprint of any piece: office pieces come from the generated metadata, the other packs are centred boxes
  function meta(key) {
    if (key.startsWith('off/')) return OFFICE[key.slice(4)]
    const [w, h, d] = propSize(key)
    return { size: [w, h, d], boxes: [[0, 0, w / 2, d / 2]], bb: [-w / 2, -d / 2, w / 2, d / 2] }
  }
  const scaleOf = (key) => (key.startsWith('off/') ? S : 1)
  // is a spot in front of a door? Solid furniture is never placed there, so every doorway stays walkable
  const GATE_PTS = [[X0 + 0.3, 0.2], [X1 - 0.3, 0.2]]                // the hall's two end doors (villagers leave by one and come in by the other)
  const inLane = (x, z, r) => {
    for (const [gx, gz] of GATE_PTS) if (Math.hypot(x - gx, z - gz) < 3.4 + r) return true
    for (const d of world.doors) {
      const dx = x - d.x, dz = z - d.z, cs = Math.cos(d.yaw), sn = Math.sin(d.yaw)
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
      if (Math.abs(lx) < 1.7 + r && Math.abs(lz) < 3.2 + r) return true
    }
    return false
  }
  // Place a piece so its footprint's centre is at (cx, cz). Returns the piece origin too ({ blocked: true } when skipped).
  function put(key, cx, cz, yaw = 0, o = {}) {
    const m = meta(key)
    if (!m) { console.warn('office: missing', key); return { blocked: true, cx, cz, x: cx, z: cz } }
    const s = o.s ?? scaleOf(key)
    if (o.col !== false && !(o.y > 0.3) && !o.force) {
      const half = Math.max(m.bb[2] - m.bb[0], m.bb[3] - m.bb[1]) * s * 0.4
      if (inLane(cx, cz, half)) return { blocked: true, cx, cz, x: cx, z: cz, m, s }
    }
    const [bx0, bz0, bx1, bz1] = m.bb
    const lcx = ((bx0 + bx1) / 2) * s, lcz = ((bz0 + bz1) / 2) * s
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    const ox = cx - (lcx * cs + lcz * sn), oz = cz - (-lcx * sn + lcz * cs)
    const extra = {}
    if (o.pal) extra.pal = o.pal
    if (o.sink) { extra.sink = true; extra.cx = cx - ox; extra.cz = cz - oz }
    if (o.door !== undefined) Object.assign(extra, o.door)
    pieces.push({ k: key, x: ox, y: o.y || 0, z: oz, yaw, s, ...extra })
    if (o.col !== false && !(o.y > 0.3)) {
      const low = o.low ?? m.size[1] * s < 0.95
      const wb = []
      for (const [bx, bz, hw, hd] of m.boxes) {
        const wx = ox + bx * s * cs + bz * s * sn, wz = oz - bx * s * sn + bz * s * cs
        box(wx, wz, hw * s, hd * s, yaw, low)
        wb.push([wx, wz, hw * s, hd * s, yaw])
      }
      const tp = TOPS[key]
      if (tp && tp[0] * s >= 0.3 && !/Chair|Stool|Floor|Rug|Wall|couch|armchair/.test(key)) surfaces.push({ boxes: wb, top: tp[0] * s })
      occ.push({ x: cx, z: cz, r: Math.max(bx1 - bx0, bz1 - bz0) * s * 0.5 })
    }
    return { x: ox, z: oz, cx, cz, s, m }
  }
  // furniture standing against a room wall, facing into the room. wall: 'N' | 'S' | 'W' | 'E'; t = position along the wall
  function wallItem(key, room, wall, t, o = {}) {
    const m = meta(key), s = o.s ?? scaleOf(key)
    const w = (m.bb[2] - m.bb[0]) * s, d = (m.bb[3] - m.bb[1]) * s
    const gap = (o.gap ?? 0.18) + 0.1
    if (wall === 'N') return put(key, t, room.z0 + 0.15 + gap + d / 2, 0, o)
    if (wall === 'S') return put(key, t, room.z1 - 0.15 - gap - d / 2, Math.PI, o)
    if (wall === 'W') return put(key, room.x0 + 0.15 + gap + d / 2, t, Math.PI / 2, o)
    return put(key, room.x1 - 0.15 - gap - d / 2, t, -Math.PI / 2, o)
  }
  // decoration hung on a wall (no collider). wall = the wall's side facing the viewer.
  function hang(key, room, wall, t, y, o = {}) {
    const m = meta(key), s = o.s ?? scaleOf(key)
    const h = m.size[1] * s
    const off = 0.15 + 0.03
    const base = { y: y - h / 2, col: false, pal: o.pal }
    // nothing hangs beside a doorway (TVs, clocks and pictures stay off the wall where a door is)
    const hw = ((m.bb[2] - m.bb[0]) * s) / 2
    const [px, pz] = wall === 'N' ? [t, room.z0 + off] : wall === 'S' ? [t, room.z1 - off] : wall === 'W' ? [room.x0 + off, t] : [room.x1 - off, t]
    if (inLane(px, pz, hw)) return { blocked: true }
    if (wall === 'N') return put(key, t, room.z0 + off, 0, base)
    if (wall === 'S') return put(key, t, room.z1 - off, Math.PI, base)
    if (wall === 'W') return put(key, room.x0 + off, t, Math.PI / 2, base)
    return put(key, room.x1 - off, t, -Math.PI / 2, base)
  }
  // small things on a surface: they snap to the real height of whatever they stand on
  const item = (key, x, z, y, yaw = 0, o = {}) => {
    const sy = surfaceAt(x, z, y)
    if (sy == null && y > 0.3) return { blocked: true }          // its table was skipped (a doorway lane): nothing floats in mid-air
    return put(key, x, z, yaw, { y: sy ?? y, col: false, ...o })
  }
  const loot = (kind, x, z, zone, y) => lootSpots.push({ id: lootSpots.length, kind, name: LOOT_NAMES[kind], x, z, zone, y: surfaceAt(x, z, y) != null ? surfaceAt(x, z, y) + 0.02 : y > 0.3 ? 0.05 : y, ped: false, ring: true })
  const nextLoot = (theme) => lootPool[theme].shift()

  // --------------------------------------------------------------- floor ----
  const rooms = []
  // version 1: eight rooms (4 x 2). Version 2: six larger rooms (3 x 2) and a different colour scheme
  const colX = variant === 2 ? [-30, -10, 10, 30] : [-30, -15, 0, 15, 30]
  const nCols = colX.length - 1
  const order = shuffle([...THEMES])
  const pals = shuffle([2, 3, 5, 6, 1, 2, 5, 3])
  for (let r = 0; r < 2; r++) for (let c = 0; c < nCols; c++) {
    const theme = order.shift()
    rooms.push({ theme, name: NAMES[theme], pal: pals.shift(), x0: colX[c], x1: colX[c + 1], z0: r ? HALL_S : Z0, z1: r ? Z1 : HALL_N, row: r, col: c, cx: (colX[c] + colX[c + 1]) / 2, cz: r ? (HALL_S + Z1) / 2 : (Z0 + HALL_N) / 2 })
  }
  const HALL_PAL = variant === 2 ? 3 : 4
  const WALL_PAL = 1
  for (let ix = 0; ix < 24; ix++) for (let iz = 0; iz < 16; iz++) {
    const cx = X0 + U * (ix + 0.5), cz = Z0 + U * (iz + 0.5)
    const room = rooms.find((q) => cx > q.x0 && cx < q.x1 && cz > q.z0 && cz < q.z1)
    put('off/Floor', cx, cz, 0, { pal: room ? room.pal : HALL_PAL, col: false })
  }

  // --------------------------------------------------------------- walls ----
  let doorId = 0
  const doors = world.doors
  // a straight wall run from (x1,z1) to (x2,z2); doorAt = [{ k: segment index, into: [nx,nz] }]
  function wallRun(x1, z1, x2, z2, doorAt = []) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.round(len / U)
    const dx = (x2 - x1) / len, dz = (z2 - z1) / len
    const yaw = Math.atan2(-dz, dx)                                  // local +x runs along the wall
    const nx = Math.sin(yaw), nz = Math.cos(yaw)                     // local +z (the wall normal)
    for (let k = 0; k < n; k++) {
      const sx = x1 + dx * U * k, sz = z1 + dz * U * k              // segment start
      const cx = sx + dx * U / 2, cz = sz + dz * U / 2
      const d = doorAt.find((q) => q.k === k)
      const isDoor = !!d
      const key = isDoor ? 'off/Wall_Standard_Door' : (rnd() < 0.06 ? 'off/Wall_Standard_Alt_1' : 'off/Wall_Standard')
      put(key, cx, cz, yaw, { pal: WALL_PAL, sink: true, col: false })
      const T = 0.18
      if (!isDoor) { box(cx, cz, U / 2, T, yaw, false); continue }
      // doorway: two stubs + a door collider that stops mattering once the door is open
      const a = DOOR_OPEN[0] * S, b = DOOR_OPEN[1] * S
      const stub = (lo, hi) => { const m = (lo + hi) / 2 - U / 2; box(cx + dx * m, cz + dz * m, (hi - lo) / 2 + 0.02, T, yaw, false) }
      stub(0, a); stub(b, U)
      const mid = (a + b) / 2 - U / 2
      const ox = cx + dx * mid, oz = cz + dz * mid
      const door = { id: doorId++, x: ox, z: oz, yaw, open: false, t: 0, house: -1 - doorId, gap: b - a }
      doors.push(door)
      doorBox(ox, oz, (b - a) / 2 + 0.03, T, yaw, door)
      // the swinging leaf: hinge at the left edge of the opening, thickness centred in the wall
      const hx = sx + dx * (a + 0.048 * S), hz = sz + dz * (a + 0.048 * S)
      const leafKey = rnd() < 0.5 ? 'off/Door_B' : 'off/Door_C'
      const lm = meta(leafKey)
      const lz = -((lm.bb[1] + lm.bb[3]) / 2) * S
      const swingDir = (() => { for (const sgn of [1, -1]) { const ang = yaw + sgn * 1.45; const vx = Math.cos(ang), vz = -Math.sin(ang); if (vx * d.into[0] + vz * d.into[1] > 0) return sgn } return 1 })()
      pieces.push({ k: leafKey, x: hx + nx * lz, y: 0, z: hz + nz * lz, yaw, s: S, door: door.id, leaf: true, swing: swingDir * 1.45, pal: 6 })
      d.door = door
    }
  }
  // perimeter
  wallRun(X0, Z0, X1, Z0); wallRun(X1, Z0, X1, Z1); wallRun(X1, Z1, X0, Z1); wallRun(X0, Z1, X0, Z0)
  // hall walls: one door per room, in the segment just left of the room's centre
  const doorK = (room) => Math.round((room.cx - X0) / U) - 1
  wallRun(X0, HALL_N, X1, HALL_N, rooms.filter((q) => q.row === 0).map((q) => ({ k: doorK(q), into: [0, -1] })))
  wallRun(X0, HALL_S, X1, HALL_S, rooms.filter((q) => q.row === 1).map((q) => ({ k: doorK(q), into: [0, 1] })))
  // dividers between neighbouring rooms, each with a door (so rooms connect in a loop)
  for (const bx of colX.slice(1, -1)) {
    wallRun(bx, Z0, bx, HALL_N, [{ k: 2, into: [1, 0] }])
    wallRun(bx, HALL_S, bx, Z1, [{ k: 2, into: [1, 0] }])
  }

  // ----------------------------------------------------------- the hall ----
  const hallZone = 'Open Office'
  const monitors = []
  function chairAt(x, z, yaw, zone, pal) {
    const c = put(pick(['off/Chair_Swivel_B', 'off/Chair_Office_Base_C', 'off/Chair_A', 'off/Chair_B']), x, z, yaw, { pal, low: true })
    if (!c.blocked) post({ kind: 'desk', x, z, yaw: yaw + Math.PI, zone, dur: [10, 24] })
  }
  // a desk with a computer, a chair and desk clutter. userYaw = the direction the person sits FROM (the desk's front)
  function workstation(x, z, userYaw, zone, pal, o = {}) {
    const deskKey = o.desk || pick(['off/Desk_Drawers', 'off/Desk_Cabinet', 'off/Desk_Side_Drawer'])
    const m = meta(deskKey), s = S
    const d = (m.bb[3] - m.bb[1]) * s
    const fx = Math.sin(userYaw), fz = Math.cos(userYaw)           // direction the desk's front points
    const dk = put(deskKey, x, z, userYaw, { pal })
    const top = m.size[1] * s
    if (dk.blocked) return { x, z, fx, fz, top, blocked: true }
    // computer on the desk, a little toward the back, screen facing the user
    const px = x - fx * d * 0.2, pz = z - fz * d * 0.2
    if (!o.noComputer) item(rnd() < 0.7 ? 'off/Computer_Modern' : 'off/Computer_Retro', px, pz, top, userYaw, { pal })
    for (let i = 0; i < 2; i++) {
      const lx = (rnd() < 0.5 ? -1 : 1) * R(0.55, 1.1) * S, ax = Math.cos(userYaw), az = -Math.sin(userYaw)
      const kit = pick(['off/CoffeeCup', 'off/Notepad', 'off/Phone_A_Base', 'off/Office_Files_A', 'off/Stapler', 'off/Book_Folder', 'off/CoffeeCup_Filled', 'off/Lamp_1_Small', 'off/StickNote_1'])
      item(kit, x + ax * lx - fx * 0.05, z + az * lx - fz * 0.05, top, R(0, 6), { pal })
    }
    if (!o.noChair) chairAt(x + fx * (d / 2 + 0.55), z + fz * (d / 2 + 0.55), userYaw + Math.PI, zone, pal)
    return { x, z, fx, fz, top }
  }

  // clusters of two back-to-back desks
  const rowsZ = [-3.4, 3.4]
  const colsX = [-26, -19, -12, 12, 19, 26]
  for (const cz of rowsZ) for (const cx of colsX) {
    const pal = pick([1, 4, 6, 3])
    workstation(cx, cz - 0.55, Math.PI, hallZone, pal)
    workstation(cx, cz + 0.55, 0, hallZone, pal)
    // a divider panel and a plant between some clusters
    if (rnd() < 0.5) put(pick(['off/Nature_Deco_Small', 'off/Nature_Deco_2_Small', 'off/Office_Deco', 'off/TrashBin']), cx + 2.1, cz + R(-0.2, 0.2), R(0, 6))
  }
  // atrium (x -8..8): reception counter on the north side, lounge corner on the south, plants and a round meeting table
  const atrium = 'Atrium'
  const recK = ['off/Office_CounterA2', 'off/Office_CounterB1', 'off/Office_CounterB2', 'off/Office_CounterB1', 'off/Office_CounterA2']
  recK.forEach((k, i) => put(k, -3.2 + i * 1.6 * S * 0.8, -5.3, 0, { pal: 4, low: true }))
  item('off/Phone_A_Base', -1.8, -5.3, 0.95 * S, 0, { pal: 4 }); item('off/Computer_Modern', 1.0, -5.3, 0.95 * S, 0, { pal: 4 })
  put('off/Chair_Swivel_B', 0.2, -6.55, Math.PI, { pal: 4, low: true })
  post({ kind: 'desk', x: 0.2, z: -6.55, yaw: 0, zone: atrium, dur: [12, 26] })
  post({ kind: 'browse', x: 0, z: -3.9, yaw: Math.PI, zone: atrium, dur: [5, 10] })
  // lounge
  put('furn/rug_rectangle_stripes_A', 0, 3.3, 0, { s: 1.9, col: false })
  put('furn/couch', -3.2, 4.6, Math.PI, { s: 0.9 }); put('furn/couch', 3.2, 4.6, Math.PI, { s: 0.9 }); put('furn/armchair', 0, 6.1, Math.PI, { s: 0.85 })
  put('off/CoffeeTable', 0, 3.4, 0, { pal: 6 })
  item('off/Fruit_Bowl', 0, 3.4, 0.5 * S, 0)
  for (const [x, z, yw] of [[-3.2, 4.6, Math.PI], [3.2, 4.6, Math.PI], [0, 6.1, Math.PI]]) post({ kind: 'sit', x, z: z - 0.1, yaw: yw + Math.PI, zone: atrium, dur: [10, 22] })
  put('off/Lamp_1', -5.4, 5.9, 0, { pal: 4 }); put('off/Lamp_1', 5.4, 5.9, 0, { pal: 4 })
  put('off/Nature_Deco_Bamboo1', -6.6, -4.2, 0, { col: true }); put('off/Nature_Deco_Bamboo2', 6.6, -4.2, 0)
  put('off/Nature_Deco_3', -6.8, 3.0, 0); put('off/Nature_Deco_3', 6.8, 3.0, 1)
  put('off/Table_Circular', -4.2, -2.2, 0, { pal: 4 }); put('off/Table_Circular', 4.2, -2.2, 0, { pal: 4 })
  for (const x of [-4.2, 4.2]) { put('off/Stool_A', x - 0.9, -2.2, 0.5, { pal: 4, low: true }); put('off/Stool_B', x + 0.9, -2.2, 3, { pal: 4, low: true }); post({ kind: 'chat', x: x, z: -1.0, yaw: Math.PI, zone: atrium, dur: [6, 14] }) }
  item('off/CoffeeCup_Filled', -4.3, -2.3, 0.95 * S, 1); item('off/CoffeeCup', 4.2, -2.1, 0.95 * S, 2)
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; post({ kind: 'chat', x: Math.sin(a) * 1.6, z: -0.2 + Math.cos(a) * 1.2, yaw: a + Math.PI, zone: atrium, dur: [6, 14] }) }
  loot(pick(['espresso', 'laptop']), 1.0, -5.3, atrium, 0.95 * S + 0.02)
  // decoration on the hall walls: paintings, clocks, whiteboards and TVs
  const hallN = { x0: X0, x1: X1, z0: HALL_N, z1: HALL_S }
  const hallPos = [-27, -19, -12.5, -3.5, 3.5, 12.5, 19, 27]
  hallPos.forEach((t, i) => {
    const wall = i % 2 ? 'S' : 'N'
    const k = pick(['off/Painting', 'off/Painting_Small2', 'off/Clock_Wall', 'off/Wall_TV', 'off/WhiteBoard_Big', 'off/Painting'])
    hang(k, hallN, wall, t, 1.85, { pal: 1 + Math.floor(rnd() * 4) })
    hang(pick(['off/Painting_Small', 'off/Clock_Wall', 'off/AirConditioner_A']), hallN, wall === 'N' ? 'S' : 'N', t + 1.7, 2.4, { pal: 1 + Math.floor(rnd() * 4) })
  })
  // corner clutter in the hall
  for (const [x, z] of [[-29, -6.6], [29, -6.6], [-29, 6.6], [29, 6.6]]) { put(pick(['off/Nature_Deco_Bamboo1', 'off/Nature_Deco', 'off/TrashBin']), x, z, 0) }
  // a water cooler / coffee corner on the east and west ends
  for (const sx of [-1, 1]) {
    const cz = -sx * 4.8                                              // (off to one side: the end doors are in the middle of these walls)
    put('off/Counter_Unit_A', sx * 28.6, cz, sx > 0 ? -Math.PI / 2 : Math.PI / 2, { pal: 4 })
    item('off/CoffeeMachine', sx * 28.9, cz, 0.95 * S, sx > 0 ? -Math.PI / 2 : Math.PI / 2)
    post({ kind: 'browse', x: sx * 27.3, z: cz, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2, zone: hallZone, dur: [5, 10] })
    post({ kind: 'chat', x: sx * 26.6, z: cz + 1.3, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2, zone: hallZone, dur: [6, 14] })
  }
  post({ kind: 'sweep', x: -2, z: 0.2, yaw: 0.4, zone: hallZone, dur: [6, 12] }); post({ kind: 'sweep', x: 14, z: 0.4, yaw: 2, zone: hallZone, dur: [6, 12] })

  // ---------------------------------------------------------- the rooms ----
  // helper: a long table with chairs along both sides
  function longTable(x, z, yaw, n, zone, pal) {
    put('furn/table_medium_long', x, z, yaw, { s: 1.35 })
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
      const lx = (i - (n - 1) / 2) * 1.35, lz = side * 1.55
      const wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs
      put('off/Chair_Swivel_B', wx, wz, yaw + (side > 0 ? Math.PI : 0), { pal, low: true })
      post({ kind: 'sit', x: wx, z: wz, yaw: yaw + (side > 0 ? 0 : Math.PI), zone, dur: [10, 22] })
    }
    return { cs, sn }
  }
  for (const room of rooms) {
    const zone = room.name, pal = room.pal
    const north = room.row === 0                  // top-row rooms have their door on the south wall
    const doorWall = north ? 'S' : 'N'
    const backWall = north ? 'N' : 'S'
    const midX = room.cx, midZ = room.cz
    const into = north ? 1 : -1                   // direction from the back wall toward the hall
    const sw = (a, b) => (north ? a : b)
    const hangBack = (k, t, y, o) => hang(k, room, backWall, t, y, { pal: 1 + Math.floor(rnd() * 4), ...o })
    const hangSide = (k, wall, t, y, o) => hang(k, room, wall, t, y, { pal: 1 + Math.floor(rnd() * 4), ...o })
    switch (room.theme) {
      case 'manager': {
        const desk = workstation(midX, midZ - into * 2.2, north ? 0 : Math.PI, zone, pal, { desk: 'off/Office_Desk_3_Alt', noChair: true })
        // the manager's chair behind the desk (far side from the door), two guest chairs in front
        chairAt(midX, midZ - into * 3.6, north ? Math.PI : 0, zone, pal)
        for (const dx of [-1.5, 1.5]) chairAt(midX + dx, midZ - into * 0.9, north ? 0 : Math.PI, zone, pal)
        put('furn/rug_rectangle_stripes_A', midX, midZ - into * 1.3, 0, { s: 1.6, col: false })
        wallItem('off/Bookshelf', room, 'W', midZ - 1.5); wallItem('off/Bookshelf', room, 'W', midZ + 1.5); wallItem('off/Shelf_Unit', room, 'E', midZ - 2); wallItem('off/FileCabinet_Tall', room, 'E', midZ + 1)
        wallItem('off/Lamp_1', room, backWall === 'N' ? 'W' : 'W', room.z0 + 1.0)
        hangBack('off/Painting', midX - 2.5, 2.0); hangBack('off/Painting_Small', midX + 2.5, 2.0); hangBack('off/Clock_Wall', midX + 4.2, 2.3)
        put('furn/pictureframe_standing_A', midX + 0.5, midZ - into * 2.4, 0, { y: desk.top, col: false })
        const l = nextLoot('manager'); if (l) loot(l, midX - 0.9, midZ - into * 2.2, zone, desk.top + 0.02)
        const l2 = nextLoot('manager'); if (l2) { const b = wallItem('off/FileCabinet_Tall', room, 'E', midZ + 3.2); if (!b.blocked) loot(l2, b.cx, b.cz, zone, 1.3); else lootPool.manager.push(l2) }
        put('off/Nature_Deco_Bamboo1', room.x1 - 1.3, room.z0 + 1.2 + (north ? 0 : 9.6), 0)
        break
      }
      case 'meeting': {
        longTable(midX, midZ, Math.PI / 2, 4, zone, pal)
        const tbl = 1.0 * 1.35
        item('off/Projector', midX, midZ, tbl, 0)
        for (const dz of [-1.7, 0.2, 1.8]) item('furn/book_set', midX + 0.15, midZ + dz, tbl, R(0, 6), { s: 0.9 })
        item('off/WaterCup_Filled', midX - 0.4, midZ - 0.9, tbl, 1); item('off/WaterCup', midX + 0.4, midZ + 1.1, tbl, 2)
        hangBack('off/WhiteBoard_Big', midX, 1.9, { s: 1.6, pal: 1 })
        hang('off/Wall_TV', room, 'W', midZ, 1.8, { s: 1.5, pal: 3 }); hang('off/Painting', room, 'E', midZ, 1.9, { pal: 2 })
        wallItem('off/WhiteBoard_Stand', room, 'E', room.z0 + (north ? 2.2 : 10.3)); wallItem('off/TrashBin', room, 'W', room.z0 + (north ? 1.2 : 11.3))
        wallItem('off/Counter_Unit_A', room, backWall, room.x1 - 2.4, { pal }); item('off/CoffeeMachine', room.x1 - 2.4, backWall === 'N' ? room.z0 + 0.75 : room.z1 - 0.75, 0.95 * S, backWall === 'N' ? 0 : Math.PI)
        const l = nextLoot('meeting'); if (l) loot(l, midX, midZ + 0.1, zone, tbl + 0.05)
        const l2 = nextLoot('meeting'); if (l2) loot(l2, midX + 0.2, midZ - 1.9, zone, tbl + 0.03)
        break
      }
      case 'archive': {
        for (let i = 0; i < 5; i++) wallItem('off/Bookshelf', room, backWall, room.x0 + 2.2 + i * 2.6)
        for (let i = 0; i < 3; i++) wallItem(pick(['off/FileCabinet_Tall', 'off/Shelf_Unit']), room, 'W', midZ - 3.2 + i * 2.4)
        // two rows of shelving units forming aisles
        for (const dx of [-2.6, 2.6]) for (const dz of [-1.2, 1.2]) put('off/Bookshelf', midX + dx, midZ + dz - into * 0.8, Math.PI / 2, {})
        put('off/Table_Box', midX, midZ + into * 2.4, 0, { pal }); put('off/Chair_A', midX + 1.0, midZ + into * 2.4, Math.PI / 2 * 3, { pal, low: true }); post({ kind: 'sit', x: midX + 1.0, z: midZ + into * 2.4, yaw: Math.PI / 2, zone, dur: [10, 20] })
        for (let i = 0; i < 4; i++) item(pick(['off/Book_Big', 'off/Book_Fat', 'off/Book_Folder', 'off/Office_Files_B']), midX - 0.2 + i * 0.12, midZ + into * 2.4, 0.95 * S, R(0, 6))
        for (const k of [0, 1, 2]) put('off/Box_Base', room.x1 - 1.2, midZ - 2.4 + k * 1.4, R(0, 3), {})
        hang('off/Clock_Wall', room, 'E', midZ, 2.4, { pal: 1 })
        for (let i = 0; i < 5; i++) post({ kind: 'read', x: room.x0 + 2.2 + i * 2.6, z: backWall === 'N' ? room.z0 + 2.2 : room.z1 - 2.2, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [6, 14] })
        const l = nextLoot('archive'); if (l) loot(l, midX, midZ + into * 2.4, zone, 0.95 * S + 0.12)
        const l2 = nextLoot('archive'); if (l2) { const b = wallItem('off/FileCabinet_Tall', room, 'E', midZ + 2.6); if (!b.blocked) loot(l2, b.cx, b.cz, zone, 1.3) }
        break
      }
      case 'breakroom': {
        // a run of counters with a sink-side machines, a fridge and a dining corner
        for (let i = 0; i < 5; i++) wallItem(i % 2 ? 'off/Office_CounterB1' : 'off/Office_CounterA2', room, backWall, room.x0 + 2.6 + i * 1.7, { pal, low: true })
        const cz = backWall === 'N' ? room.z0 + 0.8 : room.z1 - 0.8, cy = backWall === 'N' ? 0 : Math.PI
        item('off/CoffeeMachine', room.x0 + 2.6, cz, 0.95 * S, cy); item('off/Microwave_A', room.x0 + 4.3, cz, 0.95 * S, cy); item('off/Microwave_B', room.x0 + 6.0, cz, 0.95 * S, cy)
        item('off/Fruit_Bowl', room.x0 + 7.6, cz, 0.95 * S, 0); item('rest/food_burger', room.x0 + 9.4, cz, 0.95 * S, 0, { s: 0.9 })
        wallItem('rest/crate_carrots', room, 'E', midZ - 3, { s: 0.55 }); wallItem('rest/crate_potatoes', room, 'E', midZ - 1.6, { s: 0.55 }); wallItem('rest/crate_tomatoes', room, 'E', midZ - 0.2, { s: 0.55 })
        for (const dz of [-2, 2]) put('off/Table_Circular', midX + 2.5, midZ + dz + into * 1.2, 0, { pal, s: S * 1.15 })
        for (const dz of [-2, 2]) for (const sx of [-1, 1]) { put('off/Stool_A', midX + 2.5 + sx * 0.95, midZ + dz + into * 1.2, R(0, 3), { pal, low: true }); post({ kind: 'sit', x: midX + 2.5 + sx * 0.95, z: midZ + dz + into * 1.2, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2, zone, dur: [8, 18] }) }
        wallItem('furn/shelf_B_large', room, 'W', midZ + 0.5, { s: 1.2 })
        put('off/Nature_Deco_Bamboo1', room.x0 + 1.0, room.z0 + (north ? 11 : 1.6), 0)
        post({ kind: 'browse', x: room.x0 + 3.4, z: backWall === 'N' ? room.z0 + 2.2 : room.z1 - 2.2, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [5, 10] })
        post({ kind: 'browse', x: room.x0 + 7.2, z: backWall === 'N' ? room.z0 + 2.2 : room.z1 - 2.2, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [5, 10] })
        post({ kind: 'chat', x: midX - 1.0, z: midZ + into * 1.5, yaw: 1, zone, dur: [6, 14] })
        hang('off/Painting', room, 'W', midZ - 3, 1.9, { pal: 3 }); hangBack('off/Clock_Wall', midX, 2.3)
        const l = nextLoot('breakroom'); if (l) loot(l, room.x0 + 9.4, cz, zone, 0.95 * S + 0.02)
        const l2 = nextLoot('breakroom'); if (l2) loot(l2, midX + 2.5, midZ - 2 + into * 1.2, zone, 0.95 * S * 1.0 + 0.04)
        break
      }
      case 'supply': {
        // shelving along the back and sides, crates and tools in the middle
        for (let i = 0; i < 4; i++) wallItem('off/Shelf_Unit', room, backWall, room.x0 + 2.0 + i * 1.9)
        for (let i = 0; i < 3; i++) wallItem('off/FileCabinet_Tall', room, 'E', midZ - 2.4 + i * 1.5)
        for (const [dx, dz] of [[-3.5, 0.6], [-3.5, 2.0], [3.0, 1.4], [4.2, 0.6]]) put(pick(['rest/crate', 'off/Box_Base', 'res/Pallet_Wood']), midX + dx, midZ + dz * into, R(0, 3), { s: undefined })
        put('res/Wood_Planks_Stack_Medium', midX - 1.2, midZ + into * 3.4, 0.3); put('res/Fuel_B_Barrel', midX + 1.6, midZ + into * 3.7, 0); put('res/Fuel_A_Barrels', midX + 3.2, midZ + into * 3.2, 0.2)
        put('rpg/anvil', midX - 4.6, midZ + into * 1.0, 0.4, { s: 1.0 }); put('rpg/grindstone', midX - 4.8, midZ + into * 3.4, 0.2, { s: 0.9 })
        put('off/Table_Box', midX + 0.5, midZ + into * 1.0, 0, { pal })
        item('rpg/hammer', midX + 0.3, midZ + into * 1.0, 0.95 * S, 1, { s: 0.9 }); item('rpg/lantern', midX + 0.8, midZ + into * 1.1, 0.95 * S, 0, { s: 0.7 })
        item('off/Marker', midX + 0.6, midZ + into * 0.8, 0.95 * S, 2); item('off/Tape', midX - 0.2, midZ + into * 1.1, 0.95 * S, 0)
        post({ kind: 'idle', x: midX + 1.6, z: midZ - into * 0.6, yaw: 0.5, zone, dur: [5, 10] }); post({ kind: 'idle', x: midX - 2.2, z: midZ + into * 2.2, yaw: 2, zone, dur: [5, 10] })
        for (let i = 0; i < 3; i++) post({ kind: 'read', x: room.x0 + 2.4 + i * 3.8, z: backWall === 'N' ? room.z0 + 2.2 : room.z1 - 2.2, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [6, 12] })
        const l = nextLoot('supply'); if (l) loot(l, midX + 0.55, midZ + into * 1.0, zone, 0.95 * S + 0.06)
        const l2 = nextLoot('supply'); if (l2) { const b = wallItem('off/FileCabinet_Tall', room, 'E', midZ + 2.4); if (!b.blocked) loot(l2, b.cx, b.cz, zone, 1.3) }
        break
      }
      case 'lounge': {
        put('furn/rug_rectangle_stripes_A', midX, midZ, 0, { s: 2.6, col: false })
        put('furn/couch', midX, midZ + into * 3.2, sw(Math.PI, 0), { s: 1.1 }); put('furn/couch_pillows', midX - 4.4, midZ + into * 0.4, Math.PI / 2, { s: 1.0 }); put('furn/armchair', midX + 4.2, midZ + into * 0.4, -Math.PI / 2, { s: 1.0 })
        put('off/CoffeeTable', midX, midZ + into * 0.2, 0, { pal })
        put('furn/chair_stool_wood', midX - 1.6, midZ - into * 1.3, 0.4, { low: true }); put('furn/chair_stool_wood', midX + 1.6, midZ - into * 1.3, 2.4, { low: true })
        for (const [x, z, yw] of [[midX, midZ + into * 3.2, sw(0, Math.PI)], [midX - 4.4, midZ + into * 0.4, -Math.PI / 2], [midX + 4.2, midZ + into * 0.4, Math.PI / 2]]) post({ kind: 'sit', x, z, yaw: yw, zone, dur: [12, 28] })
        wallItem('off/Lamp_1', room, 'W', room.z0 + (north ? 1.2 : 11.2)); wallItem('off/Lamp_1', room, 'E', room.z0 + (north ? 1.2 : 11.2)); wallItem('furn/lamp_standing', room, 'E', midZ + 4, { s: 1.1 })
        hangBack('off/Wall_TV', midX, 1.7, { s: 2.0, pal: 4 }); hang('off/Painting', room, 'W', midZ + 2, 2.0, { pal: 2 }); hang('off/Painting_Small2', room, 'E', midZ - 2, 2.0, { pal: 3 })
        for (const x of [room.x0 + 1.3, room.x1 - 1.3]) put('off/Nature_Deco_Bamboo2', x, backWall === 'N' ? room.z0 + 1.3 : room.z1 - 1.3, 0)
        put('furn/shelf_B_large', room.x1 - 0.9, midZ - 3.6, -Math.PI / 2, { s: 1.2 })
        put('off/Nature_Deco_2', midX + 2.4, midZ + into * 4.2, 0)
        const l = nextLoot('lounge'); if (l) loot(l, midX, midZ + into * 0.2, zone, 0.5 * S + 0.04)
        const l2 = nextLoot('lounge'); if (l2) loot(l2, midX - 4.4, midZ + into * 0.4, zone, 0.55)
        break
      }
      case 'print': {
        for (let i = 0; i < 4; i++) { const b = wallItem('off/Counter_Unit_A', room, backWall, room.x0 + 2.2 + i * 2.2, { pal, low: true }); if (b.blocked) continue; const zz = b.cz; item(i % 2 ? 'off/Printer' : 'off/Printer', b.cx, zz, 0.95 * S, backWall === 'N' ? 0 : Math.PI) }
        for (let i = 0; i < 2; i++) put('off/Printer', midX - 3.0 + i * 6.0, midZ + into * 0.4, 0, { pal })
        put('off/Desk_Cabinet', midX, midZ + into * 3.4, north ? Math.PI : 0, { pal }); chairAt(midX, midZ + into * 4.7, sw(0, Math.PI), zone, pal)
        for (let i = 0; i < 3; i++) item(pick(['off/Paper_Stray', 'off/Office_Files_C', 'off/Office_Files_D_Custom', 'off/Notepad']), midX - 0.8 + i * 0.7, midZ + into * 3.4, 0.95 * S, R(0, 6))
        for (const k of [0, 1, 2]) wallItem('off/FileCabinet_Low', room, 'E', midZ - 2.4 + k * 1.6)
        wallItem('off/TrashBin', room, 'W', midZ + 3); wallItem('off/TrashBin_Small', room, 'W', midZ - 3)
        hang('off/AirConditioner_A', room, 'E', midZ + 4, 2.5, { pal: 1 }); hangBack('off/Painting_Small', midX + 4.6, 2.0)
        post({ kind: 'browse', x: midX - 3.0, z: midZ + into * 1.9, yaw: Math.PI, zone, dur: [5, 10] }); post({ kind: 'browse', x: midX + 3.0, z: midZ + into * 1.9, yaw: Math.PI, zone, dur: [5, 10] })
        post({ kind: 'idle', x: room.x0 + 3.0, z: midZ, yaw: 0.5, zone, dur: [4, 9] })
        const l = nextLoot('print'); if (l) loot(l, midX, midZ + into * 3.4, zone, 0.95 * S + 0.06)
        const l2 = nextLoot('print'); if (l2) loot(l2, room.x0 + 4.4, backWall === 'N' ? room.z0 + 0.8 : room.z1 - 0.8, zone, 0.95 * S + 0.1)
        break
      }
      case 'vault': {
        // an accounting office with a stack of bullion in a corner behind a counter
        for (let i = 0; i < 4; i++) wallItem(i % 2 ? 'off/Office_CounterB1' : 'off/Office_CounterA2', room, backWall, room.x0 + 4.3 + i * 1.7, { pal, low: true })
        const bz = backWall === 'N' ? room.z0 + 0.9 : room.z1 - 0.9
        item('res/Gold_Bars_Stack_Medium', room.x0 + 4.3, bz, 0.95 * S, 0, { s: 0.7 }); item('res/Gold_Bar', room.x0 + 6.0, bz, 0.95 * S, 0.5, { s: 0.9 }); item('res/Silver_Bars_Stack_Small', room.x0 + 7.7, bz, 0.95 * S, 0, { s: 0.7 }); item('res/Gold_Nuggets', room.x0 + 9.4, bz, 0.95 * S, 0.3, { s: 0.8 })
        for (const [dx, dz] of [[-4.5, 0.5], [-4.5, 1.9], [4.6, 1.2]]) put('res/Gold_Bars_Stack_Large', midX + dx, midZ + dz * into, R(0, 3), { s: 0.55 })
        put('res/Gold_Bars_Stack_Medium', midX + 4.6, midZ + into * 2.8, 0.4, { s: 0.6 }); put('res/Silver_Bars_Stack_Medium', midX - 4.6, midZ + into * 3.2, 0.2, { s: 0.6 }); put('res/Copper_Bars_Stack_Medium', midX - 3.2, midZ + into * 4.2, 0.1, { s: 0.6 })
        put('off/Desk_Drawers', midX, midZ + into * 2.2, north ? Math.PI : 0, { pal }); chairAt(midX, midZ + into * 3.5, sw(0, Math.PI), zone, pal)
        item('off/Computer_Retro', midX, midZ + into * 2.3, 0.95 * S, sw(Math.PI, 0), { pal }); item('rpg/journal_open', midX + 0.9, midZ + into * 2.2, 0.95 * S, 0.5, { s: 0.8 })
        for (let i = 0; i < 3; i++) wallItem('off/FileCabinet_Tall', room, 'E', midZ - 2.4 + i * 1.5); wallItem('off/Shelf_Unit', room, 'W', midZ + 2.0)
        hangBack('off/Painting', midX - 3.6, 2.0, { pal: 4 }); hangBack('off/Clock_Wall', midX + 3.6, 2.3)
        post({ kind: 'browse', x: room.x0 + 5.1, z: backWall === 'N' ? room.z0 + 2.3 : room.z1 - 2.3, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [5, 10] }); post({ kind: 'browse', x: room.x0 + 8.5, z: backWall === 'N' ? room.z0 + 2.3 : room.z1 - 2.3, yaw: backWall === 'N' ? Math.PI : 0, zone, dur: [5, 10] })
        post({ kind: 'idle', x: midX + 2.5, z: midZ - into * 1.2, yaw: 1, zone, dur: [4, 9] })
        let k = 0
        for (const l of lootPool.vault.splice(0, 3)) { const xs = [room.x0 + 4.3, room.x0 + 6.0, room.x0 + 7.7]; loot(l, xs[k++ % 3], bz, zone, 0.95 * S + 0.04) }
        break
      }
      default: break
    }
    post({ kind: 'sweep', x: room.cx + R(-2, 2), z: room.cz + R(-1.5, 1.5), yaw: R(0, 6.28), zone, dur: [6, 12] })
    void doorWall
  }

  // ------------------------------------------------------- extra props ----
  // more things to fill the place: shelves and cabinets against the walls, plants, lamps, bins and boxes in the corners.
  // Anything solid keeps off the doorways (put() checks the lanes) and off what is already standing there.
  const clearAt = (x, z, r) => occ.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r + 0.35)
  const WALL_KINDS = ['off/FileCabinet_Tall', 'off/Bookshelf', 'off/Shelf_Unit', 'off/FileCabinet_Low', 'off/Bookshelf', 'off/WhiteBoard_Stand', 'off/Alcohol_Dispenser']
  const FLOOR_KINDS = ['off/Nature_Deco', 'off/Nature_Deco_2', 'off/Nature_Deco_Small', 'off/Office_Deco', 'off/Lamp_1', 'off/TrashBin', 'off/Box_A', 'off/Box_B', 'off/Fan_Small', 'off/Nature_Deco_3', 'off/Table_Box']
  function addExtras(box2, nWall, nFloor, zone, pal) {
    let placed = 0
    for (let tries = 0; tries < nWall * 14 && placed < nWall; tries++) {
      const wall = pick(['N', 'S', 'W', 'E'])
      const key = pick(WALL_KINDS)
      const horiz = wall === 'N' || wall === 'S'
      const t = horiz ? R(box2.x0 + 1.4, box2.x1 - 1.4) : R(box2.z0 + 1.4, box2.z1 - 1.4)
      const m = meta(key), s = scaleOf(key), d = (m.bb[3] - m.bb[1]) * s, w = (m.bb[2] - m.bb[0]) * s
      const off = 0.43 + d / 2
      const px = horiz ? t : wall === 'W' ? box2.x0 + off : box2.x1 - off
      const pz = horiz ? (wall === 'N' ? box2.z0 + off : box2.z1 - off) : t
      if (!clearAt(px, pz, Math.max(w, d) * 0.5)) continue
      const r = wallItem(key, box2, wall, t, { pal: pal || 1 + Math.floor(rnd() * 4), low: m.size[1] * s < 1.3 })
      if (!r.blocked) placed++
    }
    placed = 0
    for (let tries = 0; tries < nFloor * 14 && placed < nFloor; tries++) {
      const nearWall = rnd() < 0.7
      const x = nearWall ? (rnd() < 0.5 ? box2.x0 + R(0.8, 1.6) : box2.x1 - R(0.8, 1.6)) : R(box2.x0 + 1.5, box2.x1 - 1.5)
      const z = nearWall && rnd() < 0.5 ? (rnd() < 0.5 ? box2.z0 + R(0.8, 1.6) : box2.z1 - R(0.8, 1.6)) : R(box2.z0 + 1.2, box2.z1 - 1.2)
      if (!clearAt(x, z, 0.5)) continue
      const r = put(pick(FLOOR_KINDS), x, z, R(0, 6.28), { pal: pal || 4 })
      if (!r.blocked) placed++
    }
    void zone
  }
  addExtras({ x0: X0, x1: X1, z0: HALL_N, z1: HALL_S }, 12, 16, hallZone, 4)
  for (const room of rooms) addExtras(room, variant === 2 ? 6 : 3, variant === 2 ? 10 : 5, room.name, room.pal)       // (version 2's rooms are bigger: more to fill them)

  world.zones = [{ name: hallZone, x: 0, z: 0 }, { name: atrium, x: 0, z: 0.5 }, ...rooms.map((q) => ({ name: q.name, x: q.cx, z: q.cz }))]
  const walkable = (x, z) => x > X0 + 0.45 && x < X1 - 0.45 && z > Z0 + 0.45 && z < Z1 - 0.45
  return {
    id: 'office',
    bounds: 60,
    navHalf: 38,
    center: { x: 0, z: 0.2 },
    floorY: 0.05,
    cam: { pitch: 0.3, dist: 5.2, pitchRange: [0.3, 0.3], distRange: [5.2, 5.2], noIndoor: true },     // fixed angle: no zooming out to look into the other rooms
    walkable,
    minLoot: 9,
    interiorLight: true,
    policeSpawn: (i, n) => { const a = (i / Math.max(1, n)) * 6.28 + rnd(); return { x: Math.sin(a) * 5.5, z: 0.2 + Math.cos(a) * 1.0 } },
    // the two ends of the middle hall: villagers leave by the west door and come in by the east one
    gates: [
      { role: 'exit', x: X0 + 0.3, z: 0.2, px: X0 + 2.2, pz: 0.2, yaw: Math.PI / 2 },
      { role: 'entry', x: X1 - 0.3, z: 0.2, px: X1 - 2.2, pz: 0.2, yaw: -Math.PI / 2 },
    ],
    strollPoint: (r) => ({ x: (r() * 2 - 1) * (X1 - 2), z: (r() * 2 - 1) * (Z1 - 2) }),
    strollCount: 100,
  }
}
