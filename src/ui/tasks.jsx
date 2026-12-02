import { useEffect, useRef, useState } from 'react'
import { Btn } from './kit.jsx'
import { sfx } from '../game/sfx.js'

// Sanity Mode tasks, a different small game for each job (in the spirit of the classic "do your tasks" party games).
// Every game gets onDone(ok): true when it was completed; each one handles its own retries and says what to do.
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5)
const COLORS = { red: '#e5384f', blue: '#3a7be0', yellow: '#f2c230', pink: '#e866b0', green: '#3fbf6a' }

// ---- Fix the wiring: join each plug on the left to the same colour on the right ----------------------------------------------
export function Wires({ onDone }) {
  const [left] = useState(() => shuffle(['red', 'blue', 'yellow', 'pink']))
  const [right] = useState(() => shuffle(['red', 'blue', 'yellow', 'pink']))
  const [sel, setSel] = useState(null)
  const [done, setDone] = useState({})
  const [msg, setMsg] = useState('')
  const pick = (c) => { if (!done[c]) { sfx.pop(); setSel(c); setMsg('') } }
  const plug = (c) => {
    if (!sel) return setMsg('Pick a wire on the left first')
    if (c !== sel) { sfx.lose(); setMsg('Wrong plug: the colours must match'); setSel(null); return }
    sfx.pop()
    const nd = { ...done, [c]: true }; setDone(nd); setSel(null); setMsg('')
    if (Object.keys(nd).length === left.length) setTimeout(() => onDone(true), 300)
  }
  return (
    <div className="tk">
      <div className="tk-help">Connect the wires: tap a colour on the left, then the same colour on the right.</div>
      <div className="tk-wires">
        <div className="tk-col">{left.map((c) => <button key={c} className={`tk-plug ${sel === c ? 'sel' : ''} ${done[c] ? 'ok' : ''}`} style={{ background: COLORS[c] }} onClick={() => pick(c)} aria-label={c} />)}</div>
        <svg className="tk-lines" viewBox={`0 0 100 ${left.length}`} preserveAspectRatio="none">
          {left.map((c, i) => done[c] ? <line key={c} x1="0" y1={i + 0.5} x2="100" y2={right.indexOf(c) + 0.5} stroke={COLORS[c]} strokeWidth="0.22" strokeLinecap="round" /> : null)}
        </svg>
        <div className="tk-col">{right.map((c) => <button key={c} className={`tk-plug ${done[c] ? 'ok' : ''}`} style={{ background: COLORS[c] }} onClick={() => plug(c)} aria-label={c} />)}</div>
      </div>
      <div className="pz-msg">{msg}</div>
    </div>
  )
}

// ---- Upload the data: hold the button until the bar is full (it drains when you let go) ---------------------------------------
export function HoldTask({ onDone }) {
  const [v, setV] = useState(0)
  const down = useRef(false), val = useRef(0)
  useEffect(() => {
    const id = setInterval(() => {
      val.current = Math.max(0, Math.min(1, val.current + (down.current ? 0.035 : -0.02)))
      setV(val.current)
      if (val.current >= 1) { clearInterval(id); sfx.steal(); onDone(true) }
    }, 50)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="tk">
      <div className="tk-help">Hold the button until the upload reaches 100%. Let go and it slips back!</div>
      <div className="tk-bar"><i style={{ width: `${v * 100}%` }} /></div>
      <div className="tk-pct">{Math.round(v * 100)}%</div>
      <button className="tk-hold" onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* no active pointer */ } down.current = true }} onPointerUp={() => { down.current = false }} onPointerCancel={() => { down.current = false }}>Hold to upload</button>
    </div>
  )
}

