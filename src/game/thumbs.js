// Little pictures for the Map Workshop: a close-up of each character's face and a snapshot of each object, drawn once with a
// small private WebGL renderer and cached as data URLs. Jobs run one at a time so the screen never freezes.
import * as THREE from 'three'
import { lib } from './props.js'
import { Actor } from './actors.js'
import { DeerActor } from './deer.js'

let R = null, scene = null, cam = null
function init() {
  if (R) return
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  R.setPixelRatio(1); R.setSize(112, 112)
  scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f98a8, 2.3))
  const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(2, 3, 4); scene.add(d)
  cam = new THREE.PerspectiveCamera(28, 1, 0.01, 200)
}
const snap = () => { R.render(scene, cam); return R.domElement.toDataURL('image/png') }

function drawObject(key) {
  const geo = lib.geos[key]; if (!geo) return null
  let mat = lib.mats[key]; if (Array.isArray(mat)) mat = mat[0]
  const mesh = new THREE.Mesh(geo, mat)
  scene.add(mesh)
  geo.computeBoundingBox()
  const box = geo.boundingBox, size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3())
  const dist = (Math.max(size.x, size.y, size.z) * 0.62) / Math.tan(THREE.MathUtils.degToRad(14))
  cam.position.set(c.x + dist * 0.62, c.y + dist * 0.42, c.z + dist * 0.78); cam.lookAt(c)
  const url = snap()
  scene.remove(mesh)
  return url
}

function drawFace(slug) {
  const actor = slug === 'deer' ? new DeerActor({ scale: 1.15 }) : new Actor(slug, { scale: 1 })
  scene.add(actor.root)
  const box = new THREE.Box3().setFromObject(actor.root), h = box.max.y - box.min.y
  const y = box.max.y - h * 0.075
  cam.position.set(0, y, h * 0.5); cam.lookAt(0, y - h * 0.005, 0)
  const url = snap()
  scene.remove(actor.root); actor.dispose()
  return url
}

// a full-length portrait (for the end-of-round cast reveal)
function drawBody(slug) {
  const W = 150, H = 230
  R.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix()
  const actor = slug === 'deer' ? new DeerActor({ scale: 1.15 }) : new Actor(slug, { scale: 1 })
  if (actor.mixer) actor.mixer.update(0.7); else actor.update(0.7, 0.7)                                           // (a few frames into the idle clip, so it is not in the bind pose)
  actor.root.rotation.y = 0.35
  scene.add(actor.root)
  const box = new THREE.Box3().setFromObject(actor.root), h = box.max.y - box.min.y, mid = box.min.y + h * 0.5
  const dist = (h * 0.58) / Math.tan(THREE.MathUtils.degToRad(14))
  cam.position.set(0, mid + h * 0.04, dist); cam.lookAt(0, mid, 0)
  const url = snap()
  scene.remove(actor.root); actor.dispose()
  R.setSize(112, 112); cam.aspect = 1; cam.updateProjectionMatrix()
  return url
}

const cache = new Map(), queue = []
let busy = false
function pump() {
  if (busy || !queue.length) return
  busy = true
  const job = queue.shift()
  setTimeout(() => {
    let out = null
    try { init(); out = job.fn() } catch (e) { console.warn('[shhh] thumbnail failed', e) }
    job.res(out); busy = false; setTimeout(pump, 30)         // a breather between pictures keeps the screen responsive
  }, 0)
}
const job = (id, fn) => { if (!cache.has(id)) cache.set(id, new Promise((res) => { queue.push({ fn, res }); pump() })); return cache.get(id) }

export const objectThumb = (key) => job('o:' + key, () => drawObject(key))
export const faceThumb = (slug) => job('f:' + slug, () => drawFace(slug))
export const bodyThumb = (slug) => job('b:' + slug, () => drawBody(slug))
