// Custom maps (Map Workshop). A custom map is one of the three generated maps plus some changes:
//   seed       : once a map has been edited its layout is fixed to this seed (so what you edited is what you play on)
//   characters : which character skins exist on that map (null = all of them)
//   hide       : object keys (e.g. 'off/Desk_Cabinet') that are left out of the map altogether
//   extra      : { objectKey: count } objects scattered in at random
//   put        : [{ k, x, z, yaw }] objects placed by hand
//   del        : [{ k, x, z }] objects of the generated map removed by hand
// It travels inside the room settings online, so everybody builds the same map; this file has no heavy imports on purpose.
export const clean = (c) => {
  if (!c || typeof c !== 'object') return null
  const str = (v, n) => String(v ?? '').slice(0, n)
  const num = (v) => Math.round((+v || 0) * 100) / 100
  const extra = {}
  for (const [k, n] of Object.entries(c.extra || {}).slice(0, 60)) { const v = Math.max(0, Math.min(30, Math.round(+n) || 0)); if (v) extra[str(k, 60)] = v }
  return {
    id: str(c.id, 24), name: str(c.name, 28) || 'Custom map', base: ['forest', 'office', 'dungeon'].includes(c.base) ? c.base : 'forest',
    seed: Number.isFinite(+c.seed) && c.seed !== null && c.seed !== undefined ? Math.abs(Math.round(+c.seed)) % 1000000000 : null,
    characters: Array.isArray(c.characters) ? c.characters.slice(0, 40).map((x) => str(x, 30)) : null,
    hide: Array.isArray(c.hide) ? c.hide.slice(0, 500).map((x) => str(x, 60)) : [],
    extra,
    put: Array.isArray(c.put) ? c.put.slice(0, 400).map((p) => ({ k: str(p?.k, 60), x: num(p?.x), z: num(p?.z), yaw: num(p?.yaw) })) : [],
    del: Array.isArray(c.del) ? c.del.slice(0, 400).map((p) => ({ k: str(p?.k, 60), x: num(p?.x), z: num(p?.z) })) : [],
  }
}

// Called by loadMap() after the generator has run and before the navigation grid is baked.
export function applyCustomMap(world, custom, seed, propSize, mulberry32) {
  if (!custom) return
  const hide = new Set(custom.hide || [])
  const dels = custom.del || []
  const rnd = mulberry32(((seed * 7919 + 13) >>> 0) || 1)
  const sizeOf = (k) => { try { return propSize(k) || [1, 1, 1] } catch { return [1, 1, 1] } }
  const radius = (k, s = 1) => { const z = sizeOf(k); return Math.min(2.0, 0.5 * Math.max(z[0], z[2]) * s + 0.25) }
  const near = (x, z, r) => (o) => Math.hypot(o.x - x, o.z - z) < r
  const isDel = (k, p) => dels.some((d) => d.k === k && Math.abs(d.x - p.x) < 0.06 && Math.abs(d.z - p.z) < 0.06)

  if (hide.size || dels.length) {
    const drop = []
    if (world.pieces) {
      const keep = []
      for (const p of world.pieces) { if (p.door === undefined && (hide.has(p.k) || isDel(p.k, p))) drop.push([p.x, p.z, radius(p.k, p.s || 1)]); else keep.push(p) }
      world.pieces.length = 0; world.pieces.push(...keep)
    }
    if (world.dungeon?.pieces) {
      const keep = []
      for (const p of world.dungeon.pieces) { const k = 'dun/' + p.n; if (hide.has(k) || isDel(k, p)) drop.push([p.x, p.z, radius(k)]); else keep.push(p) }
      world.dungeon.pieces.length = 0; world.dungeon.pieces.push(...keep)
    }
    for (const [x, z, r] of drop) {
      // its solid footprint goes too (but never a wall or a door)
      world.colliders = world.colliders.filter((c) => c.door || (c.type === 'box' ? Math.max(c.hw, c.hd) > 2.2 : c.r > 2.2) || !near(x, z, r)(c))
      world.posts = world.posts.filter((q) => !((q.kind === 'sit' || q.kind === 'desk') && near(x, z, Math.max(r, 0.9))(q)))
      world.lootSpots = world.lootSpots.filter((l) => !(l.y > 0.3 && near(x, z, r)(l)))
    }
  }

  const add = (key, x, z, yaw) => {
    const dun = key.startsWith('dun/')
    if (world.dungeon && !dun) return                                    // the dungeon only draws its own piece set
    if (world.dungeon) world.dungeon.pieces.push({ n: key.slice(4), x, y: 0, z, yaw })
    else { const s = key.startsWith('off/') ? 1.25 : 1; world.pieces.push({ k: key, x, y: 0, z, yaw, s }) }
    world.colliders.push({ type: 'circle', x, z, r: Math.max(0.25, radius(key) * 0.7), low: false })
  }
  for (const [key, n] of Object.entries(custom.extra || {})) {
    for (let i = 0; i < n; i++) {
      const base = world.posts.length ? world.posts[Math.floor(rnd() * world.posts.length)] : { x: (rnd() - 0.5) * 30, z: (rnd() - 0.5) * 30 }
      const a = rnd() * 6.283, d = 1.6 + rnd() * 2.6
      add(key, base.x + Math.cos(a) * d, base.z + Math.sin(a) * d, rnd() * 6.283)
    }
  }
  for (const p of custom.put || []) add(p.k, p.x, p.z, p.yaw)
}
