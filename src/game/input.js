import { translate } from './keymap.js'

// Keyboard + mouse (or touch) state shared with the simulation.
// The keys the simulation reads are always the DEFAULT keys (KeyW, KeyE ...): a rebound key is translated on the way in (see keymap.js),
// and the on-screen touch buttons press those same keys.
// Both camera views capture the mouse (pointer lock): the mouse looks around and the crosshair stays in the centre.
//  · third person ('tps'): chase camera behind the character
//  · first person ('fps'): camera in the character's head
export const input = {
  mode: 'tps',
  keys: new Set(),
  pressed: new Set(),       // edge-triggered, cleared by consume()
  dx: 0, dy: 0, wheel: 0,
  mx: -1, my: -1, cw: 1, ch: 1,   // last cursor position (only meaningful before the mouse is captured)
  lmb: false, rmb: false, lmbPressed: false, rmbPressed: false,
  locked: false,
  enabled: false,
  suppressPause: false,
  touch: false,             // phone / tablet controls (joystick + buttons): the mouse and the pointer lock are not used
  sx: 0, sy: 0, stickRun: false,   // the touch joystick: x right, y down (-1..1), and pushed all the way out
  free: false,              // Alt: the mouse is released so you can use the cursor; Alt (or a click on the game) captures it again
  onPauseRequest: null,
}

export const consume = (code) => (input.pressed.delete(code) ? true : false)
export function resetInput() { input.keys.clear(); input.pressed.clear(); input.dx = input.dy = input.wheel = 0; input.lmb = input.rmb = input.lmbPressed = input.rmbPressed = false; input.sx = input.sy = 0; input.stickRun = false }

// what the touch buttons do: press a key for a moment, hold one, or aim
export const tapKey = (code) => { if (input.enabled) input.pressed.add(code) }
export function holdKey(code, on) {
  if (on) { if (input.enabled) { input.pressed.add(code); input.keys.add(code) } } else input.keys.delete(code)
}
export function touchAim(on) { input.rmb = on; if (on) input.rmbPressed = true }

let canvasEl = null
function track(e) {
  if (!canvasEl) return
  const r = canvasEl.getBoundingClientRect()
  input.mx = e.clientX - r.left; input.my = e.clientY - r.top; input.cw = r.width; input.ch = r.height
}
function toggleFree() {
  if (input.locked) { input.free = true; input.suppressPause = true; document.exitPointerLock() }
  else if (input.free) { input.free = false; requestLock() }
}
function down(e) {
  if (!input.enabled) return
  if (e.code === 'AltLeft' || e.code === 'AltRight') { e.preventDefault(); if (!e.repeat) toggleFree(); return }
  if (e.code === 'Escape' && (!input.locked || input.touch) && !e.repeat) input.onPauseRequest?.()     // nothing captured: Esc pauses directly
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault()
  const c = translate(e.code)
  if (!c) return
  if (!e.repeat) input.pressed.add(c)
  input.keys.add(c)
}
function up(e) { if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault(); const c = translate(e.code); if (c) input.keys.delete(c) }
function move(e) {
  if (input.touch) return
  track(e)
  if (!input.enabled) return
  if (input.locked) { input.dx += e.movementX; input.dy += e.movementY }
}
function mdown(e) {
  if (!input.enabled || input.touch) return
  track(e)
  if (e.button === 0) {
    input.lmb = true
    if (input.locked) input.lmbPressed = true               // the first click only captures the mouse
  }
  if (e.button === 2) { input.rmb = true; input.rmbPressed = true }
  if (!input.locked && e.button === 0) requestLock()
}
function mup(e) {
  if (e.button === 0) input.lmb = false
  if (e.button === 2) input.rmb = false
}
function wheel(e) { if (input.enabled && input.mode === 'tps') { input.wheel += e.deltaY; e.preventDefault() } }
function lockChange() {
  if (input.touch) return
  const was = input.locked
  input.locked = document.pointerLockElement === canvasEl
  if (input.locked) input.free = false
  if (was && !input.locked) {
    if (input.suppressPause) input.suppressPause = false
    else input.onPauseRequest?.()                            // Esc releases the mouse → pause
  }
}
function blur() { resetInput() }

export function attachInput(canvas) {
  canvasEl = canvas
  const ctx = (e) => e.preventDefault()
  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('mousemove', move)
  canvas.addEventListener('mousedown', mdown)
  canvas.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('mouseup', mup)
  canvas.addEventListener('contextmenu', ctx)
  document.addEventListener('pointerlockchange', lockChange)
  window.addEventListener('blur', blur)
  return () => {
    window.removeEventListener('keydown', down); window.removeEventListener('keyup', up)
    window.removeEventListener('mousemove', move); canvas.removeEventListener('mousedown', mdown)
    canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', ctx)
    window.removeEventListener('mouseup', mup); document.removeEventListener('pointerlockchange', lockChange)
    window.removeEventListener('blur', blur)
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }
}

export function requestLock() {
  if (input.touch) return
  try { const p = canvasEl?.requestPointerLock?.(); p?.catch?.(() => {}) } catch { /* denied / headless */ }
}

export function setViewMode(mode) {
  input.mode = mode
  input.dx = input.dy = input.wheel = 0
  if (!input.locked) requestLock()
}

export function setCursor(css) { if (canvasEl) canvasEl.style.cursor = css }