// ---- Swipe the card: drag it across the reader, not too fast and not too slow ------------------------------------------------
export function SwipeCard({ onDone }) {
  const [x, setX] = useState(0)
  const [msg, setMsg] = useState('')
  const st = useRef(null), track = useRef(null)
  const down = (e) => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* no active pointer */ } st.current = { t: performance.now(), x0: e.clientX, x }; setMsg('') }
  const move = (e) => {
    if (!st.current) return
    const w = track.current.clientWidth - 70
    setX(Math.max(0, Math.min(w, st.current.x + e.clientX - st.current.x0)))
  }
  const up = () => {
    if (!st.current) return
    const dt = performance.now() - st.current.t, w = track.current.clientWidth - 70
    st.current = null
    if (x < w * 0.92) { setMsg('Swipe all the way across'); setX(0); return }
    if (dt < 380) { sfx.lose(); setMsg('Too fast. Try again'); setX(0); return }
    if (dt > 1400) { sfx.lose(); setMsg('Too slow. Try again'); setX(0); return }
    sfx.steal(); onDone(true)
  }
  return (
    <div className="tk">
      <div className="tk-help">Swipe the card through the reader at an even speed.</div>
      <div className="tk-track" ref={track}>
        <div className="tk-reader" />
        <div className="tk-card" style={{ transform: `translateX(${x}px)` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>ID</div>
      </div>
      <div className="pz-msg">{msg}</div>
    </div>
  )
}

// ---- Calibrate: stop the moving marker inside the green zone, three times ---------------------------------------------------
export function Calibrate({ onDone }) {
  const [hits, setHits] = useState(0)
  const [zone, setZone] = useState(() => ri(15, 65))
  const [pos, setPos] = useState(0)
  const [msg, setMsg] = useState('')
  const ref = useRef({ p: 0, dir: 1 })
  useEffect(() => {
    const id = setInterval(() => {
      const r = ref.current, sp = 1.8 + hits * 0.7
      r.p += r.dir * sp
      if (r.p >= 100) { r.p = 100; r.dir = -1 } else if (r.p <= 0) { r.p = 0; r.dir = 1 }
      setPos(r.p)
    }, 16)
    return () => clearInterval(id)
  }, [hits])
  const stop = () => {
    const p = ref.current.p
    if (p >= zone && p <= zone + 20) {
      sfx.pop(); const n = hits + 1; setMsg('')
      if (n >= 3) return onDone(true)
      setHits(n); setZone(ri(10, 70))
    } else { sfx.lose(); setMsg('Missed. Aim for the green zone!') }
  }
  return (
    <div className="tk">
      <div className="tk-help">Press Stop when the marker is inside the green zone ({hits}/3).</div>
      <div className="tk-gauge"><i className="tk-zone" style={{ left: `${zone}%`, width: '20%' }} /><i className="tk-mark" style={{ left: `${pos}%` }} /></div>
      <Btn color="green" onClick={stop}>Stop</Btn>
      <div className="pz-msg">{msg}</div>
    </div>
  )
}

// ---- Memory: repeat the flashing sequence of coloured pads -----------------------------------------------------------------
export function Simon({ onDone }) {
  const [seq, setSeq] = useState(() => Array.from({ length: 5 }, () => ri(0, 3)))
  const [lit, setLit] = useState(-1)
  const [phase, setPhase] = useState('show')
  const [at, setAt] = useState(0)
  const [msg, setMsg] = useState('Watch the pads…')
  const pads = ['red', 'blue', 'green', 'yellow']
  useEffect(() => {
    if (phase !== 'show') return
    let i = 0, alive = true
    const step = () => {
      if (!alive) return
      if (i >= seq.length) { setLit(-1); setPhase('input'); setAt(0); setMsg('Now you: repeat it'); return }
      setLit(seq[i]); sfx.pop()
      setTimeout(() => { if (alive) setLit(-1) }, 420)
      i++; setTimeout(step, 700)
    }
    const t = setTimeout(step, 500)
    return () => { alive = false; clearTimeout(t) }
  }, [phase, seq])
  const tap = (k) => {
    if (phase !== 'input') return
    sfx.pop(); setLit(k); setTimeout(() => setLit(-1), 160)
    if (k !== seq[at]) { sfx.lose(); setMsg('Wrong pad. Watch again…'); setSeq(Array.from({ length: 5 }, () => ri(0, 3))); setPhase('show'); return }
    if (at + 1 >= seq.length) return onDone(true)
    setAt(at + 1)
  }
  return (
    <div className="tk">
      <div className="tk-help">Remember the order the pads light up, then repeat it.</div>
      <div className="tk-pads">{pads.map((c, k) => <button key={c} className={`tk-pad ${lit === k ? 'lit' : ''}`} style={{ background: COLORS[c] }} onClick={() => tap(k)} aria-label={c} />)}</div>
      <div className="pz-msg">{msg}</div>
    </div>
  )
}

// ---- Prime the shields: tap every red panel until all are white --------------------------------------------------------------
export function Shield({ onDone }) {
  const [on, setOn] = useState(() => { const a = Array(7).fill(false); shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, ri(4, 6)).forEach((i) => { a[i] = true }); return a })
  const left = useRef(on)
  const tap = (i) => {
    if (!left.current[i]) return
    sfx.pop()
    left.current = left.current.map((v, j) => (j === i ? false : v)); setOn(left.current)
    if (!left.current.some(Boolean)) setTimeout(() => onDone(true), 250)
  }
  return (
    <div className="tk">
      <div className="tk-help">Tap each red panel to switch it off.</div>
      <div className="tk-hex">{on.map((v, i) => <button key={i} className={`tk-panel ${v ? 'on' : ''}`} onClick={() => tap(i)} aria-label="panel" />)}</div>
    </div>
  )
}

// ---- Clean up: tap every pile of dust --------------------------------------------------------------------------------------
export function Dust({ onDone }) {
  const [piles, setPiles] = useState(() => Array.from({ length: 7 }, (_, i) => ({ id: i, x: ri(6, 86), y: ri(10, 74), r: ri(0, 360) })))
  const rest = useRef(piles)
  const clear = (id) => {
    if (!rest.current.some((p) => p.id === id)) return
    sfx.pop()
    rest.current = rest.current.filter((p) => p.id !== id); setPiles(rest.current)
    if (!rest.current.length) setTimeout(() => onDone(true), 250)
  }
  return (
    <div className="tk">
      <div className="tk-help">Sweep it all up: tap every pile of dust ({7 - piles.length}/7).</div>
      <div className="tk-floor">{piles.map((p) => <button key={p.id} className="tk-dust" style={{ left: `${p.x}%`, top: `${p.y}%`, transform: `rotate(${p.r}deg)` }} onClick={() => clear(p.id)} aria-label="dust" />)}</div>
    </div>
  )
}

export const GAMES = { wires: ['Fix the wiring', Wires], hold: ['Upload the data', HoldTask], swipe: ['Swipe the card', SwipeCard], calibrate: ['Calibrate the dial', Calibrate], simon: ['Memory check', Simon], shield: ['Prime the shields', Shield], dust: ['Clean up', Dust] }
export const GAME_ORDER = ['wires', 'hold', 'swipe', 'calibrate', 'simon', 'shield', 'dust', 'maths', 'sequence', 'order']
