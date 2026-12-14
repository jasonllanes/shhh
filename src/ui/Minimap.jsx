import { useEffect, useRef } from 'react'
import { bus } from '../game/store.js'
import { world, BOUNDS } from '../game/world.js'

const SIZE = 280, RADIUS = 34

function dot(ctx, a, color, r) {
  ctx.fillStyle = color; ctx.strokeStyle = '#3a2542'; ctx.lineWidth = 0.4
  ctx.beginPath(); ctx.arc(a.x, a.z, r, 0, 7); ctx.fill(); ctx.stroke()
}

// Heading-up minimap drawn straight from the live simulation.
export function Minimap() {
  const ref = useRef()
  useEffect(() => {
    const c = ref.current, ctx = c.getContext('2d')
    c.width = c.height = SIZE
    let raf
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const sim = bus.sim
      if (!sim || sim.demo || !sim.human) return
      const h = sim.human
      const k = SIZE / 2 / RADIUS
      const rot = sim.cam.yaw - Math.PI
      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.save()
      ctx.translate(SIZE / 2, SIZE / 2)
      ctx.rotate(rot)
      ctx.scale(k, k)
      ctx.translate(-h.x, -h.z)
      if (world.id === 'dungeon' || world.id === 'office') {
        ctx.fillStyle = '#17111f'; ctx.fillRect(h.x - 80, h.z - 80, 160, 160)
        ctx.fillStyle = world.id === 'office' ? '#b9bccb' : '#9a90ad'
        if (world.id === 'office') { const f = world.floorRect; ctx.fillRect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0) } else for (const c of world.dungeon.cells) ctx.fillRect(c.x - 2, c.z - 2, 4.05, 4.05)
        ctx.fillStyle = '#4a4160'
        for (const c of world.colliders) {
          if (c.low || c.type !== 'box') continue
          ctx.save(); ctx.translate(c.x, c.z); ctx.rotate(-c.rot); ctx.fillRect(-c.hw, -c.hd, c.hw * 2, c.hd * 2); ctx.restore()
        }
      } else {
      // ground
      ctx.fillStyle = '#6fb75a'; ctx.beginPath(); ctx.arc(0, 0, BOUNDS + 4, 0, 7); ctx.fill()
      ctx.fillStyle = '#97d368'; ctx.beginPath(); ctx.arc(0, 0, BOUNDS, 0, 7); ctx.fill()
      // paths + plaza
      ctx.strokeStyle = '#ecd5a6'; ctx.lineCap = 'round'
      for (const p of world.paths) { ctx.lineWidth = p.w; ctx.beginPath(); ctx.moveTo(p.x1, p.z1); ctx.lineTo(p.x2, p.z2); ctx.stroke() }
      ctx.fillStyle = world.id === 'forest' ? '#d8be8b' : '#f0e0c0'; ctx.beginPath(); ctx.arc(0, 0, world.id === 'forest' ? 9 : 8.5, 0, 7); ctx.fill()
      if (world.id === 'village') { ctx.fillStyle = '#7cd3f0'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, 7); ctx.fill() }
      // pond, farm
      if (world.pond) { ctx.fillStyle = '#62c1e8'; ctx.beginPath(); ctx.arc(world.pond.x, world.pond.z, world.pond.r + 0.5, 0, 7); ctx.fill() }
      if (world.farm) { const f = world.farm; ctx.fillStyle = '#a97f5a'; ctx.fillRect(f.x - f.w / 2, f.z - f.d / 2, f.w, f.d) }
      // houses, mill, stalls, trees
      for (const hs of world.houses) {
        ctx.save(); ctx.translate(hs.x, hs.z); ctx.rotate(-hs.yaw)
        ctx.fillStyle = hs.roof; ctx.fillRect(-hs.w / 2, -hs.d / 2, hs.w, hs.d); ctx.restore()
      }
      for (const s of world.stalls) { ctx.save(); ctx.translate(s.x, s.z); ctx.rotate(-s.yaw); ctx.fillStyle = '#c9965f'; ctx.fillRect(-1.5, -1, 3, 2); ctx.restore() }
      ctx.fillStyle = '#3f9e63'
      for (const t of world.trees) if (!t.far) { ctx.beginPath(); ctx.arc(t.x, t.z, 0.9, 0, 7); ctx.fill() }
      }
      // theft alerts (police only)
      if (h.kind === 'police') {
        const ls = sim.lastSteal                                  // where the last theft happened (a rough area): stays on the map until the next one
        if (ls && !sim.alerts.some((al) => al.x === ls.x && al.z === ls.z)) {
          ctx.strokeStyle = 'rgba(255,60,100,0.75)'; ctx.lineWidth = 0.6; ctx.setLineDash([1.6, 1.2])
          ctx.beginPath(); ctx.arc(ls.x, ls.z, 10, 0, 7); ctx.stroke(); ctx.setLineDash([])
          ctx.fillStyle = 'rgba(255,60,100,0.10)'; ctx.fill()
        }
        if (ls) {
          const pulse = 1 + 0.25 * Math.sin(sim.time * 5)
          ctx.fillStyle = '#ff3355'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.5
          ctx.beginPath(); ctx.arc(ls.x, ls.z, 1.9 * pulse, 0, 7); ctx.fill(); ctx.stroke()
          ctx.fillStyle = '#fff'; ctx.font = 'bold 3px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', ls.x, ls.z + 0.15)
        }
        for (const al of sim.alerts) {
          ctx.strokeStyle = `rgba(255,60,100,${0.5 + 0.4 * Math.sin(sim.time * 4)})`; ctx.lineWidth = 0.9
          ctx.beginPath(); ctx.arc(al.x, al.z, al.r, 0, 7); ctx.stroke()
          ctx.fillStyle = 'rgba(255,60,100,0.18)'; ctx.fill()
        }
      }
      // treasure
      for (const l of sim.loot) {
        const task = sim.mode === 'sanity'                        // Sanity Mode: tasks show for everybody (yellow = to do, green = done)
        if (!task && (l.taken || (h.kind === 'police' && sim.status !== 'ended'))) continue
        ctx.save(); ctx.translate(l.x, l.z); ctx.rotate(Math.PI / 4)
        ctx.fillStyle = task && l.taken ? '#5fe08a' : '#ffd23f'; ctx.strokeStyle = task && l.taken ? '#1c6b3a' : '#7a4a00'; ctx.lineWidth = 0.35
        ctx.fillRect(-1, -1, 2, 2); ctx.strokeRect(-1, -1, 2, 2); ctx.restore()
      }
      // hiding spots (the citizen, in ghost time)
      if (sim.mode === 'sanity' && sim.ghostT > 0 && h.kind === 'police') {
        for (const s of sim.hides || []) { ctx.fillStyle = '#5fe08a'; ctx.strokeStyle = '#1c6b3a'; ctx.lineWidth = 0.35; ctx.fillRect(s.x - 1.1, s.z - 1.1, 2.2, 2.2); ctx.strokeRect(s.x - 1.1, s.z - 1.1, 2.2, 2.2) }
      }
      // teammates / spotted thieves
      for (const a of sim.agents) {
        if (a === h || a.hidden || !a.alive) continue
        if (sim.mode === 'sanity' && a.kind === 'thief' && h.kind === 'police') { if (sim.ghostT > 0) dot(ctx, a, '#ff2d2d', 1.6) }
        else if (a.kind === h.kind && a.kind !== 'npc' && !a.caught && sim.mode !== 'killer') dot(ctx, a, a.kind === 'thief' ? '#ff6fa5' : '#5fa8ff', 1.2)
        else if (a.spotted > 0 && h.kind === 'police') dot(ctx, a, '#ff3355', 1.6)
        else if (a.kind === 'police' && h.kind === 'thief' && sim.mode !== 'sanity') dot(ctx, a, '#ff2d2d', 1.5)       // (Sanity Mode: the ghosts do not get to see the citizen)
      }
      ctx.restore()
      // me: fixed arrow at the centre (the map turns with the camera)
      ctx.save(); ctx.translate(SIZE / 2, SIZE / 2); ctx.rotate(h.yaw - sim.cam.yaw)
      ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#3a2542'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'
      ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} />
}
