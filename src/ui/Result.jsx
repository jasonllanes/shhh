import { useState } from 'react'
import { useStore } from '../game/store.js'
import { Btn, Icon, Ribbon, Confetti, Round } from './kit.jsx'
import { requestLock, input } from '../game/input.js'
import { useStore as useS } from '../game/store.js'
import { useNet } from '../net/session.js'

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

export function Result() {
  const r = useStore((s) => s.result)
  const go = useStore((s) => s.go)
  const start = useStore((s) => s.start)
  const online = useStore((s) => !!s.match)
  const leave = useNet((s) => s.leave)
  const [open, setOpen] = useState(true)
  if (!r) return null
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
