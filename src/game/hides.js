// Hiding spots (Sanity Mode): lockers in the Office, kegs and crates in the Dungeon and the Forest.
//   · keg + crate: "Crates and Barrels" low-poly models by jhonyy (CC BY 4.0), loaded from OBJ + the hand-painted textures.
//   · locker: the tall cabinet from "Lockers And Rack Pack 1", with a front (vents + handle) added here.
// Every model stands on the ground at the origin, its front facing +Z (so a yaw of θ faces (sin θ, cos θ), like the characters).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'

const BASE = import.meta.env.BASE_URL
export const hideAssets = { ready: false, loading: null, locker: null, keg: null, crate: null }

// what the player sees through (and how big the spot is): the camera sits `eye` metres up, inside it
export const HIDE_KINDS = {
  locker: { eye: 1.58, r: 0.62, hw: 0.46, hd: 0.32, name: 'locker' },
  keg: { eye: 1.12, r: 0.62, hw: 0.6, hd: 0.6, name: 'keg' },
  crate: { eye: 0.98, r: 0.7, hw: 0.62, hd: 0.62, name: 'crate' },
}

export function loadHides() {
  if (hideAssets.loading) return hideAssets.loading
  const tl = new THREE.TextureLoader(), obj = new OBJLoader()
  const tex = (n) => new Promise((res, rej) => tl.load(`${BASE}models/hide/${n}.png`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t) }, undefined, rej))
  const model = async (file, texName) => {
    const [o, map] = await Promise.all([obj.loadAsync(`${BASE}models/hide/${file}.obj`), tex(texName)])
    o.traverse((m) => { if (m.isMesh) { m.material = new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0 }); m.castShadow = true; m.receiveShadow = true } })
    const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3())
    o.position.set(-c.x, -b.min.y, -c.z)                              // centred, standing on the ground
    const g = new THREE.Group(); g.add(o)
    return { g, h: b.max.y - b.min.y }
  }
  hideAssets.loading = Promise.all([
    model('barrel02', 'Barrel'), model('crate01', 'Crate01'),
    new GLTFLoader().loadAsync(`${BASE}models/hide/locker.glb`),
  ]).then(([keg, crate, lk]) => {
    hideAssets.keg = keg; hideAssets.crate = crate; hideAssets.locker = lk.scene
    hideAssets.ready = true
  }).catch((e) => { console.warn('[shhh] hiding spot models failed to load', e); hideAssets.loading = null })
  return hideAssets.loading
}

const metal = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.35, ...o })
const dark = new THREE.MeshStandardMaterial({ color: '#10141a', roughness: 0.9 })

// a locker: the cabinet body (stretched to a proper locker size), a door seam, vent slits near the top (what you look through) and a handle
function buildLocker() {
  const g = new THREE.Group()
  const body = hideAssets.locker.clone(true)
  const raw = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3())
  const W = 0.92, H = 1.95, D = 0.6
  body.scale.set(W / raw.x, H / raw.y, D / raw.z)
  body.traverse((m) => { if (m.isMesh) { m.material = metal('#6f8da6'); m.castShadow = true; m.receiveShadow = true } })
  g.add(body)
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = false; g.add(m); return m }
  const zf = D / 2 + 0.004
  // (flat one-sided decals, so that from inside the locker they are invisible and the vents are real holes to look through)
  const decal = (w, h, x, y) => add(new THREE.PlaneGeometry(w, h), dark, x, y, zf)
  decal(0.012, H - 0.16, 0, H / 2)                                                  // the door's edge
  decal(W - 0.14, 0.012, 0, 0.1); decal(W - 0.14, 0.012, 0, H - 0.06)
  for (let i = 0; i < 3; i++) decal(0.5, 0.032, 0, 1.6 + (i - 1) * 0.085)           // vents
  add(new THREE.BoxGeometry(0.035, 0.2, 0.05), metal('#cfd6dc', { metalness: 0.7 }), 0.3, 1.0, zf + 0.02)                    // handle
  add(new THREE.BoxGeometry(0.1, 0.05, 0.012), metal('#2c3a47'), -0.3, 1.9, zf)                                              // a name plate
  return g
}

// returns a fresh model of the kind, or null while the models are not loaded
export function buildHide(kind) {
  if (!hideAssets.ready) return null
  if (kind === 'locker') return buildLocker()
  const src = hideAssets[kind]
  const g = src.g.clone(true)
  const s = kind === 'keg' ? 1.9 : 1.7                                 // (the models are small; big enough here to hide in)
  g.scale.setScalar(s)
  return g
}
