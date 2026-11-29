import { useMemo } from 'react'
import { useStore } from '../game/store.js'
import { Btn, Icon, Ribbon, Round, Stepper, Toggle, Bar, Bubbles, asset } from './kit.jsx'
import { sfx, unlockAudio, startMusic } from '../game/sfx.js'
import { requestLock, input } from '../game/input.js'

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

export function Title() {
  const go = useStore((s) => s.go)
  const setHelp = useStore((s) => s.setHelp)
  const setAbout = useStore((s) => s.setAbout)
  return (
    <>
      <div className="tint" />
      <div className="title-wrap">
        <div className="title-col">
          <Logo />
          <div className="wordmark pop-text" aria-hidden>Shhh</div>
          <div className="tagline">One sneaky thief. One twitchy trigger finger. A whole lot of very busy villagers.</div>
          <div className="menu-buttons">
            <Btn color="green" size="big" icon="adventure" sound="confirm" onClick={() => { unlockAudio(); startMusic(); go('lobby') }}>Play Solo</Btn>
            <Btn color="blue" icon="mail" sound="confirm" onClick={() => { unlockAudio(); startMusic(); go('mp') }}>Multiplayer</Btn>
            <div className="menu-row">
              <Btn color="yellow" size="small" icon="mail" onClick={() => setAbout(true)}>About</Btn>
              <Btn color="cyan" size="small" icon="options" onClick={() => setHelp(true)}>Help</Btn>
            </div>
            <Btn color="red" size="small" disabled icon="close">Exit</Btn>
          </div>
        </div>
      </div>
      <div className="credits">Characters: “Vocations &amp; Uniforms” (CC BY-SA) · Motions: Human Basic Motions · Forest: Quaternius &amp; KayKit (CC0) · Dungeon &amp; Objects: KayKit (CC0) · Office: VNB Low Poly Office Set · Pistol: Flat Guns West · UI: Vector UI Pack by Duplo</div>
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
              <p>Shhh is a low-poly social-deduction game. A village is full of villagers going about their chores — and hiding among them is a thief. Somewhere nearby, a police officer is watching.</p>
            </div>
          </div>
          <div className="paper"><h3><Icon name="key" /> Thieves</h3><p>Blend in, swipe the treasure and don’t get seen. Walk, chat, sit down — act like everyone else.</p></div>
          <div className="paper"><h3><Icon name="armor" /> Police</h3><p>Watch for odd behaviour and shoot only when you’re sure. Shoot a villager and you’re out.</p></div>
          <div className="paper"><h3><Icon name="shop" /> Maps</h3><p>A generated forest full of trails and cabins, a dungeon hall with themed rooms, and a 60 m office floor with swinging doors and a gold vault. A new layout every round.</p></div>
          <div className="paper"><h3><Icon name="settings" /> Made with</h3><p>React, three.js and the Vocations &amp; Uniforms, KayKit, Quaternius, Flat Guns and Vector UI asset packs. Play solo against bots, or create a room and invite friends with a code: players connect directly to each other, so it costs almost nothing to run.</p></div>
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={() => setAbout(false)}>Nice!</Btn></div>
      </div>
    </div>
  )
}

const ROLES = {
  thief: { name: 'Thief', card: 'card_pink', pic: 'key', sub: 'Steal the treasure', tip: 'Walk, don’t run near officers — and hold Q to look casual when one wanders close.', desc: 'Blend in with the villagers and swipe the shiny things. If a police officer sees you stealing — or shoots you — you’re done!' },
  police: { name: 'Police', card: 'card_blue', pic: 'armor', sub: 'Find the thief', tip: 'Look for someone who heads straight for the shiny things and stops there.', desc: 'The thief looks just like everyone else. Watch for odd behavior… and only shoot when you’re sure — hit a villager and you’re out!' },
  random: { name: 'Surprise', card: 'card_cream', pic: 'adventure', sub: 'Let fate decide', tip: 'Switch cameras any time with V — first person is great for sniping, third person for scouting.', desc: 'You’ll find out your role when the round starts. Exciting!' },
}

export const MAPS = [
  { id: 'forest', name: 'Whispering Forest', icon: 'adventure', desc: 'New trails every round' },
  { id: 'office', name: 'The Office', icon: 'options', desc: 'Desks, doors & a gold vault' },
  { id: 'dungeon', name: 'Dungeon', icon: 'chestSkull', desc: 'Walled rooms, new every round' },
]

