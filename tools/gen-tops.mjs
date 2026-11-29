// Measures, for every model the maps use, the height and centre of its highest *flat top surface* (a seat cushion, a table top,
// a counter...) and writes src/game/maps/propTops.js:  key -> [top (m above the model's lowest point), cx, cz]  (model frame, before scaling)
// The game uses it to lower seated characters onto the real seat height and to put items exactly on the surface under them.
import fs from 'node:fs'
import path from 'node:path'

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

function load(file) {
  if (file.endsWith('.glb')) {
    const b = fs.readFileSync(file), jl = b.readUInt32LE(12)
    return { j: JSON.parse(b.slice(20, 20 + jl).toString()), bin: b.slice(20 + jl + 8) }
  }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'))
  return { j, bin: fs.readFileSync(path.join(path.dirname(file), j.buffers[0].uri)) }
}

function triangles({ j, bin }) {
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

function topSurface(tris) {
  let mnY = 1e9, mxY = -1e9, mnX = 1e9, mxX = -1e9, mnZ = 1e9, mxZ = -1e9
  for (const t of tris) for (const p of t) { mnY = Math.min(mnY, p[1]); mxY = Math.max(mxY, p[1]); mnX = Math.min(mnX, p[0]); mxX = Math.max(mxX, p[0]); mnZ = Math.min(mnZ, p[2]); mxZ = Math.max(mxZ, p[2]) }
  const foot = Math.max((mxX - mnX) * (mxZ - mnZ), 1e-4)
  const RES = 0.02, bins = new Map()
  for (const [a, b, c] of tris) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz); if (len < 1e-12) continue
    if (ny / len < 0.85) continue                                  // only up-facing triangles
    const area = len / 2
    const bin = Math.round(((a[1] + b[1] + c[1]) / 3) / RES)
    const e = bins.get(bin) || { area: 0, x: 0, z: 0, y: 0 }
    e.area += area; e.x += area * (a[0] + b[0] + c[0]) / 3; e.z += area * (a[2] + b[2] + c[2]) / 3; e.y += area * (a[1] + b[1] + c[1]) / 3
    bins.set(bin, e)
  }
  // the highest level (merging neighbouring bins) with at least 16% of the footprint area
  const keys = [...bins.keys()].sort((p, q) => q - p)
  for (const k of keys) {
    let area = 0, x = 0, z = 0, y = 0
    for (const kk of [k - 1, k, k + 1]) { const e = bins.get(kk); if (e) { area += e.area; x += e.x; z += e.z; y += e.y } }
    if (area >= foot * 0.16) return [+((y / area) - mnY).toFixed(3), +(x / area).toFixed(3), +(z / area).toFixed(3)]
  }
  return null
}

const out = {}
const scan = (dir, prefix, ext) => {
  if (!fs.existsSync(dir)) return
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f)
    if (fs.statSync(full).isDirectory()) { scan(full, `${prefix}${f}/`, ext); continue }
    if (!f.endsWith(ext)) continue
    try { const t = topSurface(triangles(load(full))); if (t) out[`${prefix}${f.slice(0, -ext.length)}`] = t } catch (e) { console.warn('skip', full, e.message) }
  }
}
for (const pack of fs.readdirSync('public/models/props').filter((p) => fs.statSync(path.join('public/models/props', p)).isDirectory())) scan(path.join('public/models/props', pack), `${pack}/`, '.gltf')
scan('public/models/forest/q', 'q/', '.glb')
scan('public/models/office', 'off/', '.glb')
fs.writeFileSync('src/game/maps/propTops.js', `// generated by tools/gen-tops.mjs — highest flat surface per model: [height above the lowest point, centre x, centre z] (model frame, unscaled)\nexport const TOPS = ${JSON.stringify(out)}\n`)
console.log('tops for', Object.keys(out).length, 'models')
for (const k of ['off/Chair_Swivel_B', 'off/Chair_A', 'off/Chair_B', 'off/Stool_A', 'off/Desk_Drawers', 'off/Table_Circular', 'furn/couch', 'furn/armchair', 'furn/chair_stool_wood', 'dun/stool', 'off/Counter_Unit_A', 'off/CoffeeTable', 'q/WoodLog', 'furn/table_medium_long', 'off/Floor', 'off/Office_Desk_4']) console.log(k.padEnd(26), JSON.stringify(out[k]))
