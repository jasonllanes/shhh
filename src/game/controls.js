// Which controls are in use: the keyboard and mouse, or the touch screen (a joystick and buttons). A touch device starts on touch;
// anybody can switch in Controls. Also the touch layout: which hand, how big, and where each button sits (the defaults are set).
import { useEffect, useState } from 'react'
import { input, resetInput } from './input.js'

const KEY = 'shhh-controls'
const listeners = new Set()
const detect = () => { try { return window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'desktop' } catch { return 'desktop' } }
let mode = (() => { try { const v = localStorage.getItem(KEY); if (v === 'touch' || v === 'desktop') return v } catch { /* ignore */ } return detect() })()

function apply() {
  input.touch = mode === 'touch'
  input.locked = input.touch                        // (no pointer lock on a touch screen: looking around always works)
  try { document.body.classList.toggle('touch', input.touch) } catch { /* ignore */ }
}
apply()
export const getControls = () => mode

// Touch play wants the whole screen, held sideways. Browsers only allow it after a tap (iPhones allow neither; the game asks you to turn the phone).
export function enterTouchScreen() {
  try {
    const el = document.documentElement
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}).then(() => screen.orientation?.lock?.('landscape')).catch(() => {})
    else screen.orientation?.lock?.('landscape')?.catch(() => {})
  } catch { /* not supported here */ }
}
let declined = false          // the player left fullscreen on purpose: don't pull them back in until they turn the phone again
export const fsDeclined = () => declined
export const declineFullscreen = () => { declined = true }
try { window.addEventListener('orientationchange', () => { declined = false }) } catch { /* ignore */ }
export function leaveTouchScreen() {
  try { screen.orientation?.unlock?.() } catch { /* ignore */ }
  try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) } catch { /* ignore */ }
}

// Fullscreen on demand (browsers only allow it from a tap/click). iPhone Safari has no fullscreen API for pages: there the button is hidden.
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement
export const canFullscreen = () => { try { const el = document.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen) } catch { return false } }
export function toggleFullscreen() {
  try {
    const el = document.documentElement
    declined = !!fsEl()
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); try { screen.orientation?.unlock?.() } catch { /* ignore */ } return }
    const req = el.requestFullscreen || el.webkitRequestFullscreen
    const r = req.call(el, { navigationUI: 'hide' })
    const lock = () => { if (getControls() === 'touch') screen.orientation?.lock?.('landscape')?.catch?.(() => {}) }
    if (r?.then) r.then(lock).catch(() => {}); else lock()
  } catch { /* not supported here */ }
}
export function useFullscreen() {
  const [on, setOn] = useState(() => { try { return !!fsEl() } catch { return false } })
  useEffect(() => {
    const h = () => setOn(!!fsEl())
    document.addEventListener('fullscreenchange', h); document.addEventListener('webkitfullscreenchange', h)
    return () => { document.removeEventListener('fullscreenchange', h); document.removeEventListener('webkitfullscreenchange', h) }
  }, [])
  return on
}

export function setControlMode(m) {
  if (m !== 'touch' && m !== 'desktop') return
  if (m === 'touch') enterTouchScreen(); else leaveTouchScreen()
  mode = m
  try { localStorage.setItem(KEY, m) } catch { /* ignore */ }
  resetInput(); apply()
  for (const l of listeners) l(m)
}
export function useControlMode() {
  const [m, setM] = useState(mode)
  useEffect(() => { listeners.add(setM); setM(mode); return () => listeners.delete(setM) }, [])
  return m
}

