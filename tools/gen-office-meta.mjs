// Reads every office GLB and writes src/game/maps/officeMeta.js: for each piece its size [w,h,d] (metres, after the node
// transform) and a handful of footprint boxes [cx, cz, hw, hd] (in the piece's own frame: +x right, +z "down" in plan) so the
// map generator can build colliders that match what is drawn — including L-shaped desks. Run after tools/convert_office.py.
import fs from 'node:fs'
import path from 'node:path'

const DIR = 'public/models/office'
const CELL = 0.1

// 4x4 matrix helpers (column-major, like glTF)
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o }
function trs(n) {
  if (n.matrix) return n.matrix
  const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1]
  const [x, y, z, w] = q
  const r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]
  return mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1], mul(r, [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1]))
}
const apply = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]

function read(file) {
  const b = fs.readFileSync(file)
  const jl = b.readUInt32LE(12)
  const j = JSON.parse(b.slice(20, 20 + jl).toString())
  const bin = b.slice(20 + jl + 8)
  const tris = []
  const visit = (ni, parent) => {
    const n = j.nodes[ni], m = mul(parent, trs(n))
    if (n.mesh !== undefined) {
      for (const p of j.meshes[n.mesh].primitives) {
        const a = j.accessors[p.attributes.POSITION], bv = j.bufferViews[a.bufferView]
        const off = (bv.byteOffset || 0) + (a.byteOffset || 0), st = bv.byteStride || 12
        const P = []
        for (let i = 0; i < a.count; i++) P.push(apply(m, [bin.readFloatLE(off + i * st), bin.readFloatLE(off + i * st + 4), bin.readFloatLE(off + i * st + 8)]))
        let idx
        if (p.indices !== undefined) {
          const ia = j.accessors[p.indices], ib = j.bufferViews[ia.bufferView], io = (ib.byteOffset || 0) + (ia.byteOffset || 0)
          const sz = ia.componentType === 5125 ? 4 : ia.componentType === 5123 ? 2 : 1
          idx = Array.from({ length: ia.count }, (_, i) => (sz === 4 ? bin.readUInt32LE(io + i * 4) : sz === 2 ? bin.readUInt16LE(io + i * 2) : bin[io + i]))
        } else idx = Array.from({ length: a.count }, (_, i) => i)
        for (let i = 0; i + 2 < idx.length; i += 3) tris.push([P[idx[i]], P[idx[i + 1]], P[idx[i + 2]]])
      }
    }
    for (const c of n.children || []) visit(c, m)
  }
  for (const r of j.scenes[0].nodes) visit(r, I())
  return tris
}

function analyse(tris) {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]
  for (const t of tris) for (const p of t) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]) }
  const size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]]
  // rasterise the footprint of everything higher than 12 cm above the floor-level of the piece
  const cut = mn[1] + Math.min(0.12, size[1] * 0.5)
  const x0 = Math.floor(mn[0] / CELL), z0 = Math.floor(mn[2] / CELL)
  const W = Math.ceil(size[0] / CELL) + 1, H = Math.ceil(size[2] / CELL) + 1
  const g = Array.from({ length: H }, () => new Uint8Array(W))
  for (const t of tris) {
    if (Math.max(t[0][1], t[1][1], t[2][1]) < cut) continue
    const txs = t.map((p) => p[0]), tzs = t.map((p) => p[2])
    const ax = Math.floor(Math.min(...txs) / CELL) - x0, bx = Math.floor(Math.max(...txs) / CELL) - x0
    const az = Math.floor(Math.min(...tzs) / CELL) - z0, bz = Math.floor(Math.max(...tzs) / CELL) - z0
    for (let zi = az; zi <= bz; zi++) for (let xi = ax; xi <= bx; xi++) if (zi >= 0 && xi >= 0 && zi < H && xi < W) g[zi][xi] = 1
  }
  // greedy rectangle cover (largest-first)
  const boxes = []
  for (let k = 0; k < 6; k++) {
    let best = null
    for (let zi = 0; zi < H; zi++) for (let xi = 0; xi < W; xi++) {
      if (!g[zi][xi]) continue
      let wmax = 0; while (xi + wmax < W && g[zi][xi + wmax]) wmax++
      let w = wmax
      for (let h = 1; zi + h - 1 < H; h++) {
        let rw = 0; while (rw < w && xi + rw < W && g[zi + h - 1][xi + rw]) rw++
        if (rw === 0) break
        w = rw
        const area = w * h
        if (!best || area > best.area) best = { xi, zi, w, h, area }
      }
    }
    if (!best || best.area < 3) break
    for (let zi = best.zi; zi < best.zi + best.h; zi++) for (let xi = best.xi; xi < best.xi + best.w; xi++) g[zi][xi] = 0
    boxes.push([+((x0 + best.xi + best.w / 2) * CELL).toFixed(2), +((z0 + best.zi + best.h / 2) * CELL).toFixed(2), +((best.w * CELL) / 2).toFixed(2), +((best.h * CELL) / 2).toFixed(2)])
  }
  if (!boxes.length) boxes.push([+((mn[0] + mx[0]) / 2).toFixed(2), +((mn[2] + mx[2]) / 2).toFixed(2), +(size[0] / 2).toFixed(2), +(size[2] / 2).toFixed(2)])
  return { size: size.map((v) => +v.toFixed(2)), boxes, bb: [+mn[0].toFixed(2), +mn[2].toFixed(2), +mx[0].toFixed(2), +mx[2].toFixed(2)] }
}

const out = {}
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.glb'))) out[f.replace('.glb', '')] = analyse(read(path.join(DIR, f)))
fs.writeFileSync('public/models/office/manifest.json', JSON.stringify(Object.keys(out)))
fs.writeFileSync('src/game/maps/officeMeta.js', `// generated by tools/gen-office-meta.mjs — size [w,h,d] (m), footprint boxes [cx,cz,hw,hd] and plan bounds [minx,minz,maxx,maxz] per piece\nexport const OFFICE = ${JSON.stringify(out)}\n`)
console.log('office meta for', Object.keys(out).length, 'pieces')
for (const k of ['Office_Desk_4', 'Office_Desk_4_Two', 'Desk_Drawers', 'Wall_Standard', 'Wall_Standard_Door', 'Chair_Swivel_B', 'Counter_Unit_A', 'Bookshelf']) console.log(k, JSON.stringify(out[k]))
