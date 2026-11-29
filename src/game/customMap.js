// Custom maps (Map Workshop). A custom map is one of the three generated maps plus some changes:
//   characters : which character skins exist on that map (null = all of them)
//   hide       : object keys (e.g. 'off/Desk_Cabinet') that are left out of it
//   extra      : { objectKey: count } objects scattered in on top of what the map makes
// It travels inside the room settings online, so everybody builds the same map; this file has no heavy imports on purpose.
export const clean = (c) => {
  if (!c || typeof c !== 'object') return null
  const str = (v, n) => String(v ?? '').slice(0, n)
  const extra = {}
  for (const [k, n] of Object.entries(c.extra || {}).slice(0, 60)) { const v = Math.max(0, Math.min(30, Math.round(+n) || 0)); if (v) extra[str(k, 60)] = v }
  return {
    id: str(c.id, 24), name: str(c.name, 28) || 'Custom map', base: ['forest', 'office', 'dungeon'].includes(c.base) ? c.base : 'forest',
    characters: Array.isArray(c.characters) ? c.characters.slice(0, 40).map((x) => str(x, 30)) : null,
    hide: Array.isArray(c.hide) ? c.hide.slice(0, 500).map((x) => str(x, 60)) : [],
    extra,
  }
}

// Called by loadMap() after the generator has run and before the navigation grid is baked.
export function applyCustomMap(world, custom, seed, propSize, mulberry32) {
  if (!custom) return
  const hide = new Set(custom.hide || [])
  const rnd = mulberry32(((seed * 7919 + 13) >>> 0) || 1)
  const sizeOf = (k) => { try { return propSize(k) || [1, 1, 1] } catch { return [1, 1, 1] } }
  const radius = (k, s = 1) => { const z = sizeOf(k); return Math.min(2.0, 0.5 * Math.max(z[0], z[2]) * s + 0.25) }
  const near = (x, z, r) => (o) => Math.hypot(o.x - x, o.z - z) < r

  if (hide.size) {
    const drop = []
    if (world.pieces) {
      const keep = []
      for (const p of world.pieces) { if (hide.has(p.k) && p.door === undefined) drop.push([p.x, p.z, radius(p.k, p.s || 1), p.k]); else keep.push(p) }
      world.pieces.length = 0; world.pieces.push(...keep)
    }
    if (world.dungeon?.pieces) {
      const keep = []
      for (const p of world.dungeon.pieces) { if (hide.has('dun/' + p.n)) drop.push([p.x, p.z, radius('dun/' + p.n), 'dun/' + p.n]); else keep.push(p) }
      world.dungeon.pieces.length = 0; world.dungeon.pieces.push(...keep)
    }
    for (const [x, z, r] of drop) {
      // its solid footprint goes too (but never a wall or a door)
      world.colliders = world.colliders.filter((c) => c.door || (c.type === 'box' ? Math.max(c.hw, c.hd) > 2.2 : c.r > 2.2) || !near(x, z, r)(c))
      world.posts = world.posts.filter((q) => !((q.kind === 'sit' || q.kind === 'desk') && near(x, z, Math.max(r, 0.9))(q)))
      world.lootSpots = world.lootSpots.filter((l) => !(l.y > 0.3 && near(x, z, r)(l)))
    }
  }

  for (const [key, n] of Object.entries(custom.extra || {})) {
    const dun = key.startsWith('dun/')
    if (world.dungeon && !dun) continue                                  // the dungeon only draws its own piece set
    for (let i = 0; i < n; i++) {
      const base = world.posts.length ? world.posts[Math.floor(rnd() * world.posts.length)] : { x: (rnd() - 0.5) * 30, z: (rnd() - 0.5) * 30 }
      const a = rnd() * 6.283, d = 1.6 + rnd() * 2.6
      const x = base.x + Math.cos(a) * d, z = base.z + Math.sin(a) * d, yaw = rnd() * 6.283
      if (world.dungeon) world.dungeon.pieces.push({ n: key.slice(4), x, y: 0, z, yaw })
      else { const s = key.startsWith('off/') ? 1.25 : 1; world.pieces.push({ k: key, x, y: 0, z, yaw, s }) }
      world.colliders.push({ type: 'circle', x, z, r: Math.max(0.25, radius(key) * 0.7), low: false })
    }
  }
}
