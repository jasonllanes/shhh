import { Fragment, useEffect, useState } from 'react'
import { useStore } from '../game/store.js'
import { Btn, Icon, Ribbon } from './kit.jsx'
import { sfx } from '../game/sfx.js'
import { ACTIONS, RESERVED, keyName, setBind, resetBinds, useBinds, isDefault } from '../game/keymap.js'
import { useControlMode, setControlMode, canFullscreen, toggleFullscreen, useFullscreen, useLayout, setLayout, scaleOf, SCALE_MIN, SCALE_MAX, TOUCH, resetLayout, layoutIsDefault } from '../game/controls.js'
import { TouchControls } from './TouchControls.jsx'

const MOUSE = [['Mouse', 'Look around'], ['Left click', 'Shoot / stab · pick a seat'], ['Right click', 'Aim (tap or hold: set in the pause menu)'], ['Wheel', 'Zoom the camera (3rd person)'], ['Alt', 'Free the mouse cursor'], ['Esc', 'Pause'], ['← →', 'Turn the camera']]

function Seg({ value, options, onChange }) {
  return <div className="seg">{options.map(([id, nm]) => <button key={id} className={value === id ? 'on' : ''} onClick={() => { sfx.pop(); onChange(id) }}>{nm}</button>)}</div>
}

function KeyRow({ a, code, listening, onListen }) {
  return (
    <div className="kr">
      <span>{a.name}</span>
      <button className={`kcap ${listening ? 'listening' : ''} ${code !== a.def ? 'changed' : ''}`} onClick={onListen}>{listening ? 'Press a key…' : keyName(code)}</button>
    </div>
  )
}

// every button of the touch layout, to drag where you like
function LayoutEditor({ onDone }) {
  const layout = useLayout()
  const [page, setPage] = useState('play')
  const [sel, setSel] = useState(null)
  const c = TOUCH.find((t) => t.id === sel)
  const z = sel ? scaleOf(sel, layout) : 1
  const setZ = (v) => { const n = Math.round(Math.max(SCALE_MIN, Math.min(SCALE_MAX, v)) * 100) / 100; const scales = { ...(layout.scales || {}) }; if (Math.abs(n - 1) < 0.02) delete scales[sel]; else scales[sel] = n; setLayout({ scales }) }
  return (
    <div className="layout-editor" onPointerDown={() => setSel(null)}>
      <TouchControls hud={{}} editing page={page} sel={sel} onSel={setSel} />
      <div className="le-bar paper tan" onPointerDown={(e) => e.stopPropagation()}>
        <b>Drag a button to move it · tap it to resize</b>
        <div className="le-size">
          <span>{c ? c.label : 'Pick a button'}</span>
          <button className="le-step" disabled={!c} onClick={() => { sfx.pop(); setZ(z - 0.1) }}>−</button>
          <input type="range" min={SCALE_MIN} max={SCALE_MAX} step="0.05" value={z} disabled={!c} onChange={(e) => setZ(+e.target.value)} />
          <button className="le-step" disabled={!c} onClick={() => { sfx.pop(); setZ(z + 0.1) }}>+</button>
          <small>{Math.round(z * 100)}%</small>
        </div>
        <Seg value={page} options={[['play', 'Playing'], ['ghost', 'As a ghost']]} onChange={setPage} />
        <Seg value={layout.hand} options={[['right', 'Right hand'], ['left', 'Left hand']]} onChange={(hand) => setLayout({ hand, custom: {} })} />
        <Seg value={layout.size} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} onChange={(size) => setLayout({ size })} />
        <Btn color="cream" size="small" onClick={resetLayout}>Default</Btn>
        <Btn color="green" size="small" sound="confirm" onClick={onDone}>Done</Btn>
      </div>
    </div>
  )
}

