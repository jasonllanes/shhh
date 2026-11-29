import * as THREE from 'three'
import { world, mulberry32 } from './world.js'
import { mesh } from './village.js'
import { instancePieces } from './props.js'

// The office scene: every wall, desk, chair, door and gadget is a model (maps/office.js places them). This file only adds the
// ground outside the building and drives the swinging doors / dipping walls.
export function buildOffice() {
  const g = new THREE.Group()
  const rnd = mulberry32(5)
  g.add(mesh(new THREE.BoxGeometry(400, 0.2, 400), '#2b2836', { y: -0.12, cast: false }))
  const inst = instancePieces(world.pieces, rnd)
  g.add(inst.group)
  function update(t, dt, focus, camPos) { inst.tick(dt, focus, camPos) }
  function dispose() { inst.dispose(); g.removeFromParent() }
  return { group: g, update, dispose, setDoor: inst.setDoor, setRoof: inst.setRoof }
}
