import { useState } from 'react'
import { useStore } from '../game/store.js'
import { useNet, getRoom } from '../net/session.js'
import { inviteFromUrl } from '../net/config.js'
import { slotIds, slotKind } from '../net/room.js'
import { Btn, Icon, Ribbon, Stepper, Toggle } from './kit.jsx'
import { Setting, MAPS, VIEWS, MODES, MODE_INFO } from './screens.jsx'
import { MapChooser } from './MapPicker.jsx'
import { rulesOf } from '../game/modes.js'
import { sfx, unlockAudio, startMusic } from '../game/sfx.js'
import { requestLock, input } from '../game/input.js'
import { useWorkshop, mapCards } from '../game/workshop.js'
import { useControlMode } from '../game/controls.js'

// + / - next to a team: add an open seat, or remove the last one while nobody sits in it
function SeatCount({ n, min, max, last, snap, onSet }) {
  const lastTaken = snap.members.some((m) => m.slot === last)
  return (
    <span className="seat-count">
      <button disabled={n <= min || lastTaken} onClick={() => onSet(n - 1)} title="Remove the last seat (when empty)">−</button>
      <button disabled={n >= max} onClick={() => onSet(n + 1)} title="Add an open seat">+ Seat</button>
    </span>
  )
}

const pretty = (c) => (c && c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c || '')
const stopKeys = (e) => e.stopPropagation()

// ------------------------------------------------------------- Create / Join --
export function MultiplayerMenu() {
  const go = useStore((s) => s.go)
  const { name, setName, joinCode, setJoinCode, busy, error, create, join, backend, backendLabel } = useNet()
  const [full, setFull] = useState(false)                       // an invitation link shows only "your name + Join"; this opens the whole menu
  const canJoin = joinCode.length === 6 && !busy
  if (inviteFromUrl && !full) {
    return (
      <>
        <div className="tint" />
        <div className="lobby-wrap">
          <div className="lobby notebook mp-menu">
            <div className="title-bar"><Ribbon color="cyan"><span>You’re invited!</span></Ribbon></div>
            <div className="inner mp-inner">
              <div className="paper mp-card" style={{ gridColumn: '1 / -1' }}>
                <h3 className="col-h"><Icon name="mail" /> Join the room</h3>
                <div className="invite"><div className="code-chip" aria-label="invitation id">{pretty(joinCode || inviteFromUrl)}</div></div>
                <p>Type your name and hop in — you will land straight in the room lobby.</p>
                <input className="mp-input" autoFocus value={name} maxLength={16} placeholder="Your name" onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && name.trim() && canJoin) { unlockAudio(); startMusic(); join() } }} onKeyUp={stopKeys} />
                <Btn color="green" size="big" icon="energy" sound="confirm" disabled={!canJoin || !name.trim()} onClick={() => { unlockAudio(); startMusic(); join() }}>{busy ? 'Joining…' : 'Join Room'}</Btn>
              </div>
            </div>
            {error && <div className="paper mp-error" role="alert">{error}</div>}
            <div className="foot">
              <Btn color="cream" size="small" sound="back" onClick={() => setFull(true)}>Other options</Btn>
              <div className="host-chip"><b>{backend === 'supabase' ? 'ONLINE' : 'LOCAL'}</b> {backendLabel}</div>
              <span />
            </div>
          </div>
        </div>
      </>
    )
  }
  return (
    <>
      <div className="tint" />
      <div className="lobby-wrap">
        <div className="lobby notebook mp-menu">
          <div className="title-bar"><Ribbon color="cyan"><span>Multiplayer</span></Ribbon></div>
          <div className="inner mp-inner">
            <div className="paper mp-name">
              <h3 className="col-h"><Icon name="mail" /> Your name</h3>
              <input className="mp-input" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} onKeyDown={stopKeys} onKeyUp={stopKeys} placeholder="Pick a name" />
            </div>
            <div className="paper mp-card">
              <h3 className="col-h"><Icon name="adventure" /> Create Room</h3>
              <p>Host a room. You choose the map and rules, and get an <b>invitation id</b> to send to your friends.</p>
              <Btn color="green" size="big" icon="energy" sound="confirm" disabled={busy || !name.trim()} onClick={() => { unlockAudio(); startMusic(); create() }}>{busy ? 'Working…' : 'Create Room'}</Btn>
            </div>
            <div className="paper mp-card">
              <h3 className="col-h"><Icon name="key" /> Join Room</h3>
              <p>Got an invitation id? Type it in. You can see the host’s settings once you’re inside.</p>
              <input
                className="mp-input code" value={pretty(joinCode)} placeholder="ABC-123" spellCheck={false} autoComplete="off"
                onChange={(e) => setJoinCode(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && canJoin && name.trim()) join() }} onKeyUp={stopKeys}
              />
              <Btn color="yellow" size="big" icon="mail" sound="confirm" disabled={!canJoin || !name.trim()} onClick={() => { unlockAudio(); startMusic(); join() }}>{busy ? 'Joining…' : 'Join Room'}</Btn>
            </div>
          </div>
          {error && <div className="paper mp-error" role="alert">{error}</div>}
          <div className="foot">
            <Btn color="cream" size="small" sound="back" onClick={() => go('title')}>Back</Btn>
            <div className="host-chip"><b>{backend === 'supabase' ? 'ONLINE' : 'LOCAL'}</b> {backendLabel}</div>
            <span />
          </div>
        </div>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ the room --
