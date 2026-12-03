import { useMemo, useState } from 'react'
import { useStore } from '../game/store.js'
import { Btn, Icon, Ribbon, Round, Stepper, Toggle, Bar, Bubbles, asset } from './kit.jsx'
import { sfx, unlockAudio, startMusic } from '../game/sfx.js'
import { requestLock, input } from '../game/input.js'
import { useWorkshop, mapCards } from '../game/workshop.js'
import { workshopUnlocked, checkWorkshopPassword } from '../game/workshopAuth.js'
import { useControlMode } from '../game/controls.js'
import { MapChooser } from './MapPicker.jsx'
import { RULESETS, rulesOf, rulesetInfo } from '../game/modes.js'

// On a touch screen there are no keys: hints name the on-screen buttons instead
const TOUCH_NAME = { E: 'Use', Q: 'Talk', C: 'Sit', V: 'View', Tab: 'Next' }
const K = ({ k, touch }) => (touch ? <b>{TOUCH_NAME[k] || k}</b> : <kbd>{k}</kbd>)
export const noKeys = (text) => text.replace(/hold Q/g, 'hold Talk').replace(/with V\b/g, 'with the View button').replace(/right-click/g, 'the Aim button')

// The round "Shhh" badge (Assets/Images/Logo.webp, cropped to a circle)
const Logo = ({ className = '' }) => <img src={asset('logo.png')} className={`logo-img ${className}`} alt="Shhh" draggable={false} />

export function Loading({ progress }) {
  return (
    <div className="loading">
      <Bubbles n={14} />
      <div className="col">
        <Logo />
        <Bar value={progress} color="pink" />
        <div className="pop-text" style={{ fontSize: '1.1em' }}>Gathering the villagers…</div>
      </div>
    </div>
  )
}

