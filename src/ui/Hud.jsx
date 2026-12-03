import { useRef, useEffect } from 'react'
import { useStore, bus } from '../game/store.js'
import { Icon, Bar, Btn, Toggle, asset } from './kit.jsx'
import { lootIcons } from '../game/loot.js'
import { requestLock, input } from '../game/input.js'
import { Minimap } from './Minimap.jsx'
import { openFeedback } from './Feedback.jsx'
import { useNet } from '../net/session.js'
import { TouchControls } from './TouchControls.jsx'
import { useControlMode, canFullscreen, toggleFullscreen, useFullscreen } from '../game/controls.js'
import { useBinds, keyOf, promptKey } from '../game/keymap.js'

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

const ROLE = {
  thief: { name: 'Thief', icon: 'key', card: 'card_pink', goal: 'Sneak around, steal every treasure — and never let a guard see you do it!' },
  police: { name: 'Guard', icon: 'armor', card: 'card_blue', goal: 'Find the thief among the villagers. Shoot only when you’re sure — an innocent villager means you’re out!' },
}

const SANITY_ROLE = {
  thief: { name: 'Ghost', icon: 'key', card: 'card_pink', goal: 'The citizen is busy with tasks. Haunt every finished one (hold E) so they have to go back and redo it — and when the citizen’s sanity is full it is ghost time: strike!' },
  police: { name: 'Citizen', icon: 'armor', card: 'card_blue', goal: 'Finish every task before time runs out. The ghosts (glowing red) spoil finished tasks — and when your sanity is full it is ghost time and they can kill you. Keep away from them! Flashbang (T) blinds the ghosts, and X switches your look.' },
}
const KILLER_ROLE = { name: 'Player', icon: 'sword', card: 'card_pink', goal: 'Everybody races to steal — and everybody is hunting everybody. Shoot a rival to eliminate them, but shoot a villager and you are slowed down!' }
const RULE_ROLE = {
  hunt: {
    thief: { name: 'Deer', icon: 'adventure', card: 'card_pink', goal: 'You are a deer among the herd. Graze (hold Q), wander and keep calm: sprinting and zig-zagging give you away. Survive until the timer ends!' },
    police: { name: 'Hunter', icon: 'armor', card: 'card_blue', goal: 'Find the deer players among the herd. Watch who runs, zig-zags or never grazes, and use Investigate. Arrows are limited, and a shot at an ordinary deer spooks the whole herd.' },
  },
  infection: {
    thief: { name: 'Thief', icon: 'key', card: 'card_pink', goal: 'Blend in. Take the treasure — rare things are worth more but keep you in the open longer. Watch your running and zig-zagging: guards can investigate anyone who acts oddly.' },
    police: { name: 'Guard', icon: 'armor', card: 'card_blue', goal: 'Watch behaviour: who runs, zig-zags, or lingers by the treasure? Use Investigate on a suspect (not always right!). Shoot only when you are sure — a villager means you are out.' },
  },
  tagwar: {
    thief: { name: 'Thief', icon: 'key', card: 'card_pink', goal: 'Steal the treasure like in Classic, but be careful: if a guard shoots you, you are recruited. You respawn in the middle of the map as a guard and hunt the other thieves.' },
    police: { name: 'Guard', icon: 'armor', card: 'card_blue', goal: 'Find the thieves and shoot them: every thief you hit turns into a guard on your team and respawns in the middle of the map. Hit a villager and you are out!' },
  },
}
const SOD_ROLE = { name: 'Player', icon: 'chestSkull', card: 'card_pink', goal: 'Everybody steals, and everybody carries a hidden knife. Scores are secret: every minute the lowest score is eliminated. Steal rare things, stab rivals, survive.' }
const roleInfo = (hud) => (hud.rules === 'sod' ? SOD_ROLE : RULE_ROLE[hud.rules]?.[hud.role] || (hud.mode === 'killer' ? KILLER_ROLE : hud.mode === 'sanity' ? SANITY_ROLE[hud.role] : ROLE[hud.role]))