const LINK = { self: '', direct: 'Direct', connecting: 'Connecting…', relay: 'Relay', closed: 'Lost' }

function CopyBtn({ text, label, color = 'cream' }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select()
      try { document.execCommand('copy') } catch { /* ignore */ }
      t.remove()
    }
    setDone(true); setTimeout(() => setDone(false), 1600)
  }
  return <Btn color={color} size="small" onClick={copy}>{done ? 'Copied!' : label}</Btn>
}

function Seat({ slot, snap, onPick, onKick, onTeam, onBot, locked }) {
  const occ = snap.members.find((m) => m.slot === slot)
  const bot = !occ && snap.settings.bots.includes(slot)
  const kind = slotKind(slot)
  const idx = Number(slot.slice(1)) + 1
  const mine = snap.members.find((m) => m.you)?.slot === slot
  return (
    <div className={`seat ${kind} ${occ ? 'taken' : bot ? 'bot-seat' : 'free'} ${mine ? 'you' : ''}`}>
      <span className="dot" />
      <div className="who">
        {occ ? (
          <>
            <b>{occ.name}</b>{occ.you && <em>you</em>}{occ.host && <em className="h">host</em>}
            {!occ.you && <span className={`link ${occ.link}`} title="How you are connected to this player">{LINK[occ.link]}</span>}
          </>
        ) : bot ? <span className="bot">Bot plays this seat</span> : <span className="bot open">Open seat</span>}
      </div>
      {!occ && !locked && <button className="take" onClick={() => onPick(slot)} title="Sit here">Sit</button>}
      {!occ && snap.isHost && onBot && <button className="take" onClick={() => onBot(slot, !bot)} title={bot ? 'Free this seat for a player' : 'Let a bot play this seat'}>{bot ? 'Free' : '+ Bot'}</button>}
      {occ && snap.isHost && !occ.you && onTeam && <button className="take" onClick={() => onTeam(occ.id, kind === 'thief' ? 'police' : 'thief')} title="Move to the other team">⇄</button>}
      {occ && snap.isHost && !occ.you && <button className="kick" onClick={() => onKick(occ.id)} title="Remove from the room">✕</button>}
    </div>
  )
}