// the Map Workshop's password prompt
function WorkshopLock({ onOpen, onClose }) {
  const [pw, setPw] = useState('')
  const [bad, setBad] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e?.preventDefault()
    if (busy) return
    setBusy(true)
    const ok = await checkWorkshopPassword(pw)
    setBusy(false)
    if (ok) { sfx.confirm(); onOpen() } else { sfx.back?.(); setBad(true); setPw('') }
  }
  return (
    <div className="modal-wrap" onClick={onClose}>
      <div className="help notebook" style={{ width: 'min(26em, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="purple"><span>Map Workshop</span></Ribbon></div>
        <div className="inner" style={{ gridTemplateColumns: '1fr' }}>
          <div className="paper" style={{ textAlign: 'center' }}>
            <p>This area is locked. Enter the password to continue.</p>
            <input type="password" autoFocus autoComplete="off" value={pw} placeholder="Password" onChange={(e) => { setPw(e.target.value); setBad(false) }}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') submit(e); else if (e.key === 'Escape') onClose() }} style={{ font: 'inherit', fontSize: '1.1em', padding: '0.3em 0.6em', borderRadius: '0.6em', border: '0.12em solid var(--ink)', width: '85%', textAlign: 'center' }} />
            {bad && <div style={{ color: '#c0213f', fontWeight: 700, marginTop: '0.4em' }}>Wrong password</div>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5em', justifyContent: 'center', marginTop: '0.4em' }}>
          <Btn color="cream" size="small" sound="back" onClick={onClose}>Cancel</Btn>
          <Btn color="green" size="small" onClick={submit}>Unlock</Btn>
        </div>
      </div>
    </div>
  )
}

export function Title() {
  const go = useStore((s) => s.go)
  const [lock, setLock] = useState(false)
  const setHelp = useStore((s) => s.setHelp)
  const setAbout = useStore((s) => s.setAbout)
  const setControls = useStore((s) => s.setShowControls)
  return (
    <>
      <div className="tint" />
      <div className="title-wrap">
        <div className="title-col">
          <Logo />
          <div className="wordmark pop-text" aria-hidden>Shhh</div>
          <div className="menu-buttons">
            <Btn color="green" size="big" icon="adventure" sound="confirm" onClick={() => { unlockAudio(); startMusic(); go('lobby') }}>Play Solo</Btn>
            <Btn color="blue" icon="mail" sound="confirm" onClick={() => { unlockAudio(); startMusic(); go('mp') }}>Multiplayer</Btn>
            <Btn color="purple" size="small" icon="shop" sound="confirm" onClick={() => { unlockAudio(); startMusic(); if (workshopUnlocked()) go('workshop'); else setLock(true) }}>Map Workshop</Btn>
            <div className="menu-row">
              <Btn color="yellow" size="small" icon="mail" onClick={() => setAbout(true)}>About</Btn>
              <Btn color="cyan" size="small" icon="options" onClick={() => setHelp(true)}>Help</Btn>
            </div>
            <Btn color="blue" size="small" icon="settings" onClick={() => setControls(true)}>Controls</Btn>
            <Btn color="red" size="small" disabled icon="close">Exit</Btn>
          </div>
        </div>
      </div>
      {lock && <WorkshopLock onClose={() => setLock(false)} onOpen={() => { setLock(false); go('workshop') }} />}
      <div className="credits">Characters: “Vocations &amp; Uniforms” (CC BY-SA) · Medieval people: Free Medieval 3D People Low Poly Pack (CraftPix) · Bow &amp; arrow: Low Poly Weapon Pack by Kickin It Studios · Motions: Human Basic Motions · Forest: Quaternius &amp; KayKit (CC0) · Dungeon &amp; Objects: KayKit (CC0) · Office: VNB Low Poly Office Set · Pistol: Flat Guns West · UI: Vector UI Pack by Duplo</div>
    </>
  )
}

export function About() {
  const setAbout = useStore((s) => s.setAbout)
  return (
    <div className="modal-wrap" onClick={() => setAbout(false)}>
      <div className="help notebook" onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="pink"><span>About Shhh</span></Ribbon></div>
        <div className="inner about-inner">
          <div className="paper about-hero">
            <img src={asset('logo.png')} alt="" className="about-logo" draggable={false} />
            <div>
              <h3 style={{ fontSize: '1.3em' }}>A cozy game of hide, seek and sneak</h3>
              <p>Shhh is a low-poly social-deduction game. A village is full of villagers going about their chores — and hiding among them is a thief. Somewhere nearby, a guard is watching.</p>
            </div>
          </div>
          <div className="paper"><h3><Icon name="key" /> Thieves</h3><p>Blend in, swipe the treasure and don’t get seen. Walk, chat, sit down — act like everyone else.</p></div>
          <div className="paper"><h3><Icon name="armor" /> Guard</h3><p>Watch for odd behaviour and shoot only when you’re sure. Shoot a villager and you’re out.</p></div>
          <div className="paper"><h3><Icon name="shop" /> Maps</h3><p>A generated forest full of trails and cabins, a dungeon hall with themed rooms, and a 60 m office floor with swinging doors and a gold vault. A new layout every round.</p></div>
          <div className="paper"><h3><Icon name="settings" /> Made with</h3><p>React, three.js and the Vocations &amp; Uniforms, KayKit, Quaternius, Flat Guns and Vector UI asset packs. Play solo against bots, or create a room and invite friends with a code: players connect directly to each other, so it costs almost nothing to run.</p></div>
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={() => setAbout(false)}>Nice!</Btn></div>
      </div>
    </div>
  )
}

const ROLES = {
  thief: { name: 'Thief', card: 'card_pink', pic: 'key', sub: 'Steal the treasure', tip: 'Walk, don’t run near guards — and hold Q to look casual when one wanders close.', desc: 'Blend in with the villagers and swipe the shiny things. If a guard sees you stealing — or shoots you — you’re done!' },
  police: { name: 'Guard', card: 'card_blue', pic: 'armor', sub: 'Find the thief', tip: 'Look for someone who heads straight for the shiny things and stops there.', desc: 'The thief looks just like everyone else. Watch for odd behavior… and only shoot when you’re sure — hit a villager and you’re out!' },
  random: { name: 'Random', card: 'card_cream', pic: 'adventure', sub: 'Let fate decide', tip: 'Switch cameras any time with V — first person is great for sniping, third person for scouting.', desc: 'You’ll find out your role when the round starts. Exciting!' },
}

export const MODES = RULESETS                                           // (every ruleset is a card: the mode it runs on plus its own rules)
export const MODE_INFO = Object.fromEntries(RULESETS.map((r) => [r.id, r.info]))

export const MAPS = [
  { id: 'forest', name: 'Whispering Forest', icon: 'adventure', desc: 'New trails every round' },
  { id: 'office', name: 'The Office', icon: 'options', desc: 'Desks, doors & a gold vault' },
  { id: 'dungeon', name: 'Dungeon', icon: 'chestSkull', desc: 'Walled rooms, new every round' },
]

export const VIEWS = [
  { id: 'tps', name: 'Third person', icon: 'adventure', desc: 'Mouse look · lit-up target' },
  { id: 'fps', name: 'First person', icon: 'sword', desc: 'Crosshair & pistol in hand' },
]

// Herd Hunt words for the two sides
export const HUNT_ROLES = {
  thief: { name: 'Deer', sub: 'Blend into the herd', tip: 'Graze (hold Q) and wander like the others. Sprinting is what gives a deer away.', desc: 'You are a deer among a herd of ordinary deer. Act like them: graze, wander, and keep calm. The hunter has to work out which deer are players, and a shot at the wrong one only scares the herd. Survive until the timer ends.' },
  police: { name: 'Hunter', sub: 'Find the deer', tip: 'Watch for the deer that run, zig-zag or never graze. Investigate a suspect first: arrows are limited.', desc: 'One hunter, a herd of deer, and a few arrows. Some deer are players: find them. A shot at an ordinary deer wastes an arrow and sends the whole herd running. Find every deer player before your arrows run out.' },
}
const BOT_NAMES = { thief: ['Mittens', 'Bubbles', 'Whisper', 'Noodle'], police: ['Guard Biscuit', 'Sgt. Waffles', 'Guard Pudding', 'Capt. Muffin'] }

export function Setting({ icon, name, desc, children }) {
  return (
    <div className="setting">
      <Icon name={icon} className="ic" />
      <div><div className="nm">{name}</div>{desc && <div className="ds">{desc}</div>}</div>
      {children}
    </div>
  )
}

export function Lobby() {
  const { settings: s, setSettings, go, start } = useStore()
  const touch = useControlMode() === 'touch'
  const role = s.role
  const cards = mapCards(useWorkshop((st) => st.maps))
  const hunt = rulesOf(s) === 'hunt'
  const slots = useMemo(() => {
    const out = []
    const killer = s.mode === 'killer'
    const youRole = !killer && role === 'police' ? 'police' : 'thief'
    for (let i = 0; i < (killer ? Math.max(2, s.thieves) : s.thieves); i++) out.push({ role: 'thief', name: i === 0 && youRole === 'thief' ? 'You (Host)' : BOT_NAMES.thief[i % 4], you: i === 0 && youRole === 'thief' })
    for (let i = 0; i < (killer ? 0 : s.police); i++) out.push({ role: 'police', name: i === 0 && youRole === 'police' ? 'You (Host)' : BOT_NAMES.police[i % 4], you: i === 0 && youRole === 'police' })
    return out
  }, [s.thieves, s.police, s.mode, role])

  return (
    <>
      <div className="tint" />
      <div className="lobby-wrap">
        <div className="lobby notebook">
          <div className="title-bar"><Ribbon color="pink"><span>Host Settings</span></Ribbon></div>
          <div className="inner">
            <div className="paper col-left">
              <h3 className="col-h"><Icon name="adventure" /> Your role</h3>
              <div className="role-grid" style={s.mode === 'killer' ? { opacity: 0.4, pointerEvents: 'none' } : undefined}>
                {Object.entries(ROLES).map(([k, r0]) => { const r = hunt && HUNT_ROLES[k] ? { ...r0, ...HUNT_ROLES[k] } : r0; return (
                  <button key={k} className={`role-card ${role === k ? 'sel' : 'dim'}`} style={{ backgroundImage: `url(${asset(`ui/${r.card}.png`)})` }} onClick={() => { sfx.pop(); setSettings({ role: k }) }}>
                    <span className="nm">{s.mode === 'sanity' && k !== 'random' ? { thief: 'Ghost', police: 'Citizen' }[k] : r.name}</span>
                    <Icon name={r.pic} className="pic" />
                    <span className="sub">{r.sub}</span>
                    {role === k && <Icon name="tickV2" className="tick" />}
                  </button>
                ) })}
              </div>
              <div className="role-desc paper">{s.mode === 'killer' ? 'You are one of the players — find out who is racing you, and take them out.' : (hunt && HUNT_ROLES[role] ? HUNT_ROLES[role] : ROLES[role]).desc}</div>
              <div className="role-tip"><Icon name="energy" /><span><b>Tip:</b> {(() => { const tp = (hunt && HUNT_ROLES[role] ? HUNT_ROLES[role] : ROLES[role]).tip; return touch ? noKeys(tp) : tp })()}</span></div>
              <h3 className="col-h"><Icon name="mail" /> Players ({slots.length})</h3>
              <div className="slots">
                {slots.map((p, i) => (
                  <div key={i} className={`slot ${p.role} ${p.you ? 'you' : ''}`}><span className="dot" />{p.name}<small>{p.you ? '' : 'bot'}</small></div>
                ))}
              </div>
              <div style={{ fontSize: '0.7em', opacity: 0.75, marginTop: '0.4em', lineHeight: 1.2 }}>Empty seats are filled by clever bots. Online lobbies are coming soon!</div>
            </div>

            <div className="paper col-right">
              <h3 className="col-h" style={{ marginTop: '0.2em' }}><Icon name="mail" /> Mode</h3>
              <div className="map-grid three">
                {MODES.map((m) => (
                  <button key={m.id} className={`map-card ${rulesOf(s) === m.id ? 'sel' : ''}`} onClick={() => { sfx.pop(); setSettings({ mode: m.mode, rules: m.id, ...(m.mode === 'killer' && s.thieves < 2 ? { thieves: 4 } : {}), ...(m.id === 'hunt' ? { thieves: Math.max(2, s.thieves), police: 1, minutes: 5, map: 'forest', custom: null, customId: null } : {}) }) }}>
                    <Icon name={m.icon} />
                    <div><div className="nm">{m.name}</div><div className="ds">{m.desc}</div></div>
                    {rulesOf(s) === m.id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <div className="mode-info">{MODE_INFO[rulesOf(s)]}</div>
              <h3 className="col-h" style={{ marginTop: '0.6em' }}><Icon name="shop" /> Map</h3>
              <MapChooser s={s} set={setSettings} only={hunt ? 'forest' : undefined} />
              <h3 className="col-h" style={{ marginTop: '0.9em' }}><Icon name="options" /> Camera</h3>
              <div className="map-grid">
                {VIEWS.map((m) => (
                  <button key={m.id} className={`map-card ${s.view === m.id ? 'sel' : ''}`} onClick={() => { sfx.pop(); setSettings({ view: m.id }) }}>
                    <Icon name={m.icon} />
                    <div><div className="nm">{m.name}</div><div className="ds">{m.desc}</div></div>
                    {s.view === m.id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <Setting icon="sword" name="Tap to scope" desc={touch ? 'Off: hold the Aim button to aim' : 'Off: hold right-click to aim'}><Toggle value={s.aimMode !== 'hold'} onChange={(v) => setSettings({ aimMode: v ? 'tap' : 'hold' })} /></Setting>
              <h3 className="col-h" style={{ marginTop: '0.9em' }}><Icon name="settings" /> Rules</h3>
              <Setting icon="key" name={s.mode === 'killer' ? 'Players' : s.mode === 'sanity' ? 'Ghosts' : hunt ? 'Deer players' : 'Thieves'} desc={s.mode === 'killer' ? 'You and the bots' : 'Team up'}><Stepper value={Math.max(s.mode === 'killer' ? 2 : 1, s.thieves)} min={s.mode === 'killer' ? 2 : 1} max={8} onChange={(v) => setSettings({ thieves: v })} /></Setting>
              {s.mode !== 'killer' && <Setting icon="armor" name={s.mode === 'sanity' ? 'Citizens' : hunt ? 'Hunters' : 'Guards'} desc={hunt ? 'Hunters in the forest' : 'Guards on patrol'}><Stepper value={s.police} min={1} max={4} onChange={(v) => setSettings({ police: v })} /></Setting>}
              <Setting icon="shop" name={hunt ? 'Herd size' : 'Villagers'} desc={hunt ? 'Ordinary deer in the herd' : 'Busy folks doing chores'}><Stepper value={s.npcs} min={10} max={80} step={5} onChange={(v) => setSettings({ npcs: v })} /></Setting>
              {!hunt && <Setting icon="chestRuby" name="Treasures" desc="Items the thieves must take"><Stepper value={s.loot} min={3} max={10} onChange={(v) => setSettings({ loot: v })} /></Setting>}
              {rulesOf(s) === 'sod' && <Setting icon="timer" name="Elimination every" desc="The lowest score is out"><Stepper value={s.elimEvery ?? 60} min={20} max={180} step={10} onChange={(v) => setSettings({ elimEvery: v })} suffix="s" /></Setting>}
              <Setting icon="timer" name="Round time" desc={hunt ? 'Deer win at time-out' : 'Guards win at time-out'}><Stepper value={s.minutes} min={3} max={12} onChange={(v) => setSettings({ minutes: v })} suffix="m" /></Setting>
              {!hunt && <Setting icon="warningCircle" name="Theft alerts" desc="Guards get a ping on thefts"><Toggle value={s.alerts} onChange={(v) => setSettings({ alerts: v })} /></Setting>}
              {!hunt && <Setting icon="sword" name="Caught red-handed" desc="Seen stealing = game over"><Toggle value={s.instant} onChange={(v) => setSettings({ instant: v })} /></Setting>}
              {s.mode !== 'killer' && !hunt && <Setting icon="energy" name="Flashbangs" desc={s.mode === 'sanity' ? 'Per citizen: blinds the ghosts for a few seconds' : 'Per thief: blinds the guards for a few seconds'}><Stepper value={s.flash ?? 2} min={0} max={5} onChange={(v) => setSettings({ flash: v })} /></Setting>}
              {!hunt && <Setting icon="mail" name="Look swaps" desc={s.mode === 'sanity' ? "Per citizen: switch to another villager's look" : "Per thief: switch to another villager's look"}><Stepper value={s.swap ?? 1} min={0} max={5} onChange={(v) => setSettings({ swap: v })} /></Setting>}
            </div>
          </div>
          <div className="foot">
            <Btn color="cream" size="small" sound="back" onClick={() => go('title')}>Back</Btn>
            <div className="host-chip"><b>HOST</b> You control the rules</div>
            <Btn color="green" size="big" icon="energy" sound="confirm" onClick={() => { unlockAudio(); startMusic(); input.mode = s.view; start(); requestLock() }}>Start!</Btn>
          </div>
        </div>
      </div>
    </>
  )
}

export function Help() {
  const setHelp = useStore((s) => s.setHelp)
  const touch = useControlMode() === 'touch'
  return (
    <div className="modal-wrap" onClick={() => setHelp(false)}>
      <div className="help notebook" onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="yellow"><span>How to Play</span></Ribbon></div>
        <div className="inner">
          <div className="paper">
            <h3><Icon name="key" /> If you’re the Thief</h3>
            <ul>
              <li>Walk up to treasure (they sparkle!) and <b>hold <K k="E" touch={touch} /></b> to steal it.</li>
              <li>Steal enough and you win — before the timer runs out.</li>
              <li>If a guard <b>sees you stealing</b>, it’s game over. Check where they’re looking!</li>
              <li>Running looks suspicious. {touch ? <>Hold <K k="Q" touch /> to chat or tap <K k="C" touch /> to sit — stand near a chair, bench or log (a Sit prompt appears) and tap it: you walk over and sit.</> : <>Hold <kbd>Q</kbd> to chat or press <kbd>C</kbd> to sit — look at a chair, bench or log (it lights up) and press <kbd>C</kbd>: you walk over and sit.</>} Villagers do it all the time, so it calms suspicion.</li>
              <li>{touch ? <>Tap <K k="E" touch /> at a door to open it</> : <>Press <kbd>E</kbd> at a door to open it</>} — there’s treasure inside the houses!</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="armor" /> If you’re the Guards</h3>
            <ul>
              <li>Everyone is doing chores. The thief is sneaking around among them.</li>
              <li><b>Third person:</b> {touch ? 'swipe to look around' : 'the mouse looks around'} and the crosshair stays in the centre. Whoever is under it <b>lights up</b> — <b>{touch ? 'tap Shoot' : 'click'}</b> and you shoot exactly them.</li>
              <li><b>First person:</b> {touch ? <>aim the crosshair yourself, tap <b>Shoot</b> to fire, hold <b>Aim</b> to aim down sights. Tap <K k="V" touch /> to switch views any time.</> : <>aim the crosshair yourself, <b>click</b> to fire, hold <b>right-click</b> to aim down sights. Press <kbd>V</kbd> to switch views any time.</>}</li>
              <li>Hit the thief and you win. <b>Hit a villager and you’re out!</b></li>
              <li>Thefts show up as red rings on your map. Guard the treasure!</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="options" /> Controls</h3>
            {touch ? (
              <div className="keys">
                <span><b>Joystick</b></span><span>Move</span>
                <span><b>Swipe</b></span><span>Look around / aim</span>
                <span><b>Pinch</b></span><span>Zoom the camera (3rd person)</span>
                <span><b>Walk / Run</b></span><span>Tap the switch to change speed</span>
                <span><b>Use</b></span><span>Hold to steal (thief) · open doors · do tasks</span>
                <span><b>Talk</b> / <b>Sit</b></span><span>Chat / sit (stand near a seat)</span>
                <span><b>Shoot</b> / <b>Aim</b></span><span>Shoot and scope (guards)</span>
                <span><b>View</b></span><span>Switch 1st / 3rd person</span>
                <span><b>Pause</b></span><span>Open the pause menu</span>
              </div>
            ) : (
              <div className="keys">
              <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Move</span>
              <span><kbd>Mouse</kbd></span><span>Look around / aim</span>
              <span><kbd>Wheel</kbd></span><span>Zoom the camera (3rd person)</span>
              <span><kbd>V</kbd></span><span>Switch 1st / 3rd person</span>
              <span><kbd>Shift</kbd></span><span>Run</span>
              <span><kbd>E</kbd></span><span>Hold to steal (thief) · open doors</span>
              <span><kbd>Q</kbd> / <kbd>C</kbd></span><span>Chat / sit (look at a seat first)</span>
              <span><kbd>Click</kbd> / <kbd>F</kbd></span><span>Shoot (guards)</span>
              <span><kbd>Alt</kbd></span><span>Free the mouse cursor (press again to look)</span>
              <span><kbd>Esc</kbd></span><span>Pause</span>
              </div>
            )}
          </div>
          <div className="paper">
            <h3><Icon name="gem" /> Who wins?</h3>
            <ul>
              <li><b>Thieves</b> win by stealing all the treasure, or if every guard is out.</li>
              <li><b>Guards</b> win by catching every thief, or when the clock runs out.</li>
              <li>The host picks how many thieves, guards and villagers join the fun.</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="mail" /> Playing online</h3>
            <ul>
              <li><b>Multiplayer → Create Room</b> gives you an <b>invitation id</b>; friends choose <b>Join Room</b> and type it in.</li>
              <li>Only the host changes the Room Settings — everyone else sees them. Pick a seat. Empty seats wait for a player (the host can give one to a bot); seats nobody takes are left out of the round.</li>
              <li>Caught, or shot a villager? You watch a teammate ({touch ? <><K k="Tab" touch /> switches</> : <><kbd>Tab</kbd> switches</>}) until the round ends.</li>
            </ul>
          </div>
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={() => setHelp(false)}>Got it!</Btn></div>
      </div>
    </div>
  )
}
