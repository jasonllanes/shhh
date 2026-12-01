import { useState, useEffect } from 'react'
import { bodyThumb } from '../game/thumbs.js'
import { useStore } from '../game/store.js'
import { Btn, Icon, Ribbon, Confetti, Round } from './kit.jsx'
import { requestLock, input } from '../game/input.js'
import { useStore as useS } from '../game/store.js'
import { useNet } from '../net/session.js'

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

// the "who was who" reveal: every player with the character they used and their name above it
function Portrait({ slug }) {
  const [src, setSrc] = useState(null)
  useEffect(() => { let on = true; if (slug) bodyThumb(slug).then((u) => on && setSrc(u)); return () => { on = false } }, [slug])
  return src ? <img src={src} alt="" draggable={false} /> : <div className="cast-ph">…</div>
}
function groupsOf(r) {
  const ro = r.roster || []
  if (r.mode === 'killer') return [{ title: 'The players', icon: 'adventure', list: ro }]
  const sanity = r.mode === 'sanity'
  return [
    { title: sanity ? 'The ghosts' : 'The thieves', icon: 'key', list: ro.filter((p) => p.kind === 'thief') },
    { title: sanity ? 'The citizen' : 'The police', icon: 'armor', list: ro.filter((p) => p.kind === 'police') },
  ].filter((g) => g.list.length)
}
export function CastModal({ r, onClose }) {
  const groups = groupsOf(r)
  const status = (p) => (p.winner ? 'winner' : p.caught ? 'caught' : p.out ? 'out' : 'free')
  const label = { winner: '★ winner', caught: 'caught', out: 'out' }
  const tag = (p) => label[status(p)] || (r.mode === 'killer' ? 'alive' : p.kind === 'thief' ? 'got away' : 'still on duty')
  return (
    <div className="modal-wrap cast-wrap" onClick={onClose}>
      <div className="help notebook cast-modal" onClick={(e) => e.stopPropagation()}>
        <div className="title-bar"><Ribbon color="yellow"><span>Who was who</span></Ribbon></div>
        <div className="cast-groups">
          {groups.map((g) => (
            <div key={g.title} className="paper cast-group">
              <h3><Icon name={g.icon} /> {g.title}</h3>
              <div className="cast-row">
                {g.list.map((p, i) => (
                  <div key={i} className={`cast-card ${status(p)} ${p.you ? 'you' : ''} ${p.kind}`}>
                    <div className="cast-name">{p.name}</div>
                    <Portrait slug={p.slug} />
                    <div className="cast-tag">{tag(p)}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: '0.4em' }}><Btn color="green" onClick={onClose}>{onClose.label || 'Continue'}</Btn></div>
      </div>
    </div>
  )
}

export function Result() {
  const r = useStore((s) => s.result)
  const go = useStore((s) => s.go)
  const start = useStore((s) => s.start)
  const online = useStore((s) => !!s.match)
  const leave = useNet((s) => s.leave)
  const [open, setOpen] = useState(true)
  const [cast, setCast] = useState(true)             // (the cast reveal comes first, then the result card)
  if (!r) return null
  if (cast && r.roster?.length) return <CastModal r={r} onClose={() => setCast(false)} />
  const won = r.youWon
  const hero = won ? (r.role === 'thief' ? 'chestRuby' : 'armor') : 'warningCircle'
  const winnerText = r.mode === 'killer' ? (r.winnerName ? `${r.winnerName === 'You' ? 'You' : r.winnerName} won!` : 'Nobody won') : r.winner === 'thieves' ? (r.mode === 'sanity' ? 'The ghosts win!' : 'The thieves win!') : (r.mode === 'sanity' ? 'The citizen wins!' : 'The police win!')
  if (!open) {
    return (
      <div className="result-reopen">
        <Btn color="yellow" icon="mail" onClick={() => setOpen(true)}>Show results</Btn>
        {online
          ? <Btn color="green" icon="energy" sound="confirm" onClick={() => go('room')}>Back to room</Btn>
          : <Btn color="green" icon="energy" sound="confirm" onClick={() => { input.mode = useS.getState().settings.view; start(); requestLock() }}>Play again</Btn>}
        <div className="reopen-hint pop-text">Drag with the right mouse button to look around</div>
      </div>
    )
  }
  return (
    <div className="result-wrap">
      {won && <Confetti />}
      <div className="result notebook">
        <div className="title-bar"><Ribbon color={won ? 'green' : 'red'}>{r.title}</Ribbon></div>
        <div className="result-close"><Round color="pink" icon="close" title="Close — look at where everyone is" onClick={() => setOpen(false)} /></div>
        <div className="face">
          <Icon name={hero} className="hero" />
          <div className="pop-text" style={{ fontSize: '1.5em' }}>{winnerText}</div>
          <div className="reason">{r.reason}</div>
          {r.thieves?.length > 0 && (
            <div className="thief-list"><span>{r.thieves.length === 1 ? 'The thief was' : 'The thieves were'}</span>{r.thieves.map((t, i) => <b key={i} className={t.caught ? 'caught' : ''}>{t.name}{t.caught ? ' · caught' : ' · got away'}</b>)}</div>
          )}
          <div className="stats">
            <div className="paper stat"><b>{r.stolen}/{r.target}</b><span>treasures taken</span></div>
            <div className="paper stat"><b>{fmt(r.timeUsed)}</b><span>round time</span></div>
            <div className="paper stat"><b>{r.thievesFree}·{r.policeLeft}</b><span>thieves · police left</span></div>
          </div>
          {r.roster?.length > 0 && <Btn color="cyan" size="small" icon="mail" onClick={() => setCast(true)}>Who was who</Btn>}
          <div className="btns">
            {online ? (
              <>
                <Btn color="green" icon="energy" sound="confirm" onClick={() => go('room')}>Back to room</Btn>
                <Btn color="cream" sound="back" onClick={() => leave('title')}>Leave room</Btn>
              </>
            ) : (
              <>
                <Btn color="green" icon="energy" sound="confirm" onClick={() => { input.mode = useS.getState().settings.view; start(); requestLock() }}>Play again</Btn>
                <Btn color="yellow" onClick={() => go('lobby')} icon="settings">Settings</Btn>
                <Btn color="cream" sound="back" onClick={() => go('title')}>Menu</Btn>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
