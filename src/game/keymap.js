// Rebindable keys. The game itself always asks for the DEFAULT key of an action (KeyW, KeyE ...). When you press a key, it is first
// translated through this table, so changing "Interact" to X simply makes X arrive as KeyE. The defaults are always set.
import { useEffect, useState } from 'react'

export const ACTIONS = [
  { id: 'forward', name: 'Move forward', def: 'KeyW' },
  { id: 'back', name: 'Move back', def: 'KeyS' },
  { id: 'left', name: 'Move left', def: 'KeyA' },
  { id: 'right', name: 'Move right', def: 'KeyD' },
  { id: 'run', name: 'Run', def: 'ShiftLeft' },
  { id: 'inspect', name: 'Investigate (Infection guards)', def: 'KeyI' },
  { id: 'use', name: 'Use: steal, tasks, doors', def: 'KeyE' },
  { id: 'sit', name: 'Sit / stand up', def: 'KeyC' },
  { id: 'talk', name: 'Talk to a villager (thieves)', def: 'KeyQ' },
  { id: 'fire', name: 'Shoot / stab (also left click)', def: 'KeyF' },
  { id: 'carry', name: 'Carry a basket / broom', def: 'KeyR' },
  { id: 'flash', name: 'Flashbang (thieves)', def: 'KeyT' },
  { id: 'swap', name: 'Switch look (thieves)', def: 'KeyX' },
  { id: 'view', name: 'First / third person', def: 'KeyV' },
  { id: 'up', name: 'Ghost & map editor: fly up', def: 'Space' },
  { id: 'ghost', name: 'Ghost: change view', def: 'KeyG' },
  { id: 'next', name: 'Ghost: watch the next player', def: 'Tab' },
]
export const RESERVED = ['Escape', 'AltLeft', 'AltRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'MetaLeft', 'MetaRight']

const KEY = 'shhh-keys'
const defaults = () => Object.fromEntries(ACTIONS.map((a) => [a.id, a.def]))
let binds = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (v && typeof v === 'object') { const d = defaults(); for (const a of ACTIONS) if (typeof v[a.id] === 'string' && !RESERVED.includes(v[a.id])) d[a.id] = v[a.id]; return d }
  } catch { /* private mode */ }
  return defaults()
})()
const listeners = new Set()
let table = build()

function build() {
  const t = new Map()                                              // pressed key -> the default key the game looks for
  for (const a of ACTIONS) t.set(binds[a.id], a.def)
  if (!t.has('ShiftRight')) t.set('ShiftRight', binds.run === 'ShiftLeft' ? 'ShiftLeft' : null)
  for (const a of ACTIONS) if (!t.has(a.def)) t.set(a.def, null)    // the old key of an action that moved elsewhere does nothing
  return t
}
export const translate = (code) => (table.has(code) ? table.get(code) : code)
export const getBinds = () => binds

function commit(next) {
  binds = next; table = build()
  try { localStorage.setItem(KEY, JSON.stringify(binds)) } catch { /* private mode */ }
  for (const l of listeners) l(binds)
}
// give an action a new key; if another action had it, the two swap
export function setBind(id, code) {
  if (RESERVED.includes(code)) return false
  const next = { ...binds }, old = next[id]
  const other = ACTIONS.find((a) => a.id !== id && next[a.id] === code)
  if (other) next[other.id] = old
  next[id] = code
  commit(next)
  return true
}
export const resetBinds = () => commit(defaults())
export const isDefault = () => ACTIONS.every((a) => binds[a.id] === a.def)

export function keyName(code) {
  if (!code) return '—'
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6)
  const m = { ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Back', CapsLock: 'Caps', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }
  return m[code] || code
}
// what to show for an action: "E", "Shift" ... (the key currently set for it)
export const keyOf = (id) => keyName(binds[id])
// the same, for a prompt that names a default key ('E', 'C', 'Q')
export const promptKey = (letter) => { const a = ACTIONS.find((x) => x.def === `Key${letter}`); return a ? keyName(binds[a.id]) : letter }

export function useBinds() {
  const [b, setB] = useState(binds)
  useEffect(() => { listeners.add(setB); setB(binds); return () => listeners.delete(setB) }, [])
  return b
}