// ---------------------------------------------------------------- the touch buttons ----
// x, y: where the middle of the button sits, in % of the screen (a left-handed layout mirrors x). `page`: 'play' or 'ghost' (when you are a ghost).
// who: 'all' | 'police' | 'thief'
export const TOUCH = [
  // MOBA-style: the big action button in the corner, the other actions fanned out around it as skills
  { id: 'stick', joystick: true, label: 'Move', x: 13, y: 70, page: 'play' },
  { id: 'use', label: 'Use', icon: '✋', hint: 'Steal · doors · tasks', x: 90, y: 70, size: 'big', who: 'all', page: 'play' },
  { id: 'fire', label: 'Shoot', icon: '🎯', hint: 'Shoot / stab', x: 76.5, y: 74, who: 'police', page: 'play' },
  { id: 'talk', label: 'Talk', icon: '💬', hint: 'Talk to a villager', x: 76.5, y: 74, who: 'thief', page: 'play' },
  { id: 'aim', label: 'Aim', icon: '🔍', hint: 'Scope in', x: 79, y: 52, size: 'small', who: 'police', page: 'play' },
  { id: 'flash', label: 'Flash', icon: '💥', hint: 'Flashbang: blinds the police', x: 79, y: 52, size: 'small', skill: true, who: 'skill', alt: { x: 66, y: 66 }, page: 'play' },
  { id: 'carry', label: 'Carry', icon: '🧺', hint: 'Basket / broom', x: 87, y: 40, size: 'small', who: 'police', page: 'play' },
  { id: 'swap', label: 'Look', icon: '🎭', hint: 'Switch to another look', x: 87, y: 40, size: 'small', skill: true, who: 'skill', alt: { x: 66, y: 46 }, page: 'play' },
  { id: 'inspect', label: 'Scan', icon: '🔎', hint: 'Investigate who you are looking at', x: 66, y: 62, size: 'small', who: 'police', page: 'play' },
  { id: 'sit', label: 'Sit', icon: '🪑', hint: 'Sit / stand up', x: 79, y: 88, size: 'small', who: 'all', page: 'play' },
  { id: 'carry2', label: 'Carry', icon: '🧺', hint: 'Basket / broom', x: 66, y: 86, size: 'small', who: 'thief', page: 'play', act: 'carry' },
  { id: 'run', label: 'Run', icon: '💨', hint: 'Tap to switch between walking and running', x: 29, y: 84, who: 'all', page: 'play', toggle: true },
  { id: 'view', label: 'View', icon: '🎥', hint: '1st / 3rd person', x: 66, y: 9, size: 'small', who: 'all', page: 'play' },
  { id: 'pause', label: 'Pause', icon: '⏸', hint: 'Pause menu', x: 73, y: 9, size: 'small', who: 'all', page: 'play' },
  { id: 'stick2', joystick: true, label: 'Fly', x: 13, y: 70, page: 'ghost' },
  { id: 'gview', label: 'Camera', icon: '🎥', hint: 'Free · police · player', x: 90, y: 66, size: 'big', page: 'ghost' },
  { id: 'next', label: 'Next', icon: '⏭', hint: 'Watch the next player', x: 78, y: 84, page: 'ghost' },
  { id: 'up', label: 'Up', icon: '⬆', hint: 'Fly up', x: 92, y: 40, page: 'ghost' },
  { id: 'down', label: 'Down', icon: '⬇', hint: 'Fly down', x: 77, y: 58, page: 'ghost' },
  { id: 'gpause', label: 'Pause', icon: '⏸', hint: 'Pause menu', x: 73, y: 9, size: 'small', page: 'ghost' },
]

const LKEY = 'shhh-touch'
export const DEFAULT_LAYOUT = { hand: 'right', size: 'm', look: 'm', custom: {}, scales: {} }     // custom: buttons the player dragged: { id: { x, y } }
const lListeners = new Set()
let layout = (() => {
  try { const v = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (v && typeof v === 'object') return { ...DEFAULT_LAYOUT, ...v, custom: { ...(v.custom || {}) }, scales: { ...(v.scales || {}) } } } catch { /* ignore */ }
  return { ...DEFAULT_LAYOUT, custom: {}, scales: {} }
})()
export const getLayout = () => layout
export function setLayout(patch) {
  layout = { ...layout, ...patch }
  try { localStorage.setItem(LKEY, JSON.stringify(layout)) } catch { /* ignore */ }
  for (const l of lListeners) l(layout)
}
export const resetLayout = () => setLayout({ ...DEFAULT_LAYOUT, custom: {}, scales: {} })
export const layoutIsDefault = () => layout.hand === 'right' && layout.size === 'm' && layout.look === 'm' && !Object.keys(layout.custom).length && !Object.keys(layout.scales || {}).length
export function useLayout() {
  const [l, setL] = useState(layout)
  useEffect(() => { lListeners.add(setL); setL(layout); return () => lListeners.delete(setL) }, [])
  return l
}
export const SCALE_MIN = 0.5, SCALE_MAX = 1.9
export const scaleOf = (id, l = layout) => (l.scales && l.scales[id]) || 1
export const SIZE = { s: 0.82, m: 1, l: 1.22 }
export const LOOK = { s: 0.7, m: 1, l: 1.5 }
// where a button is right now (a dragged position wins; the left-handed layout mirrors the defaults)
export function placeOf(c, l = layout, useAlt = false) {
  const mine = l.custom[c.id]
  if (mine) return mine
  const b = useAlt && c.alt ? c.alt : c                          // (the citizen in Sanity Mode has the aim and carry buttons too, so its skills sit elsewhere)
  return { x: l.hand === 'left' ? 100 - b.x : b.x, y: b.y }
}
