import { useEffect } from 'react'
import { useStore } from './game/store.js'
import { loadAssets } from './game/actors.js'
import { loadDungeonAssets } from './game/dungeon.js'
import { loadProps } from './game/props.js'
import { loadHides } from './game/hides.js'
import { makeLootIcons, lootIcons } from './game/loot.js'
import GameCanvas from './game/GameCanvas.jsx'
import { Loading, Title, Lobby, Help, About } from './ui/screens.jsx'
import { Hud } from './ui/Hud.jsx'
import { Result } from './ui/Result.jsx'
import { MultiplayerMenu, RoomLobby } from './ui/multiplayer.jsx'
import { FeedbackHost } from './ui/Feedback.jsx'
import { Puzzle } from './ui/Puzzle.jsx'
import { ControlsPanel } from './ui/Controls.jsx'
import { getControls, enterTouchScreen, leaveTouchScreen, fsDeclined, declineFullscreen, useControlMode, useFullscreen } from './game/controls.js'
import { Workshop, WorkshopEditor } from './ui/Workshop.jsx'
import { inviteFromUrl } from './net/config.js'
import { workshopUnlocked } from './game/workshopAuth.js'
import { Bubbles, Round } from './ui/kit.jsx'
import { setMuted, unlockAudio, startMusic, setMusicTrack } from './game/sfx.js'

// which song plays where: the village (and every menu) has "blossom", the office and the dungeon have "regrowth"
const MAP_MUSIC = { forest: 'blossom', office: 'regrowth', dungeon: 'regrowth' }

export default function App() {
  const screen = useStore((s) => s.screen)
  const progress = useStore((s) => s.loadProgress)
  const showHelp = useStore((s) => s.showHelp)
  const showAbout = useStore((s) => s.showAbout)
  const showControls = useStore((s) => s.showControls)
  const muted = useStore((s) => s.muted)
  const activeMap = useStore((s) => s.activeMap)
  const mode = useStore((s) => s.settings.mode)
  const touch = useControlMode() === 'touch'
  const fs = useFullscreen()

  useEffect(() => { if (screen === 'workshop' && !workshopUnlocked()) useStore.getState().go('title') }, [screen])       // (the Map Workshop is behind a password)

  // browsers only allow sound after a first click or key press: that one starts the music
  useEffect(() => {
    const go = () => { unlockAudio(); startMusic() }
    window.addEventListener('pointerdown', go, { once: true })
    window.addEventListener('keydown', go, { once: true })
    // touch + sideways: the next tap goes fullscreen by itself (browsers only allow it from a tap), unless the player just left it
    const auto = () => { if (getControls() === 'touch' && !fsDeclined() && window.innerWidth > window.innerHeight) enterTouchScreen() }
    window.addEventListener('pointerup', auto)
    return () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); window.removeEventListener('pointerup', auto) }
  }, [])
  useEffect(() => { setMusicTrack(screen === 'playing' || screen === 'result' ? (mode === 'sanity' ? 'devil' : MAP_MUSIC[activeMap] || 'blossom') : 'blossom') }, [screen, activeMap, mode])

  useEffect(() => {
    let alive = true
    const st = useStore.getState()
    let a = 0, b = 0, c = 0
    const upd = () => alive && st.setLoad(a * 0.5 + b * 0.2 + c * 0.3)
    Promise.all([loadAssets((p) => { a = p; upd() }), loadDungeonAssets((p) => { b = p; upd() }), loadProps((p) => { c = p; upd() }), loadHides()]).then(() => {
      if (!alive) return
      makeLootIcons()
      if (import.meta.env.DEV || location.search.includes('debug')) window.__lootIcons = lootIcons
      const q = new URLSearchParams(location.search)
      st.go(inviteFromUrl ? 'mp' : 'title')          // an invitation link (?room=ABC123) goes straight to Join Room
      const auto = q.get('autostart')            // dev shortcut:  ?autostart=thief|police
      if (auto) {
        if (q.get('map')) st.setSettings({ map: q.get('map') })
        if (q.get('variant')) st.setSettings({ variant: +q.get('variant') === 2 ? 2 : 1 })
        if (q.get('view')) st.setSettings({ view: q.get('view') })
        if (q.get('mode')) st.setSettings({ mode: q.get('mode') })
        if (q.get('rules')) st.setSettings({ rules: q.get('rules') })
        if (q.get('elim')) st.setSettings({ elimEvery: +q.get('elim') })
        if (q.get('chances')) st.setSettings({ chances: +q.get('chances') })
        if (q.get('loot')) st.setSettings({ loot: +q.get('loot') })
        st.setSettings({ role: auto, npcs: +(q.get('npcs') || 40), police: +(q.get('police') || 1), thieves: +(q.get('thieves') || 1) })
        st.start()
      }
    })
    return () => { alive = false }
  }, [])

  const menu = screen === 'title' || screen === 'lobby' || screen === 'mp' || screen === 'room' || screen === 'workshop'
  const st = useStore.getState()
  return (
    <>
      <div className="stage">{screen !== 'loading' && <GameCanvas />}</div>
      {screen === 'loading' && <Loading progress={progress} />}
      {menu && <Bubbles />}
      {screen === 'title' && <Title />}
      {screen === 'lobby' && <Lobby />}
      {screen === 'mp' && <MultiplayerMenu />}
      {screen === 'room' && <RoomLobby />}
      {screen === 'workshop' && (workshopUnlocked() ? <Workshop /> : null)}
      {screen === 'workshopMap' && <WorkshopEditor />}
      {(screen === 'playing' || screen === 'result') && <Hud />}
      {screen === 'result' && <Result />}
      {screen === 'playing' && <Puzzle />}
      <FeedbackHost />
      {showHelp && <Help />}
      {showAbout && <About />}
      {showControls && <ControlsPanel />}
      {touch && fs && <button type="button" className="fs-exit" aria-label="Exit fullscreen" onClick={() => { declineFullscreen(); leaveTouchScreen() }}>✕</button>}
      <div className="rotate-note"><div className="paper tan">📱 Turn your phone sideways to play</div></div>
      {screen !== 'loading' && (
        <div className={`corner ${screen === 'playing' || screen === 'result' ? 'ingame' : ''}`}>
          <Round color={muted ? 'pink' : 'cream'} sym={muted ? '🔇' : '🔊'} title={muted ? 'Unmute' : 'Mute'} onClick={() => { unlockAudio(); startMusic(); setMuted(!muted); st.setMuted(!muted) }} />
        </div>
      )}
    </>
  )
}