export const VIEWS = [
  { id: 'tps', name: 'Third person', icon: 'adventure', desc: 'Mouse look · lit-up target' },
  { id: 'fps', name: 'First person', icon: 'sword', desc: 'Crosshair & pistol in hand' },
]

const BOT_NAMES = { thief: ['Mittens', 'Bubbles', 'Whisper', 'Noodle'], police: ['Officer Biscuit', 'Sgt. Waffles', 'Officer Pudding', 'Capt. Muffin'] }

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
  const role = s.role
  const slots = useMemo(() => {
    const out = []
    const youRole = role === 'police' ? 'police' : 'thief'
    for (let i = 0; i < s.thieves; i++) out.push({ role: 'thief', name: i === 0 && youRole === 'thief' ? 'You (Host)' : BOT_NAMES.thief[i % 4], you: i === 0 && youRole === 'thief' })
    for (let i = 0; i < s.police; i++) out.push({ role: 'police', name: i === 0 && youRole === 'police' ? 'You (Host)' : BOT_NAMES.police[i % 4], you: i === 0 && youRole === 'police' })
    return out
  }, [s.thieves, s.police, role])

  return (
    <>
      <div className="tint" />
      <div className="lobby-wrap">
        <div className="lobby notebook">
          <div className="title-bar"><Ribbon color="pink"><span>Host Settings</span></Ribbon></div>
          <div className="inner">
            <div className="paper col-left">
              <h3 className="col-h"><Icon name="adventure" /> Your role</h3>
              <div className="role-grid">
                {Object.entries(ROLES).map(([k, r]) => (
                  <button key={k} className={`role-card ${role === k ? 'sel' : 'dim'}`} style={{ backgroundImage: `url(${asset(`ui/${r.card}.png`)})` }} onClick={() => { sfx.pop(); setSettings({ role: k }) }}>
                    <span className="nm">{r.name}</span>
                    <Icon name={r.pic} className="pic" />
                    <span className="sub">{r.sub}</span>
                    {role === k && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <div className="role-desc paper">{ROLES[role].desc}</div>
              <div className="role-tip"><Icon name="energy" /><span><b>Tip:</b> {ROLES[role].tip}</span></div>
              <h3 className="col-h"><Icon name="mail" /> Players ({slots.length})</h3>
              <div className="slots">
                {slots.map((p, i) => (
                  <div key={i} className={`slot ${p.role} ${p.you ? 'you' : ''}`}><span className="dot" />{p.name}<small>{p.you ? '' : 'bot'}</small></div>
                ))}
              </div>
              <div style={{ fontSize: '0.7em', opacity: 0.75, marginTop: '0.4em', lineHeight: 1.2 }}>Empty seats are filled by clever bots. Online lobbies are coming soon!</div>
            </div>

            <div className="paper col-right">
              <h3 className="col-h" style={{ marginTop: '0.2em' }}><Icon name="shop" /> Map</h3>
              <div className="map-grid three">
                {MAPS.map((m) => (
                  <button key={m.id} className={`map-card ${s.map === m.id ? 'sel' : ''}`} onClick={() => { sfx.pop(); setSettings({ map: m.id }) }}>
                    <Icon name={m.icon} />
                    <div><div className="nm">{m.name}</div><div className="ds">{m.desc}</div></div>
                    {s.map === m.id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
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
              <h3 className="col-h" style={{ marginTop: '0.9em' }}><Icon name="settings" /> Rules</h3>
              <Setting icon="key" name="Thieves" desc="Team up to steal"><Stepper value={s.thieves} min={1} max={4} onChange={(v) => setSettings({ thieves: v })} /></Setting>
              <Setting icon="armor" name="Police" desc="Officers on patrol"><Stepper value={s.police} min={1} max={4} onChange={(v) => setSettings({ police: v })} /></Setting>
              <Setting icon="shop" name="Villagers" desc="Busy folks doing chores"><Stepper value={s.npcs} min={10} max={80} step={5} onChange={(v) => setSettings({ npcs: v })} /></Setting>
              <Setting icon="chestRuby" name="Treasures" desc="Items the thieves must take"><Stepper value={s.loot} min={3} max={10} onChange={(v) => setSettings({ loot: v })} /></Setting>
              <Setting icon="timer" name="Round time" desc="Police win at time-out"><Stepper value={s.minutes} min={3} max={12} onChange={(v) => setSettings({ minutes: v })} suffix="m" /></Setting>
              <Setting icon="warningCircle" name="Theft alerts" desc="Police get a ping on thefts"><Toggle value={s.alerts} onChange={(v) => setSettings({ alerts: v })} /></Setting>
              <Setting icon="sword" name="Caught red-handed" desc="Seen stealing = game over"><Toggle value={s.instant} onChange={(v) => setSettings({ instant: v })} /></Setting>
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
  return (
    <div className="modal-wrap" onClick={() => setHelp(false)}>
      <div className="help notebook" onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="yellow"><span>How to Play</span></Ribbon></div>
        <div className="inner">
          <div className="paper">
            <h3><Icon name="key" /> If you’re the Thief</h3>
            <ul>
              <li>Walk up to treasure (they sparkle!) and <b>hold <kbd>E</kbd></b> to steal it.</li>
              <li>Steal enough and you win — before the timer runs out.</li>
              <li>If an officer <b>sees you stealing</b>, it’s game over. Check where they’re looking!</li>
              <li>Running looks suspicious. Hold <kbd>Q</kbd> to chat or press <kbd>C</kbd> to sit — look at a chair, bench or log (it lights up) and press <kbd>C</kbd>: you walk over and sit. Villagers do it all the time, so it calms suspicion.</li>
              <li>Press <kbd>E</kbd> at a door to open it — there’s treasure inside the houses!</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="armor" /> If you’re the Police</h3>
            <ul>
              <li>Everyone is doing chores. The thief is sneaking around among them.</li>
              <li><b>Third person:</b> the mouse looks around and the crosshair stays in the centre. Whoever is under it <b>lights up</b> — <b>click</b> and you shoot exactly them.</li>
              <li><b>First person:</b> aim the crosshair yourself, <b>click</b> to fire, hold <b>right-click</b> to aim down sights. Press <kbd>V</kbd> to switch views any time.</li>
              <li>Hit the thief and you win. <b>Hit a villager and you’re out!</b></li>
              <li>Thefts show up as red rings on your map. Guard the treasure!</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="options" /> Controls</h3>
            <div className="keys">
              <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Move</span>
              <span><kbd>Mouse</kbd></span><span>Look around / aim</span>
              <span><kbd>Wheel</kbd></span><span>Zoom the camera (3rd person)</span>
              <span><kbd>V</kbd></span><span>Switch 1st / 3rd person</span>
              <span><kbd>Shift</kbd></span><span>Run</span>
              <span><kbd>E</kbd></span><span>Hold to steal (thief) · open doors</span>
              <span><kbd>Q</kbd> / <kbd>C</kbd></span><span>Chat / sit (look at a seat first)</span>
              <span><kbd>Click</kbd> / <kbd>F</kbd></span><span>Shoot (police)</span>
              <span><kbd>Alt</kbd></span><span>Free the mouse cursor (press again to look)</span>
              <span><kbd>Esc</kbd></span><span>Pause</span>
            </div>
          </div>
          <div className="paper">
            <h3><Icon name="gem" /> Who wins?</h3>
            <ul>
              <li><b>Thieves</b> win by stealing all the treasure, or if every officer is out.</li>
              <li><b>Police</b> win by catching every thief, or when the clock runs out.</li>
              <li>The host picks how many thieves, police and villagers join the fun.</li>
            </ul>
          </div>
          <div className="paper">
            <h3><Icon name="mail" /> Playing online</h3>
            <ul>
              <li><b>Multiplayer → Create Room</b> gives you an <b>invitation id</b>; friends choose <b>Join Room</b> and type it in.</li>
              <li>Only the host changes the Room Settings — everyone else sees them. Pick a seat; empty seats are played by bots.</li>
              <li>Caught, or shot a villager? You watch a teammate (<kbd>Tab</kbd> switches) until the round ends.</li>
            </ul>
          </div>
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={() => setHelp(false)}>Got it!</Btn></div>
      </div>
    </div>
  )
}
