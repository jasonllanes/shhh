import * as THREE from 'three'

const MATS = new Map()
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o)
  if (!MATS.has(key)) MATS.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, metalness: 0, ...o }))
  return MATS.get(key)
}
export function mesh(geo, color, p = {}) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? mat(color, p.mat) : color)
  m.position.set(p.x || 0, p.y || 0, p.z || 0)
  m.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0)
  m.scale.set(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1)
  m.castShadow = p.cast !== false
  m.receiveShadow = p.receive !== false
  return m
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg)
const cone = (r, h, seg = 7) => new THREE.ConeGeometry(r, h, seg)
const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d)
// Gable roof: triangular prism spanning `span` across z, `height` tall, ridge running `length` along x.
function gable(span, height, length) {
  const sh = new THREE.Shape()
  sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, height); sh.closePath()
  const g = new THREE.ExtrudeGeometry(sh, { depth: length, bevelEnabled: false })
  g.translate(0, 0, -length / 2)
  g.rotateY(Math.PI / 2)
  return g
}

// Big low-poly ground plane with vertex-colour variation and hills beyond `hillStart`.
export function groundMesh(colors = ['#9fd36b', '#8cc65f', '#79b556'], hillStart = 56) {
  const geo = new THREE.PlaneGeometry(260, 260, 100, 100)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3)
  const c1 = new THREE.Color(colors[0]), c2 = new THREE.Color(colors[1]), c3 = new THREE.Color(colors[2]), tmp = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x, z)
    const hill = Math.max(0, d - hillStart)
    pos.setY(i, hill * 0.32 + (hill > 0 ? Math.sin(x * 0.21) * Math.cos(z * 0.17) * 2.2 * Math.min(1, hill / 8) : 0))
    const n = (Math.sin(x * 0.35) + Math.cos(z * 0.29) + Math.sin((x + z) * 0.13)) / 3
    tmp.copy(c1).lerp(c2, n * 0.5 + 0.5).lerp(c3, Math.min(1, hill / 18))
    col.set([tmp.r, tmp.g, tmp.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }))
  m.receiveShadow = true
  return m
}

// Drifting low-poly clouds; pushes each cloud into anim.cloud for the update loop.
export function cloudsGroup(rnd, anim) {
  const out = []
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group()
    const n = 4 + ((rnd() * 3) | 0)
    for (let k = 0; k < n; k++) c.add(mesh(ico(2.2 + rnd() * 1.6, 0), '#ffffff', { x: k * 2.6 - n, y: rnd() * 0.9, z: rnd() * 1.6, sy: 0.7, mat: { emissive: '#fff3e0', emissiveIntensity: 0.35, roughness: 1 }, cast: false, receive: false }))
    c.position.set((rnd() - 0.5) * 220, 32 + rnd() * 14, (rnd() - 0.5) * 220)
    c.userData.speed = 0.6 + rnd() * 0.8
    anim.cloud.push(c); out.push(c)
  }
  return out
}
