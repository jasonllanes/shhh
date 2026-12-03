import { useEffect, useRef, useState } from 'react'
import { useStore, bus } from '../game/store.js'
import { input, tapKey, holdKey, touchAim } from '../game/input.js'
import { TOUCH, SIZE, LOOK, placeOf, scaleOf, useLayout, setLayout, getLayout } from '../game/controls.js'

// What each button does. A pair is [press, release]; a single function is a tap.
const pause = () => useStore.getState().setPaused(true)
const ACT = {
  use: [() => holdKey('KeyE', true), () => holdKey('KeyE', false)],
  fire: [() => tapKey('KeyF')],
  aim: [() => touchAim(true), () => touchAim(false)],
  sit: [() => tapKey('KeyC')],
  inspect: [() => tapKey('KeyI')],
  carry: [() => tapKey('KeyR')],
  flash: [() => tapKey('KeyT')],
  swap: [() => tapKey('KeyX')],
  talk: [() => holdKey('KeyQ', true), () => holdKey('KeyQ', false)],
  run: [() => holdKey('ShiftLeft', true), () => holdKey('ShiftLeft', false)],
  view: [() => bus.sim?.toggleView()],
  pause: [pause],
  gview: [() => tapKey('KeyG')],
  next: [() => tapKey('Tab')],
  up: [() => holdKey('Space', true), () => holdKey('Space', false)],
  down: [() => holdKey('KeyC', true), () => holdKey('KeyC', false)],
  gpause: [pause],
}

ACT.carry2 = ACT.carry
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const spot = (p, s) => ({ left: `${p.x}%`, top: `${p.y}%`, transform: `translate(-50%, -50%) scale(${s})` })

// drag a control to a new place (layout editor)
function useDrag(id, on, onSel) {
  const drag = useRef(null)
  if (!on) return {}
  return {
    onPointerDown: (e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = e.pointerId; onSel?.(id) },
    onPointerMove: (e) => {
      if (drag.current !== e.pointerId) return
      const x = clamp((e.clientX / window.innerWidth) * 100, 4, 96), y = clamp((e.clientY / window.innerHeight) * 100, 6, 94)
      setLayout({ custom: { ...getLayout().custom, [id]: { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } } })
    },
    onPointerUp: () => { drag.current = null },
    onPointerCancel: () => { drag.current = null },
  }
}

function Stick({ c, p, s, editing, onSel, picked }) {
  const base = useRef(null), id = useRef(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const drag = useDrag(c.id, editing, onSel)
  const point = (e) => {
    const r = base.current.getBoundingClientRect(), R = r.width / 2
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R)
    const len = Math.hypot(dx, dy), k = len > R ? R / len : 1
    dx *= k; dy *= k
    setKnob({ x: dx / s, y: dy / s })
    const m = Math.hypot(dx, dy) / R
    if (m < 0.14) { input.sx = input.sy = 0; input.stickRun = false; return }
    input.sx = dx / R; input.sy = dy / R          // (walking or running is the Walk/Run switch's job, not how far the stick is pushed)
  }
  const end = () => { id.current = null; setKnob({ x: 0, y: 0 }); input.sx = input.sy = 0; input.stickRun = false }
  useEffect(() => () => { input.sx = input.sy = 0; input.stickRun = false }, [])
  const h = editing ? drag : { onPointerDown: (e) => { e.preventDefault(); id.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); point(e) }, onPointerMove: (e) => { if (id.current === e.pointerId) point(e) }, onPointerUp: end, onPointerCancel: end }
  return (
    <div className="tpos" style={spot(p, s)}>
      <div ref={base} className={`tstick ${editing ? 'editing' : ''} ${picked ? 'picked' : ''}`} {...h} onContextMenu={(e) => e.preventDefault()}>
        <i className="tstick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        {editing && <span className="tlabel">{c.label}</span>}
      </div>
    </div>
  )
}