export function RoomLobby() {
  const snap = useNet((s) => s.snap)
  const leave = useNet((s) => s.leave)
  const view = useStore((s) => s.settings.view)
  const setSettings = useStore((s) => s.setSettings)
  const aimMode = useStore((s) => s.settings.aimMode)
  const [msg, setMsg] = useState('')
  const room = getRoom()
  if (!snap || !room) return null
  const s = snap.settings, host = snap.isHost
  const lock = !host
  const set = (patch) => { if (host) room.setSettings(patch) }
  const link = `${location.origin}${location.pathname}?room=${snap.code}${snap.backend === 'local' ? '&mp=local' : ''}`
  const thieves = slotIds(s).filter((x) => x[0] === 'T'), police = slotIds(s).filter((x) => x[0] === 'P')
  const random = s.roles === 'random'
  const cards = mapCards(useWorkshop((st) => st.maps))
  const killer = s.mode === 'killer'
  const unseated = random ? [] : snap.members.filter((m) => !m.slot)
  const hostName = snap.members.find((m) => m.host)?.name || 'the host'
  const pick = (slot) => { sfx.pop(); room.pickSlot(slot) }
  const start = () => {
    const err = room.startRound()
    if (err) { setMsg(err); return }
    setMsg(''); unlockAudio(); startMusic(); input.mode = view; requestLock()
  }
  const worst = snap.members.some((m) => m.link === 'relay') ? 'relay' : snap.members.some((m) => m.link === 'connecting') ? 'connecting' : 'direct'

  return (
    <>
      <div className="tint" />
      <div className="lobby-wrap">
        <div className="lobby notebook room">
          <div className="title-bar"><Ribbon color="cyan"><span>{host ? 'Your Room' : `${hostName}’s Room`}</span></Ribbon></div>
          <div className="inner">
            <div className="paper col-left">
              <h3 className="col-h"><Icon name="mail" /> Invitation id</h3>
              <div className="invite">
                <div className="code-chip" aria-label="invitation id">{pretty(snap.code)}</div>
                <div className="invite-btns">
                  <CopyBtn text={snap.code} label="Copy id" color="yellow" />
                  <CopyBtn text={link} label="Copy link" />
                </div>
              </div>
              {snap.backend === 'local' && <div className="mp-warn">⚠ This site is not connected to online rooms (local test mode), so this link only works in <b>this browser</b>. Friends on other devices will see “no room”.</div>}
              <div className="invite-hint">Friends choose <b>Multiplayer → Join Room</b> and type this id{snap.backend === 'local' ? ' (local test mode: only tabs of this browser)' : ''}.</div>

              <h3 className="col-h"><Icon name="shop" /> Players ({snap.members.length}/{snap.capacity})</h3>
              {random ? (
                <div className="team">
                  <div className="team-h"><Icon name="mail" /> Players</div>
                  {snap.members.map((m) => <div key={m.id} className={`seat taken ${m.you ? 'you' : ''}`}><span className="dot" /><div className="who"><b>{m.name}</b>{m.you && <em>you</em>}{m.host && <em className="h">host</em>}{!m.you && <span className={`link ${m.link}`}>{LINK[m.link]}</span>}</div>{snap.isHost && !m.you && <button className="kick" onClick={() => room.kick(m.id)} title="Remove from the room">✕</button>}</div>)}
                  <div className="invite-hint">Roles are drawn at random when the host presses Start. Seats nobody gets are played by bots ({Math.max(0, snap.capacity - snap.members.length)}).</div>
                </div>
              ) : (
                <div className="seats">
                  <div className="team"><div className="team-h thief"><Icon name="key" /> {killer ? 'Players' : s.mode === 'sanity' ? 'Ghosts' : 'Thieves'}{host && <SeatCount n={s.thieves} min={killer ? 2 : 1} max={8} last={thieves[thieves.length - 1]} snap={snap} onSet={(v) => set({ thieves: v })} />}</div>{thieves.map((sl) => <Seat key={sl} slot={sl} snap={snap} onPick={pick} onKick={(id) => room.kick(id)} onBot={host ? (x, on) => room.setBot(x, on) : null} onTeam={killer ? null : (id, k) => room.assignTeam(id, k)} />)}</div>
                  {!killer && <div className="team"><div className="team-h police"><Icon name="armor" /> {s.mode === 'sanity' ? 'Citizens' : 'Police'}{host && <SeatCount n={s.police} min={1} max={4} last={police[police.length - 1]} snap={snap} onSet={(v) => set({ police: v })} />}</div>{police.map((sl) => <Seat key={sl} slot={sl} snap={snap} onPick={pick} onKick={(id) => room.kick(id)} onBot={host ? (x, on) => room.setBot(x, on) : null} onTeam={(id, k) => room.assignTeam(id, k)} />)}</div>}
                </div>
              )}
              {unseated.length > 0 && <div className="mp-warn">{unseated.map((m) => m.name).join(', ')} {unseated.length > 1 ? 'have' : 'has'} no seat. {host ? 'Add seats with + Seat.' : 'The host needs to add seats.'}</div>}
              <div className="invite-hint">{random ? 'Seats nobody draws are played by clever bots.' : <>Open seats wait for a player who joins — they are <b>not</b> filled with bots. Tap <b>+ Bot</b> on a seat to give it to a bot; seats that stay open are left out of the round.</>}</div>

              <h3 className="col-h" style={{ marginTop: 'auto' }}><Icon name="options" /> Your camera</h3>
              <div className="map-grid">
                {VIEWS.map((m) => (
                  <button key={m.id} className={`map-card ${view === m.id ? 'sel' : ''}`} onClick={() => { sfx.pop(); setSettings({ view: m.id }) }}>
                    <Icon name={m.icon} />
                    <div><div className="nm">{m.name}</div><div className="ds">{m.desc}</div></div>
                    {view === m.id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <Setting icon="sword" name="Tap to scope" desc={useControlMode() === 'touch' ? 'Off: hold the Aim button to aim' : 'Off: hold right-click to aim'}><Toggle value={aimMode !== 'hold'} onChange={(v) => setSettings({ aimMode: v ? 'tap' : 'hold' })} /></Setting>
            </div>

            <div className={`paper col-right ${lock ? 'readonly' : ''}`}>
              <h3 className="col-h" style={{ marginTop: '0.2em' }}><Icon name="settings" /> Room Settings {lock && <span className="lock-chip">🔒 set by the host</span>}</h3>
              <div className="map-grid three">
                {MODES.map((m) => (
                  <button key={m.id} className={`map-card ${rulesOf(s) === m.id ? 'sel' : ''}`} disabled={lock} onClick={() => { sfx.pop(); set({ mode: m.mode, rules: m.id }) }}>
                    <Icon name={m.icon} />
                    <div><div className="nm">{m.name}</div><div className="ds">{m.desc}</div></div>
                    {rulesOf(s) === m.id && <Icon name="tickV2" className="tick" />}
                  </button>
                ))}
              </div>
              <div className="mode-info">{MODE_INFO[rulesOf(s)]}</div>
              <h3 className="col-h" style={{ marginTop: '0.6em' }}><Icon name="shop" /> Map</h3>
              <MapChooser s={s} set={set} lock={lock} />
              <h3 className="col-h" style={{ marginTop: '0.9em' }}><Icon name="options" /> Rules</h3>
              <Setting icon="key" name={killer ? 'Players' : s.mode === 'sanity' ? 'Ghosts' : 'Thieves'} desc={killer ? 'Seats in the race' : 'Open seats for players'}><Stepper locked={lock} value={s.thieves} min={killer ? 2 : 1} max={8} onChange={(v) => set({ thieves: v })} /></Setting>
              {!killer && <Setting icon="armor" name={s.mode === 'sanity' ? 'Citizens' : 'Police'} desc="Open seats for players"><Stepper locked={lock} value={s.police} min={1} max={4} onChange={(v) => set({ police: v })} /></Setting>}
              <Setting icon="mail" name="Random roles" desc={random ? 'Drawn when the host starts' : 'Everyone picks a seat'}><Toggle disabled={lock} value={random} onChange={(v) => set({ roles: v ? 'random' : 'choose' })} /></Setting>
              <Setting icon="shop" name="Villagers" desc="Busy folks doing chores"><Stepper locked={lock} value={s.npcs} min={10} max={80} step={5} onChange={(v) => set({ npcs: v })} /></Setting>
              {rulesOf(s) === 'classic' && s.mode === 'steal' && <Setting icon="armor" name="Police chances" desc="Wrong shots on villagers before an officer is out"><Stepper locked={lock} value={s.chances ?? 1} min={1} max={5} onChange={(v) => set({ chances: v })} /></Setting>}
              {rulesOf(s) === 'sod' && <Setting icon="timer" name="Elimination every" desc="The lowest score is out"><Stepper locked={lock} value={s.elimEvery ?? 60} min={20} max={180} step={10} onChange={(v) => set({ elimEvery: v })} suffix="s" /></Setting>}
              {rulesOf(s) !== 'tagwar' && <Setting icon="chestRuby" name={s.mode === 'sanity' ? 'Tasks' : 'Treasures'} desc={s.mode === 'sanity' ? 'Jobs the citizen must finish' : 'Items the thieves must take'}><Stepper locked={lock} value={s.loot} min={3} max={10} onChange={(v) => set({ loot: v })} /></Setting>}
              <Setting icon="timer" name="Round time" desc="Police win at time-out"><Stepper locked={lock} value={s.minutes} min={3} max={12} onChange={(v) => set({ minutes: v })} suffix="m" /></Setting>
              <Setting icon="warningCircle" name="Theft alerts" desc="Police get a ping on thefts"><Toggle disabled={lock} value={s.alerts} onChange={(v) => set({ alerts: v })} /></Setting>
              <Setting icon="sword" name="Caught red-handed" desc="Seen stealing = game over"><Toggle disabled={lock} value={s.instant} onChange={(v) => set({ instant: v })} /></Setting>
              {!killer && <Setting icon="energy" name="Flashbangs" desc={s.mode === 'sanity' ? 'Per citizen: blinds the ghosts for a few seconds' : 'Per thief: blinds the police for a few seconds'}><Stepper locked={lock} value={s.flash} min={0} max={5} onChange={(v) => set({ flash: v })} /></Setting>}
              <Setting icon="mail" name="Look swaps" desc={s.mode === 'sanity' ? "Per citizen: switch to another villager's look" : "Per thief: switch to another villager's look"}><Stepper locked={lock} value={s.swap} min={0} max={5} onChange={(v) => set({ swap: v })} /></Setting>
            </div>
          </div>
          {msg && <div className="paper mp-error" role="alert">{msg}</div>}
          <div className="foot">
            <Btn color="cream" size="small" sound="back" onClick={() => leave('title')}>Leave room</Btn>
            <div className="host-chip">
              <b className={`net-${worst}`}>{worst === 'direct' ? 'DIRECT' : worst === 'relay' ? 'RELAY' : 'LINKING'}</b>
              {host ? 'You are the host' : 'Waiting for the host to start…'}
              <span className="msgs" title="Realtime messages this session used (join + signalling only; the game itself is peer-to-peer)">{snap.msgs} msgs</span>
            </div>
            {host ? <Btn color="green" size="big" icon="energy" sound="confirm" onClick={start}>Start!</Btn> : <span style={{ minWidth: '7em' }} />}
          </div>
        </div>
      </div>
    </>
  )
}