const guideRows = (thief, view, hud, aimMode) => {
  const k = keyOf
  return [
    [`${k('forward')}${k('left')}${k('back')}${k('right')}`, 'Move'], [k('run'), 'Run'], ['Esc', 'Pause'], ['Alt', 'Free mouse'],
    ...(hud.mode === 'killer' ? [[`Click / ${k('fire')}`, 'Stab (get close)']] : hud.monster ? [['Click', 'Claw the citizen']] : hud.canKill ? [['R-click', aimMode === 'hold' ? 'Hold to aim' : 'Aim (tap)'], ['Click', 'Shoot']] : []),
    ...(hud.mode === 'sanity' ? [[thief ? `Hold ${k('use')}` : k('use'), thief ? 'Spoil a finished task' : 'Do a task']] : thief && hud.rules !== 'hunt' ? [[`Hold ${k('use')}`, 'Steal']] : []),
    ...(hud.inspect ? [[k('inspect'), 'Investigate (look at someone)']] : []),
    [k('use'), 'Open doors'], ...(hud.rules === 'hunt' ? (thief ? [[k('talk'), 'Hold to graze']] : []) : [...(thief ? [[k('talk'), 'Talk to a villager']] : []), [k('sit'), 'Sit down'], [k('carry'), 'Carry a basket / broom']]), ...(hud.skills ? [...(hud.skills.flashOn ? [[k('flash'), 'Flashbang']] : []), [k('swap'), 'Switch look']] : []),
    ...(view === 'tps' && !hud.camLock ? [['Wheel', 'Camera zoom']] : []), [k('view'), view === 'fps' ? '3rd person' : '1st person'],
  ]
}
// the prompt names a key by its default letter; show the one this player set (or the button's name on a touch screen)
const promptText = (text, touch) => {
  const t = text.replace('Hold E to ', 'Hold to ')
  return touch ? t.replace(/^Press E to /, '').replace(/^Hold to /, 'Hold Use to ') : t.replace(/E/g, promptKey('E'))
}

// at game over: arrows on the screen edge pointing at any thief you can't currently see
function RevealArrows() {
  const ref = useRef()
  useEffect(() => {
    let raf
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const box = ref.current, s = bus.sim
      if (!box || !s || !s.reveal || !s.camera) return
      while (box.children.length < s.reveal.length) { const d = document.createElement('div'); d.className = 'reveal-arrow'; d.innerHTML = '<i></i><span></span>'; box.appendChild(d) }
      const cam = s.camera, w = window.innerWidth, h = window.innerHeight
      s.reveal.forEach((r, i) => {
        const el = box.children[i]
        const vec = r.g.position.clone(); vec.y += 1.2; vec.project(cam)
        let x = vec.x, y = vec.y
        if (vec.z > 1) { x = -x; y = -y }
        const on = vec.z <= 1 && Math.abs(x) < 0.92 && Math.abs(y) < 0.88
        el.style.display = on ? 'none' : 'flex'
        if (on) return
        const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.84, 0.0001)
        x /= k; y /= k
        el.style.left = `${((x + 1) / 2) * w}px`; el.style.top = `${((1 - y) / 2) * h}px`
        el.firstChild.style.transform = `rotate(${Math.atan2(-y * h, x * w) + Math.PI / 2}rad)`
        el.lastChild.textContent = r.a.human ? 'You' : r.a.name
      })
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])
  return <div ref={ref} className="reveal-arrows" />
}