function Button({ c, p, s, editing, on, badge, onSel, picked, claw, knife, hunt }) {
  const [down, setDown] = useState(false)
  const [latched, setLatched] = useState(false)           // (toggle buttons such as Run: tap on, tap off)
  const act = ACT[c.id] || []
  const drag = useDrag(c.id, editing, onSel)
  const press = (e) => {
    e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* gone */ }
    setDown(true)
    if (c.toggle) { const n = !latched; setLatched(n); act[n ? 0 : 1]?.() } else act[0]?.()
  }
  const release = () => { if (!down) return; setDown(false); if (!c.toggle && act.length > 1) act[1]() }
  const h = editing ? drag : { onPointerDown: press, onPointerUp: release, onPointerCancel: release }
  useEffect(() => () => { if (act.length > 1) act[1]() }, [])           // (a button that disappears lets go of its key)
  return (
    <div className="tpos" style={spot(p, s)}>
      {c.toggle ? (
        <button type="button" className={`tswitch ${latched ? 'on' : ''} ${editing ? 'editing' : ''} ${picked ? 'picked' : ''}`} {...h} onContextMenu={(e) => e.preventDefault()} aria-label={c.hint || c.label} aria-pressed={latched}>
          <i className="tknob" />
          <span className={latched ? '' : 'sel'}>🚶 Walk</span>
          <span className={latched ? 'sel' : ''}>💨 Run</span>
        </button>
      ) : (
      <button type="button" className={`tbtn ${c.size || ''} ${c.skill ? 'skillb' : ''} ${c.skill && badge === 0 ? 'spent' : ''} ${down || on ? 'down' : ''} ${editing ? 'editing' : ''} ${picked ? 'picked' : ''}`} {...h} onContextMenu={(e) => e.preventDefault()} aria-label={c.hint || c.label}>
        <span className="ti">{c.id === 'talk' && hunt ? '🌿' : c.id === 'fire' && claw ? '🐾' : c.id === 'fire' && knife ? '🗡' : c.icon}</span>
        <span className="tl">{c.id === 'talk' && hunt ? 'Graze' : c.id === 'fire' && claw ? 'Claw' : c.id === 'fire' && knife ? 'Stab' : c.label}</span>
        {badge != null && <span className="tbadge">×{badge}</span>}
      </button>
      )}
    </div>
  )
}

// the swipe-to-look layer behind the buttons: one finger turns the camera, two fingers (pinch) zoom the third-person camera
function LookPad() {
  const pts = useRef(new Map())
  const layout = useLayout()
  const k = 1.5 * LOOK[layout.look]
  const dist = () => { const a = [...pts.current.values()]; return a.length > 1 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0 }
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }
  const move = (e) => {
    const p = pts.current.get(e.pointerId); if (!p) return
    const before = dist()
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    p.x = e.clientX; p.y = e.clientY
    if (pts.current.size === 1) { input.dx += dx * k; input.dy += dy * k }
    else if (before) input.wheel -= (dist() - before) * 1.6
  }
  const up = (e) => { pts.current.delete(e.pointerId) }
  return <div className="touch-look" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
}

// the contextual prompt ("Sit here", "Talk to this villager"...) as a button you tap, with no hotkey shown
function PromptButton({ prompt }) {
  const code = `Key${prompt.key}`
  const [down, setDown] = useState(false)
  const up = () => { setDown(false); holdKey(code, false) }
  useEffect(() => () => holdKey(code, false), [code])
  const raw = prompt.text.replace('Hold E to ', 'Hold to ').replace(/^Press E to /, ''), text = raw.charAt(0).toUpperCase() + raw.slice(1)
  return (
    <button type="button" className={`tprompt ${down ? 'down' : ''}`} aria-label={text} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* gone */ } setDown(true); holdKey(code, true) }}
      onPointerUp={up} onPointerCancel={up}>{text}</button>
  )
}

// which buttons this player has right now
function wanted(c, hud) {
  if (c.id === 'inspect' && !hud.inspect) return false
  if (hud.rules === 'hunt' && ['use', 'sit', 'carry', 'carry2', 'flash', 'swap'].includes(c.id)) return false         // (a deer has no use for these)
  if (hud.monster && !['fire', 'stick', 'pause', 'view'].includes(c.id)) return false          // a monster can only claw (and walk)
  if (c.who === 'police' && !(hud.canKill && !(c.id === 'aim' && hud.mode === 'killer'))) return false
  if (c.who === 'thief' && hud.role !== 'thief') return false
  if (c.who === 'skill' && !hud.skills) return false
  if (c.id === 'flash' && hud.skills && !hud.skills.flashOn) return false
  return true
}

export function TouchControls({ hud, editing = false, page: forced, lookOnly = false, sel, onSel }) {
  const layout = useLayout()
  if (lookOnly) return <div className="touch-ui"><LookPad /></div>
  const s = SIZE[layout.size] || 1
  const page = forced || (hud?.ghostView ? 'ghost' : 'play')
  const shown = TOUCH.filter((c) => c.page === page && (editing || wanted(c, hud)))
  return (
    <div className={`touch-ui ${editing ? 'editing' : ''}`}>
      {!editing && <LookPad />}
      {!editing && hud?.prompt && hud.status === 'playing' && <PromptButton prompt={hud.prompt} />}
      {shown.map((c) => {
        const p = placeOf(c, layout, c.who === 'skill' && hud?.role === 'police'), z = s * scaleOf(c.id, layout)
        return c.joystick ? <Stick key={c.id} c={c} p={p} s={z} editing={editing} onSel={onSel} picked={sel === c.id} /> : <Button key={c.id} c={c} p={p} s={z} editing={editing} onSel={onSel} picked={sel === c.id} on={c.id === 'aim' && !!hud?.scoped} hunt={hud?.rules === 'hunt'} claw={!!hud?.monster} knife={hud?.mode === 'killer'} badge={c.id === 'flash' ? hud?.skills?.flash : c.id === 'swap' ? hud?.skills?.swap : undefined} />
      })}
    </div>
  )
}
