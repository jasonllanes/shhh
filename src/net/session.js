// The multiplayer session as the UI sees it: who we are, which room we are in, and what to do when a round starts or the room closes.
import { create } from 'zustand'
import { RoomNet, cleanName } from './room.js'
import { getBackend } from './backend.js'
import { inviteFromUrl } from './config.js'
import { useStore, bus } from '../game/store.js'

const NAMES = ['Biscuit', 'Waffles', 'Pudding', 'Muffin', 'Cocoa', 'Pretzel', 'Noodle', 'Pickle', 'Mittens', 'Whisper', 'Doughnut']
const randomName = () => `${NAMES[Math.floor(Math.random() * NAMES.length)]}${Math.floor(Math.random() * 90 + 10)}`
const readName = () => { try { return localStorage.getItem('shhh-name') } catch { return null } }

let room = null
export const getRoom = () => room

export const useNet = create((set, get) => ({
  name: readName() || randomName(),
  joinCode: inviteFromUrl || '',
  busy: false,
  error: '',
  snap: null,                                  // a snapshot of the room we are in (null: not in a room)
  backend: getBackend().kind,
  backendLabel: getBackend().label,

  setName: (n) => { const name = String(n).replace(/[<>]/g, '').slice(0, 16); try { localStorage.setItem('shhh-name', name) } catch { /* private mode */ } set({ name }) },
  setJoinCode: (c) => set({ joinCode: String(c).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), error: '' }),
  clearError: () => set({ error: '' }),

  async create() {
    if (get().busy) return
    set({ busy: true, error: '' })
    const r = new RoomNet(cleanName(get().name))
    try {
      // the new room starts from the rules last used in Play Solo (the host can change everything in the room lobby)
      const s = useStore.getState().settings
      await r.create({ mode: s.mode, rules: s.rules, elimEvery: s.elimEvery, chances: s.chances, custom: s.custom, customId: s.customId, map: s.map, variant: s.variant, thieves: s.thieves, police: s.police, npcs: s.npcs, loot: s.loot, minutes: s.minutes, alerts: s.alerts, instant: s.instant, flash: s.flash, swap: s.swap })
    } catch (e) { set({ busy: false, error: e.message || String(e) }); return }
    attach(r)
    set({ busy: false })
    useStore.getState().go('room')
  },

  async join() {
    if (get().busy) return
    set({ busy: true, error: '' })
    const r = new RoomNet(cleanName(get().name))
    try { await r.join(get().joinCode) } catch (e) { set({ busy: false, error: e.message || String(e) }); return }
    attach(r)
    set({ busy: false })
    useStore.getState().go('room')
  },

  // leave for the title screen (or `to`), optionally with a message for the multiplayer menu
  leave(to = 'title') {
    drop()
    useStore.getState().go(to)
  },
}))

// the address bar always shows the room you are in (?room=ABC123), so the page can be reloaded or its link shared; leaving clears it
function showRoomInUrl(code) {
  try {
    const u = new URL(location.href)
    if (code) u.searchParams.set('room', code); else u.searchParams.delete('room')
    if (u.href !== location.href) history.replaceState(history.state, '', u)
  } catch { /* no history API here */ }
}

function attach(r) {
  drop()
  room = r
  bus.room = r
  if (import.meta.env.DEV || location.search.includes('debug')) window.__room = r       // handy for debugging in the console
  r.on('change', () => { if (room === r) { const snap = r.snapshot(); useNet.setState({ snap }); if (snap?.code) showRoomInUrl(snap.code) } })
  r.on('start', (msg) => useStore.getState().beginMatch(msg, r.me.id))
  r.on('peer-left', (id) => bus.sim?.netPeerLeft?.(id))
  r.on('left', (why) => {
    if (room !== r) return
    useNet.setState({ error: why })
    drop()
    useStore.getState().go('mp')
  })
  useNet.setState({ snap: r.snapshot() })
  showRoomInUrl(r.snapshot()?.code)
}

function drop() {
  if (room) { room.leave(); if (bus.room === room) bus.room = null }
  room = null
  useNet.setState({ snap: null })
  showRoomInUrl(null)
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => room?.unload())