export function ControlsPanel() {
  const setShow = useStore((s) => s.setShowControls)
  const close = () => setShow(false)
  const mode = useControlMode()
  const fs = useFullscreen()
  const binds = useBinds()
  const layout = useLayout()
  const [listen, setListen] = useState(null)
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(false)

  // while a key is being chosen, the next key press is the new binding (and never reaches the game)
  useEffect(() => {
    if (!listen) return
    const h = (e) => {
      e.preventDefault(); e.stopImmediatePropagation()
      if (e.type !== 'keydown') return
      if (e.code === 'Escape') { setListen(null); setNote(''); return }
      if (RESERVED.includes(e.code)) { setNote(`${keyName(e.code)} is kept for the game. Pick another key.`); return }
      setBind(listen, e.code); sfx.confirm(); setNote(''); setListen(null)
    }
    window.addEventListener('keydown', h, true); window.addEventListener('keyup', h, true)
    return () => { window.removeEventListener('keydown', h, true); window.removeEventListener('keyup', h, true) }
  }, [listen])

  if (editing) return <LayoutEditor onDone={() => setEditing(false)} />
  return (
    <div className="modal-wrap" onClick={close}>
      <div className="help notebook controls-modal" onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="cyan"><span>Controls</span></Ribbon></div>
        <div className="inner ctl-inner">
          <div className="paper ctl-top">
            <div className="ctl-row"><b>Play with</b>
              <Seg value={mode} options={[['desktop', '⌨ Keyboard & mouse'], ['touch', '📱 Touch screen']]} onChange={setControlMode} />
            </div>
            {canFullscreen() && <div className="ctl-row" style={{ marginTop: '0.4em' }}><b>Fullscreen</b>
              <Btn color={fs ? 'cream' : 'green'} size="small" onClick={() => { sfx.click(); toggleFullscreen() }}>{fs ? 'Exit fullscreen' : 'Go fullscreen'}</Btn>
            </div>}
            <small>{mode === 'touch' ? 'A joystick on one side, buttons on the other, and swipe anywhere else to look around. Rotate your phone sideways.' : 'WASD to move and the mouse to look. Every key can be changed below.'}</small>
          </div>
          {mode === 'desktop' ? (
            <>
              <div className="paper ctl-keys">
                <h3><Icon name="options" /> Keyboard</h3>
                {ACTIONS.map((a) => <KeyRow key={a.id} a={a} code={binds[a.id]} listening={listen === a.id} onListen={() => { sfx.click(); setNote(''); setListen(listen === a.id ? null : a.id) }} />)}
                {note && <div className="ctl-note">{note}</div>}
                <div className="ctl-foot"><small>Click a key, then press the new one. Esc cancels.</small>
                  <Btn color="cream" size="small" disabled={isDefault()} onClick={() => { resetBinds(); setListen(null); setNote('') }}>Default keys</Btn></div>
              </div>
              <div className="paper">
                <h3><Icon name="adventure" /> Mouse</h3>
                <div className="keys">{MOUSE.map(([k, t]) => <Fragment key={k}><span><kbd>{k}</kbd></span><span>{t}</span></Fragment>)}</div>
              </div>
            </>
          ) : (
            <div className="paper ctl-keys">
              <h3><Icon name="options" /> Touch screen</h3>
              <div className="kr"><span>Hand</span><Seg value={layout.hand} options={[['right', 'Right'], ['left', 'Left']]} onChange={(hand) => setLayout({ hand, custom: {} })} /></div>
              <div className="kr"><span>Button size</span><Seg value={layout.size} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} onChange={(size) => setLayout({ size })} /></div>
              <div className="kr"><span>Look speed</span><Seg value={layout.look} options={[['s', 'Slow'], ['m', 'Normal'], ['l', 'Fast']]} onChange={(look) => setLayout({ look })} /></div>
              <div className="kr"><span>Button places</span><Btn color="yellow" size="small" onClick={() => setEditing(true)}>Edit layout</Btn></div>
              <div className="ctl-foot"><small>Joystick: walk (push it all the way out to run). Swipe: look · pinch: zoom. ✋ Use: hold to steal · 🎯 Shoot · 🔍 Aim · 🪑 Sit · 💬 Talk · 💨 Run.</small>
                <Btn color="cream" size="small" disabled={layoutIsDefault()} onClick={resetLayout}>Default layout</Btn></div>
            </div>
          )}
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={close}>Done</Btn></div>
      </div>
    </div>
  )
}
