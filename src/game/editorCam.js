// The Map Workshop's free camera: WASD fly, Space / C up and down, Shift faster, right-drag to look, wheel to glide.
// A short left click (no drag) is a "pick" on the ground, which the active tool (place / delete) acts on.
import * as THREE from 'three'

export const editCam = { x: 0, y: 26, z: 36, yaw: Math.PI, pitch: -0.65, fresh: true }
const keys = new Set()

export function resetEditCam(world) {
  const c = world.cfg?.center || { x: 0, z: 0 }
  Object.assign(editCam, { x: c.x, y: 24, z: c.z + 30, yaw: Math.PI, pitch: -0.62, fresh: false })
}
const dirOf = () => { const cp = Math.cos(editCam.pitch); return new THREE.Vector3(Math.sin(editCam.yaw) * cp, Math.sin(editCam.pitch), Math.cos(editCam.yaw) * cp) }

export function updateEditCam(dt) {
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
  const u = (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') ? 1 : 0)
  const sp = (keys.has('ShiftLeft') ? 34 : 14) * dt, d = dirOf()
  editCam.x += (d.x * f - Math.cos(editCam.yaw) * r) * sp
  editCam.z += (d.z * f + Math.sin(editCam.yaw) * r) * sp
  editCam.y = Math.max(1.2, Math.min(90, editCam.y + (d.y * f + u) * sp))
}
export function applyEditCam(camera) {
  const d = dirOf()
  camera.position.set(editCam.x, editCam.y, editCam.z)
  camera.lookAt(editCam.x + d.x, editCam.y + d.y, editCam.z + d.z)
  if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix() }
  camera.updateMatrixWorld()
}

export function attachEditor(dom, getCamera, onPick, floorY = 0) {
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')
  const kd = (e) => { if (!typing(e)) { keys.add(e.code); if (e.code === 'Space') e.preventDefault() } }
  const ku = (e) => keys.delete(e.code)
  let drag = null, down = null
  const pd = (e) => { if (e.button === 2) drag = { x: e.clientX, y: e.clientY }; if (e.button === 0) down = { x: e.clientX, y: e.clientY, t: performance.now() } }
  const pm = (e) => { if (drag) { editCam.yaw -= (e.clientX - drag.x) * 0.0045; editCam.pitch = Math.max(-1.5, Math.min(1.45, editCam.pitch - (e.clientY - drag.y) * 0.0045)); drag = { x: e.clientX, y: e.clientY } } }
  const pu = (e) => {
    if (e.button === 2) drag = null
    if (e.button === 0 && down) {
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), quick = performance.now() - down.t < 500
      down = null
      if (moved < 6 && quick) {
        const r = dom.getBoundingClientRect(), cam = getCamera()
        const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam)
        const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY), new THREE.Vector3())
        if (hit) onPick(hit.x, hit.z)
      }
    }
  }
  const wh = (e) => { const d = dirOf(); const s = -e.deltaY * 0.03; editCam.x += d.x * s; editCam.y = Math.max(1.2, Math.min(90, editCam.y + d.y * s)); editCam.z += d.z * s; e.preventDefault() }
  const cm = (e) => e.preventDefault()
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
  dom.addEventListener('pointerdown', pd); window.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu)
  dom.addEventListener('wheel', wh, { passive: false }); dom.addEventListener('contextmenu', cm)
  return () => {
    window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku)
    dom.removeEventListener('pointerdown', pd); window.removeEventListener('pointermove', pm); window.removeEventListener('pointerup', pu)
    dom.removeEventListener('wheel', wh); dom.removeEventListener('contextmenu', cm); keys.clear()
  }
}
