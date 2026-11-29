// Buildings and market stalls assembled from real asset models (no hand-made geometry).
// Pure data: helpers call api.emit(key, x, z, yaw, scale, y, extra) for every model and api.box(...) for colliders.
// Local frame of a structure: +Z is its front (the door), +X is to its right; yaw θ turns it so the front faces (sin θ, cos θ).
import { size } from './propSizes.js'

export const WALL_S = 0.85                 // dungeon walls (4 m) are scaled so a cabin is a comfortable 3.4 m per wall
export const WALL_L = 4 * WALL_S
const HALF_T = 0.5 * WALL_S
export const DOOR_GAP = 1.5                // width of the walk-through opening (collider)

export const toWorld = (c, lx, lz) => {
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw)
  return { x: c.x + lx * cs + lz * sn, z: c.z - lx * sn + lz * cs }
}

const BANNERS = ['dun/banner_red', 'dun/banner_blue', 'dun/banner_green', 'dun/banner_yellow', 'dun/banner_shield_red', 'dun/banner_shield_blue', 'dun/banner_shield_green', 'dun/banner_shield_yellow']

// A house of nx × nz wall segments with a real door, a flat roof you can lift off by stepping inside, and furniture.
// api: { emit, box, doorBox, doors } ; h: { x, z, nx, nz, yaw, variant, index }
// Returns { w, d, hw, hd, door (spot in front), door obj, slots: treasure surfaces inside [{x,z,y}] }
export function buildHouse(h, api, rnd) {
  const S = WALL_S, L = WALL_L
  const w = h.nx * L, d = h.nz * L
  const c = { x: h.x, z: h.z, yaw: h.yaw }
  const put = (key, lx, lz, lyaw, s = S, y = 0, extra) => { const p = toWorld(c, lx, lz); api.emit(key, p.x, p.z, h.yaw + lyaw, s, y, extra) }
  const boxL = (lx, lz, hw, hd, low = false) => { const p = toWorld(c, lx, lz); api.box(p.x, p.z, hw, hd, h.yaw, low) }
  const doorI = Math.floor(h.nx / 2)
  const segX = (i) => -w / 2 + L / 2 + i * L
  const segZ = (j) => -d / 2 + L / 2 + j * L
  const doorLx = segX(doorI)
  const plain = () => { const r = rnd(); return r < 0.12 ? 'dun/wall_cracked' : r < 0.3 ? 'dun/wall_window_closed' : 'dun/wall' }

  // walls (the door segment is a swappable closed/open door piece)
  const gapPos = toWorld(c, doorLx, d / 2)
  const door = { id: api.doors.length, x: gapPos.x, z: gapPos.z, yaw: h.yaw, open: false, t: 0, house: h.index, gap: DOOR_GAP }
  api.doors.push(door)
  for (let i = 0; i < h.nx; i++) {
    if (i === doorI) put('dun/wall_doorway', segX(i), d / 2, 0, S, 0, { door: door.id })
    else put(plain(), segX(i), d / 2, 0)
    put(plain(), segX(i), -d / 2, Math.PI)
  }
  for (let j = 0; j < h.nz; j++) { put(plain(), -w / 2, segZ(j), -Math.PI / 2); put(plain(), w / 2, segZ(j), Math.PI / 2) }
  for (let i = 0; i <= h.nx; i++) for (const lz of [-d / 2, d / 2]) put('dun/pillar', -w / 2 + i * L, lz, 0)
  for (let j = 1; j < h.nz; j++) for (const lx of [-w / 2, w / 2]) put('dun/pillar', lx, -d / 2 + j * L, 0)
  // roof: separate pieces per house so it can be hidden while somebody is inside
  for (let i = 0; i < h.nx; i++) for (let j = 0; j < h.nz; j++) put('dun/ceiling_tile', segX(i), segZ(j), 0, S * 1.22, 3.4 + ((i + j) % 2) * 0.012, { roof: h.index })
  // wooden floor inside
  for (let i = 0; i < h.nx; i++) for (let j = 0; j < h.nz; j++) put(rnd() < 0.5 ? 'dun/floor_wood_large' : 'dun/floor_wood_large_dark', segX(i), segZ(j), Math.floor(rnd() * 4) * Math.PI / 2, S, -0.085)
  // porch, banner and torches
  put('dun/floor_wood_large', doorLx, d / 2 + L / 2 + 0.2, 0, S, -0.085)
  const bi = doorI === 0 ? 1 : 0
  if (h.nx > 1) put(BANNERS[h.variant % BANNERS.length], segX(bi), d / 2, 0, S, 0.4)
  put('dun/torch_mounted', doorLx - 1.3, d / 2 + HALF_T, 0, S, 1.7)
  put('dun/torch_mounted', doorLx + 1.3, d / 2 + HALF_T, 0, S, 1.7)

  // wall colliders: the front wall has a gap for the door
  const T = HALF_T + 0.08
  const left = (-w / 2) , gl = doorLx - DOOR_GAP / 2, gr = doorLx + DOOR_GAP / 2, right = w / 2
  boxL((left - T + gl) / 2, d / 2, (gl - left + T) / 2, T)           // the ends facing the gap stay flush with it
  boxL((gr + right + T) / 2, d / 2, (right - gr + T) / 2, T)
  boxL(0, -d / 2, w / 2 + T, T)
  boxL(-w / 2, 0, T, d / 2 + T); boxL(w / 2, 0, T, d / 2 + T)
  const dp = toWorld(c, doorLx, d / 2)
  api.doorBox(dp.x, dp.z, DOOR_GAP / 2 + 0.02, T, h.yaw, door)

  // ---- furniture inside (kept clear of the door lane) ----
  const tx = Math.max(-w / 2 + 1.7, doorLx - 2.5)
  const furn = (key, lx, lz, lyaw, s, low = true) => { put(key, lx, lz, lyaw, s); const [fw, , fd] = size(key); boxL(lx, lz, (fw * s) / 2 * 0.9, (fd * s) / 2 * 0.9, low) }
  put('furn/rug_rectangle_stripes_A', tx, -0.2, 0, 0.85, 0.045)
  furn('furn/table_medium', tx, -0.2, 0, S)
  furn('furn/chair_stool_wood', tx, 1.35, Math.PI, S)
  furn('furn/shelf_B_large', -w / 2 + 2.3, -d / 2 + 0.7, 0, S * 1.05, false)
  furn('furn/table_small', w / 2 - 1.1, -d / 2 + 1.1, 0, S)
  furn('dun/barrel_large', -w / 2 + 0.85, d / 2 - 0.95, 0, 0.6)
  furn('rest/crate', w / 2 - 0.95, d / 2 - 1.0, 0.3, 0.38)
  const slots = [
    { ...toWorld(c, tx, -0.2), y: 1.0 * S },
    { ...toWorld(c, w / 2 - 1.1, -d / 2 + 1.1), y: 1.0 * S },
  ]
  return { w, d, hw: w / 2 + T, hd: d / 2 + T, door: toWorld(c, doorLx, d / 2 + 1.5), doorObj: door, slots, inside: (px, pz) => {
    const dx = px - h.x, dz = pz - h.z, cs = Math.cos(h.yaw), sn = Math.sin(h.yaw)
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
    return Math.abs(lx) < w / 2 - 0.2 && Math.abs(lz) < d / 2 - 0.2
  } }
}

