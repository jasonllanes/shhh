import { useEffect, useState } from 'react'
import { useStore, bus } from '../game/store.js'
import { Btn, Ribbon } from './kit.jsx'
import { requestLock } from '../game/input.js'
import { sfx } from '../game/sfx.js'

// Sanity Mode tasks: a quick maths question, the next number in a sequence, or tapping numbers in order.
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5)
function options(ans) {
  const set = new Set([ans])
  while (set.size < 4) { const v = ans + ri(-6, 6); if (v !== ans && v >= 0) set.add(v) }
  return shuffle([...set])
}
function make() {
  const k = ri(0, 2)
  if (k === 0) {
    const op = ri(0, 2)
    let a = ri(3, 19), b = ri(2, 12), q, ans
    if (op === 0) { q = `${a} + ${b}`; ans = a + b } else if (op === 1) { a += b; q = `${a} − ${b}`; ans = a - b } else { a = ri(3, 9); b = ri(3, 9); q = `${a} × ${b}`; ans = a * b }
    return { kind: 'pick', title: 'Quick maths', q: `${q} = ?`, ans, opts: options(ans) }
  }
  if (k === 1) {
    const s = ri(2, 9), d = ri(2, 6), geo = Math.random() < 0.3
    const seq = Array.from({ length: 4 }, (_, i) => (geo ? s * 2 ** i : s + d * i))
    const ans = geo ? s * 16 : s + d * 4
    return { kind: 'pick', title: 'What comes next?', q: `${seq.join(', ')}, ?`, ans, opts: options(ans) }
  }
  const nums = new Set()
  while (nums.size < 5) nums.add(ri(1, 99))
  return { kind: 'order', title: 'Tap the numbers from smallest to largest', nums: shuffle([...nums]) }
}

export function Puzzle() {
  const p = useStore((s) => s.puzzle)
  const [pz, setPz] = useState(null)
  const [picked, setPicked] = useState([])
  const [msg, setMsg] = useState('')

  useEffect(() => { if (p) { setPz(make()); setPicked([]); setMsg('') } }, [p])
  const close = (ok) => { useStore.getState().setPuzzle(null); bus.sim?.puzzleDone(p.loot, ok); requestLock() }
  // while a puzzle is open the game must not see the keyboard (Esc just closes it)
  useEffect(() => {
    if (!p) return
    const h = (e) => { e.stopImmediatePropagation(); if (e.code === 'Escape' && e.type === 'keydown') close(false) }
    window.addEventListener('keydown', h, true); window.addEventListener('keyup', h, true)
    return () => { window.removeEventListener('keydown', h, true); window.removeEventListener('keyup', h, true) }
  })
  if (!p || !pz) return null

  const wrong = () => { sfx.lose(); setMsg('Not quite — try another one!'); setTimeout(() => { setPz(make()); setPicked([]); setMsg('') }, 700) }
  const right = () => { sfx.steal(); close(true) }
  const sorted = pz.kind === 'order' ? [...pz.nums].sort((a, b) => a - b) : null
  const tap = (n) => {
    if (n !== sorted[picked.length]) return wrong()
    sfx.pop()
    const next = [...picked, n]
    setPicked(next)
    if (next.length === sorted.length) right()
  }

  return (
    <div className="modal-wrap pz-wrap">
      <div className="help notebook pz">
        <div className="title-bar"><Ribbon color="cyan"><span>Task · {p.name}</span></Ribbon></div>
        <div className="paper pz-body">
          <h3>{pz.title}</h3>
          {pz.kind === 'pick' ? (
            <>
              <div className="pz-q">{pz.q}</div>
              <div className="pz-opts">{pz.opts.map((o) => <Btn key={o} color="yellow" sound="pop" onClick={() => (o === pz.ans ? right() : wrong())}>{o}</Btn>)}</div>
            </>
          ) : (
            <div className="pz-opts">{pz.nums.map((n) => <Btn key={n} color={picked.includes(n) ? 'green' : 'cream'} disabled={picked.includes(n)} sound="pop" onClick={() => tap(n)}>{n}</Btn>)}</div>
          )}
          <div className="pz-msg">{msg}</div>
          <Btn color="cream" size="small" sound="back" onClick={() => close(false)}>Not now</Btn>
        </div>
      </div>
    </div>
  )
}