export function Hud() {
  const hud = useStore((s) => s.hud)
  const toasts = useStore((s) => s.toasts)
  const paused = useStore((s) => s.paused)
  const setPaused = useStore((s) => s.setPaused)
  const go = useStore((s) => s.go)
  const view = useStore((s) => s.settings.view)
  const camFollow = useStore((s) => s.settings.camFollow)
  const aimMode = useStore((s) => s.settings.aimMode)
  const swap = useStore((s) => s.swap)
  const announce = useStore((s) => s.announce)
  const thunder = useStore((s) => s.thunder)
  const setSettings = useStore((s) => s.setSettings)
  const fullscreen = useFullscreen()
  const online = useStore((s) => !!s.match)
  const touch = useControlMode() === 'touch'
  useBinds()
  const setShowControls = useStore((s) => s.setShowControls)
  const leaveRoom = useNet((s) => s.leave)
  if (!hud || !hud.role) return null
  const r = roleInfo(hud)
  const thief = hud.role === 'thief'
  const intro = hud.status === 'intro'
  const tasks = hud.tasks || []
  const doneCount = tasks.filter((t) => t.taken).length
  const n = Math.ceil(hud.introT)

  return (
    <>
      {hud.role === 'police' && hud.zoom > 0.1 && <div className="vignette-zoom" style={{ opacity: hud.zoom }} />}
      <div className="hud">
        <div className="hud-top">
          <div className={`timer pop-text ${hud.timeLeft < 30 ? 'low' : ''}`}><Icon name="timer" />{fmt(hud.timeLeft)}</div>
        </div>
        {hud.sod && <div className={`sodbar ${hud.sod.next < 10 ? 'low' : ''}`}><b>Next elimination</b><span>{fmt(hud.sod.next)}</span><small>{hud.sod.alive} still in · the lowest score goes</small></div>}
        {hud.status === 'playing' && !hud.ghostView && (
          <div className="vitals">
            {hud.hunt && hud.role === 'police' && <div className="vbar"><span>Arrows</span><b className="arrows">{'➶'.repeat(Math.min(hud.hunt.ammo, 14))}{hud.hunt.ammo > 14 ? ` ×${hud.hunt.ammo}` : ''}{hud.hunt.ammo === 0 ? 'none left' : ''}</b></div>}
            {hud.bag?.length > 0 && hud.mode !== 'sanity' && <div className="bag" title="What you have stolen">{hud.bag.map((b, i) => <span key={i} className="bag-i"><Icon name={lootIcons[b.kind] || 'coin'} />{b.value > 0 && <small>+{b.value}</small>}</span>)}</div>}
            {(hud.mode === 'killer' || (hud.role === 'police' && hud.mode === 'sanity' && hud.hp < 100)) && <div className="vbar"><span>Health</span><Bar value={hud.hp / 100} color="red" style={{ width: '9em' }} /></div>}
            {hud.stamina < 99 && hud.mode !== 'sanity' && <div className={`vbar ${hud.tired ? 'tired' : ''}`}><span>{hud.tired ? 'Out of breath' : 'Stamina'}</span><Bar value={hud.stamina / 100} color={hud.tired ? 'red' : 'green'} style={{ width: '9em' }} /></div>}
          </div>
        )}
        {hud.inspect && <div className="inspect-hint">{hud.inspect.cd > 0 ? `Investigate ready in ${Math.ceil(hud.inspect.cd)}s` : touch ? 'Tap Investigate while looking at someone' : `Press ${keyOf('inspect')} to investigate who you are looking at`}</div>}
        {hud.mode === 'sanity' && <div className={`sanity ${hud.ghostT > 0 ? 'ghost' : ''}`}><b>{hud.ghostT > 0 ? `GHOST TIME ${Math.ceil(hud.ghostT)}s` : 'Citizen’s sanity'}</b><Bar value={hud.ghostT > 0 ? hud.ghostT / 20 : hud.sanity / 100} color={hud.ghostT > 0 ? 'pink' : 'cyan'} style={{ width: '12em' }} /></div>}
        {hud.mode === 'sanity' && hud.ghostT > 0 && <div className="ghost-tint" />}
        {thunder > 0 && hud.mode === 'sanity' && <div key={thunder} className="thunder" />}
        {hud.hiding && <div className={`peep ${hud.hiding}`}><span className="peep-hint pop-text">Hiding in the {hud.hiding} — look around a little. The ghosts cannot see you.</span></div>}
        {hud.blind > 0 && <div className="flashed" style={{ opacity: Math.min(1, hud.blind / 1.3) }} />}
        {announce && hud.status === 'playing' && (
          <div key={announce.id} className={`announce ${announce.tone} ${announce.big ? 'big' : ''}`}>
            {announce.icon && <Icon name={announce.icon} />}
            <div><b className="pop-text">{announce.title}</b><span>{announce.sub}</span></div>
          </div>
        )}
        {hud.ghostView && <div className="ghost-hint pop-text">👻 Ghost · {hud.ghostView === 'free' ? 'free camera' : hud.ghostView === 'police' ? 'guard view' : 'player view'} {touch ? '— use the buttons to change view, watch the next player and fly up or down' : <>— <kbd>{keyOf('ghost')}</kbd> change view · <kbd>{keyOf('next')}</kbd> next · <kbd>{keyOf('up')}</kbd>/<kbd>{keyOf('sit')}</kbd> up/down</>}</div>}
        {hud.hurt && <div className="hurt-tint" />}
        {hud.hurtK > 0 && <div className="hurt-edges" style={{ '--k': hud.hurtK, '--top': hud.hurtDir == null ? 0.5 : Math.max(0, Math.cos(hud.hurtDir)), '--right': hud.hurtDir == null ? 0.5 : Math.max(0, Math.sin(hud.hurtDir)), '--bottom': hud.hurtDir == null ? 0.5 : Math.max(0, -Math.cos(hud.hurtDir)), '--left': hud.hurtDir == null ? 0.5 : Math.max(0, -Math.sin(hud.hurtDir)) }}><i className="e top" /><i className="e right" /><i className="e bottom" /><i className="e left" /></div>}
        {((hud.team && hud.team.length > 1) || (hud.players && hud.players.length > 1)) && (
          <div className="players paper tan">
            {hud.team && hud.team.length > 1 && <><div className="guide-h"><Icon name={thief ? 'key' : 'armor'} /> {thief ? (hud.mode === 'sanity' ? 'Fellow ghosts' : hud.rules === 'hunt' ? 'Fellow deer' : 'Fellow thieves') : (hud.mode === 'sanity' ? 'Citizens' : 'Fellow police')}</div>{hud.team.map((p) => <div key={p.id} className={`pl ${p.out ? 'out' : ''}`}><i className="mate" />{p.name}{p.out ? ' 👻' : ''}</div>)}</>}
            {hud.players && hud.players.length > 1 && <><div className="guide-h" style={{ marginTop: hud.team ? '0.4em' : 0 }}><Icon name="mail" /> Players</div>{hud.players.map((p) => <div key={p.id} className={`pl ${p.out ? 'out' : ''}`}><i className={p.mate ? 'mate' : ''} />{p.name}{p.out ? ' 👻' : ''}</div>)}</>}
          </div>
        )}
        {hud.mp && <div className="mp-chip"><span>{hud.mp.players} player{hud.mp.players === 1 ? '' : 's'}</span><i className={hud.mp.link}>{hud.mp.link === 'direct' ? 'Direct' : hud.mp.link === 'relay' ? 'Relay' : 'Linking…'}</i>{hud.spectating && <span>· watching</span>}</div>}

        <div className="hud-left">
          <div className="paper tan badge-card">
            <Icon name={r.icon} />
            <div><div className="r">{r.name}</div><div className="o">{hud.rules === 'hunt' ? (thief ? 'Blend into the herd' : 'Find the deer') : hud.rules === 'tagwar' ? (thief ? 'Steal — or be recruited' : 'Recruit the thieves') : hud.rules === 'infection' && !thief ? 'Investigate & catch' : hud.rules === 'sod' ? 'Steal, stab, survive' : hud.mode === 'killer' ? 'Out-steal & outlast' : hud.mode === 'sanity' ? (thief ? 'Spoil the tasks' : 'Finish the tasks') : thief ? 'Steal the treasure' : 'Catch the thief'}</div></div>
          </div>
          {thief && hud.mode !== 'killer' && (
            <div className="heat">
              <Icon name="warningCircle" style={{ height: '1.6em' }} />
              <Bar value={hud.heat} color={hud.heat > 0.7 ? 'red' : 'yellow'} style={{ width: '9em' }} />
            </div>
          )}
          {hud.skills && (
            <div className="skills">
              {hud.skills.flashOn && <div className={`skill ${hud.skills.flash ? '' : 'out'}`}><kbd>{keyOf('flash')}</kbd><span>💥 Flashbang</span><b>×{hud.skills.flash}</b></div>}
              <div className={`skill ${hud.skills.swap ? '' : 'out'}`}><kbd>{keyOf('swap')}</kbd><span>🎭 Switch look</span><b>×{hud.skills.swap}</b></div>
            </div>
          )}
          <button className="view-btn" onClick={() => bus.sim?.toggleView()} title="Switch camera">
            <kbd>{keyOf('view')}</kbd> {hud.view === 'fps' ? 'First person' : 'Third person'}
          </button>
          <div className="tasks paper">
            <div className="tasks-h">
              <Icon name="mail" />
              <b>{hud.rules === 'hunt' ? (thief ? 'Survive' : 'The hunt') : hud.mode === 'sanity' ? 'Tasks' : thief ? 'Your tasks' : 'Mission'}</b>
              <span className="count">{hud.rules === 'hunt' ? `${hud.hunt?.deer ?? 0} deer` : `${doneCount}/${tasks.length}`}</span>
            </div>
            {hud.rules !== 'hunt' && <Bar value={tasks.length ? doneCount / tasks.length : 0} color={thief ? 'pink' : 'cyan'} style={{ marginBottom: '0.35em' }} />}
            {!thief && hud.mode !== 'sanity' && (
              <div className={`task catch ${hud.thievesFree === 0 ? 'done' : ''}`}>
                <span className="chk">{hud.thievesFree === 0 ? <Icon name="tickV2" /> : <i />}</span>
                <span className="pic"><Icon name="sword" /></span>
                <span className="txt"><b>{hud.rules === 'hunt' ? `Find ${hud.thievesFree === 1 ? 'the deer player' : `all ${hud.thievesFree} deer players`}` : `Catch ${hud.thievesFree === 1 ? 'the thief' : `all ${hud.thievesFree} thieves`}`}</b><small>{hud.rules === 'hunt' ? 'Arrows are limited: be sure!' : 'Only shoot when you’re sure!'}</small></span>
              </div>
            )}
            {tasks.map((t) => (
              <div key={t.id} className={`task ${t.taken ? (thief && hud.mode !== 'sanity' || hud.mode === 'sanity' && !thief ? 'done' : hud.mode === 'sanity' ? 'ready' : 'lost') : ''}`}>
                <span className="chk">{t.taken ? <Icon name={thief && hud.mode !== 'sanity' || hud.mode === 'sanity' && !thief ? 'tickV2' : hud.mode === 'sanity' ? 'warningCircle' : 'xRounded'} /> : <i />}</span>
                <span className="pic"><Icon name={lootIcons[t.kind] || 'coin'} /></span>
                <span className="txt"><b>{hud.mode === 'sanity' ? (thief ? 'Haunt' : 'Task') : thief ? 'Steal' : 'Guard'}: {t.name}</b><small>{hud.mode === 'sanity' ? (thief ? (t.taken ? 'Finished — spoil it!' : 'Not done yet') : (t.taken ? 'Done!' : t.zone)) : t.taken ? (thief ? 'Got it!' : 'Stolen!') : t.zone}</small></span>
              </div>
            ))}
            {thief && <div className="task-foot">{hud.rules === 'hunt' ? 'Graze, wander, never sprint: survive until sunset!' : hud.mode === 'sanity' ? 'Spoil finished tasks so the citizen must redo them!' : 'Never steal where a guard can see you!'}</div>}
          </div>
        </div>

        <div className="hud-right">
          <div className="minimap-wrap"><span className="tag pop-text">MAP</span><Minimap /></div>
          <div className="counts">
            {hud.mode === 'killer' ? <span className="chip t"><i />{hud.alive} still in</span> : <><span className="chip t"><i />{hud.thievesFree} {hud.rules === 'hunt' ? 'deer left' : hud.mode === 'sanity' ? 'ghosts' : 'free'}</span><span className="chip p"><i />{hud.policeLeft} {hud.rules === 'hunt' ? 'hunters' : hud.mode === 'sanity' ? 'citizen' : 'on duty'}</span></>}
          </div>
          <div className="guide paper tan">
            <div className="guide-h"><Icon name="options" /> Controls</div>
            {guideRows(thief, hud.view, hud, aimMode).map(([k, t]) => (
              <div key={k + t} className="gk"><kbd>{k}</kbd><span>{t}</span></div>
            ))}
          </div>
        </div>

        <div className="toasts">
          {toasts.map((t) => (
            <div key={t.id} className={`toast mail ${t.tone}`}>{t.icon && <Icon name={t.icon} />}<span>{t.text}</span></div>
          ))}
        </div>

        {hud.prompt && hud.status === 'playing' && (
          <div className="prompt">
            <div className="pill"><kbd>{promptKey(hud.prompt.key)}</kbd> {promptText(hud.prompt.text, touch)}</div>
            {thief && hud.stealP > 0.01 && <Bar value={hud.stealP} color="green" style={{ width: '12em' }} />}
          </div>
        )}

        {hud.status === 'playing' && !hud.ghostView && (hud.view === 'fps' || hud.scoped) && (
          <>
            <div className={`crosshair ${hud.zoom > 0.5 ? 'zoom' : ''} ${thief && !hud.canKill ? 'dot' : ''} ${hud.hover ? 'hot' : ''} ${hud.seat ? 'seat' : ''}`}>
              <svg viewBox="-50 -50 100 100" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 3px #3a2542) drop-shadow(0 0 1px #3a2542)' }}>
                <circle r="20" /><path d="M0 -44V-30M0 44V30M-44 0H-30M44 0H30" /><circle r="2" fill="#fff" />
              </svg>
            </div>
            {hud.canKill && !hud.ghostView && hud.fireCd > 0 && <div className="reload"><Bar value={1 - hud.fireCd} color="cyan" /></div>}
          </>
        )}

        {!touch && input.free && hud.status === 'playing' && !paused && <div className="lockhint pop-text">Mouse is free — press Alt or click the game to capture it</div>}
        {!touch && !input.locked && !input.free && hud.status === 'playing' && !paused && <div className="lockhint pop-text">Click the game to look around with the mouse</div>}
      </div>

      {hud.status === 'ended' && <RevealArrows />}
      {hud.cine && (
        <div className="cine">
          <div className="cine-bar top" /><div className="cine-bar bot" />
          <div className="cine-cap">
            {hud.cine.kind === 'catch'
              ? <><b>{hud.cine.who}</b> takes the shot…{hud.cine.phase !== 'fly' && <div className="cine-sub">{hud.cine.you ? 'You are caught!' : 'Got the last thief!'}</div>}</>
              : hud.cine.kind === 'stab'
                ? <><b>{hud.cine.who}</b> lunges at <b>{hud.cine.victim}</b>…{hud.cine.phase !== 'fly' && <div className="cine-sub">{hud.cine.you ? 'You are out!' : hud.cine.who === 'You' ? 'You are the last one standing!' : 'Last one standing!'}</div>}</>
                : hud.cine.kind === 'claw'
                  ? <><b>{hud.cine.who}</b> strikes at <b>{hud.cine.victim}</b>…{hud.cine.phase !== 'fly' && <div className="cine-sub">{hud.cine.you ? 'The ghosts got you!' : 'The citizen falls. The ghosts win!'}</div>}</>
                  : <><b>{hud.cine.who}</b> fired at an innocent villager…{hud.cine.phase !== 'fly' && <div className="cine-sub">{hud.cine.who === 'You' ? 'That was no thief. You are out!' : 'That was no thief. The guard is out!'}</div>}</>}
          </div>
        </div>
      )}
      {touch && !paused && !hud.cine && (hud.status === 'playing' || hud.status === 'ended') && <TouchControls hud={hud.status === 'playing' ? hud : { ...hud, canKill: false }} lookOnly={hud.status !== 'playing'} />}

      {swap && (
        <div key={swap.id} className="swap-banner">
          <div className="pop-text">{swap.watch ? 'You are a ghost now!' : swap.kind === 'thief' ? 'Your thief was caught!' : 'Your guard is out!'}</div>
          <div className="paper">{swap.watch ? <>Fly around freely — {touch ? 'the Camera button' : <kbd>{keyOf('ghost')}</kbd>} switches to the guards’s or another player’s view</> : <>Now playing as <b>{swap.name}</b></>}</div>
        </div>
      )}

      {intro && (
        <div className="intro">
          <div className="card">
            <div className="big-card" style={{ backgroundImage: `url(${asset(`ui/${r.card}.png`)})` }}>
              <span className="nm pop-text">{r.name}</span>
              <Icon name={r.icon} />
            </div>
            <div className="paper tan goal">{r.goal}</div>
          </div>
          {n > 0 && n <= 3 && <div key={n} className="num pop-text">{n}</div>}
        </div>
      )}

      {paused && (
        <div className="pause">
          <div className="box">
            <div className="ribbon yellowr"><span className="pop-text">Paused</span></div>
            <div className="paper pause-cam">
              <div className="pc-h"><Icon name="options" /> Camera</div>
              <div className="map-grid">
                {[['tps', 'Third person', 'adventure', 'Crosshair · highlights your target'], ['fps', 'First person', 'sword', 'Crosshair & pistol']].map(([id, nm, ic, ds]) => (
                  <button key={id} className={`map-card ${view === id ? 'sel' : ''}`} onClick={() => bus.sim?.setView(id, true)}>
                    <Icon name={ic} />
                    <div><div className="nm">{nm}</div><div className="ds">{ds}</div></div>
                    {view === id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <div className="setting" style={{ marginTop: '0.5em' }}>
                <Icon name="adventure" className="ic" />
                <div><div className="nm">Auto-follow camera</div><div className="ds">Third person: swings behind you as you walk</div></div>
                <Toggle value={camFollow !== false} onChange={(v) => { setSettings({ camFollow: v }); if (bus.sim) bus.sim.camFollow = v }} />
              </div>
              {canFullscreen() && (
                <div className="setting" style={{ marginTop: '0.5em' }}>
                  <Icon name="options" className="ic" />
                  <div><div className="nm">Fullscreen</div><div className="ds">Fill the whole screen</div></div>
                  <Toggle value={fullscreen} onChange={() => toggleFullscreen()} />
                </div>
              )}
              <div className="setting" style={{ marginTop: '0.5em' }}>
                <Icon name="sword" className="ic" />
                <div><div className="nm">Tap to scope</div><div className="ds">{touch ? 'Off: hold the Aim button to aim' : 'Off: hold right-click to aim'}</div></div>
                <Toggle value={aimMode !== 'hold'} onChange={(v) => { setSettings({ aimMode: v ? 'tap' : 'hold' }); if (bus.sim) { bus.sim.aimMode = v ? 'tap' : 'hold'; bus.sim.scoped = false } }} />
              </div>
            </div>
            <Btn color="green" size="big" onClick={() => { setPaused(false); requestLock() }}>Resume</Btn>
            <div className="menu-row">
              <Btn color="blue" size="small" onClick={() => setShowControls(true)}>Controls</Btn>
              <Btn color="yellow" size="small" onClick={() => { const s = bus.sim; openFeedback({ shot: bus.capture?.(), context: { map: s?.settings.map, role: s?.human?.kind, view: s?.view, online } }) }}>Feedback</Btn>
              <Btn color="cream" size="small" sound="back" onClick={() => { setPaused(false); if (online) leaveRoom('title'); else go('title') }}>{online ? 'Leave room' : 'Quit to menu'}</Btn>
            </div>
            {online && <div className="pause-note">The round keeps going for the others while you are paused.</div>}
          </div>
        </div>
      )}
    </>
  )
}