// A market stall: a long table set with goods and a couple of crates at either end.
const GOODS = [
  ['rest/jar_B_large', 0.9], ['rest/jar_A_large', 0.9], ['rest/bowl', 0.9], ['furn/book_set', 0.8], ['rest/cuttingboard', 0.9], ['rest/jar_C_large', 0.9], ['rest/food_burger', 0.8],
]
export function buildStall(s, emit, rnd) {
  const c = { x: s.x, z: s.z, yaw: s.yaw }
  const put = (key, lx, lz, lyaw, sc, y = 0) => { const p = toWorld(c, lx, lz); emit(key, p.x, p.z, s.yaw + lyaw, sc, y) }
  put('furn/table_medium_long', 0, 0, 0, 1)
  for (const lx of [-0.35, 0.35]) { const [k, sc] = GOODS[Math.floor(rnd() * GOODS.length)]; put(k, lx, (rnd() - 0.5) * 0.4, rnd() * 6, sc, 1.0) }
  put(['rest/crate_carrots', 'rest/crate_potatoes', 'rest/crate_tomatoes', 'rest/crate_onions', 'rest/crate_lettuce'][Math.floor(rnd() * 5)], 2.15, -0.3, 0.2, 0.5)
  put('res/Textiles_Stack_Small', -2.2, -0.2, 0.3, 0.42)
  return { hw: 1.55, hd: 1.05 }
}

// size of the footprint of a prop at a scale: [halfWidth, halfDepth]
export const footprint = (key, s = 1) => { const [w, , d] = size(key); return [(w * s) / 2, (d * s) / 2] }
