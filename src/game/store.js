import { create } from 'zustand'

export const DEFAULT_SETTINGS = {
  mode: 'steal',       // 'steal' | 'killer' (Serial Killer) | 'sanity'
  rules: 'classic',    // the ruleset on top of the mode: classic | infection | tagwar | race | sod | sanity (see modes.js)
  elimEvery: 60,       // Steal or Die: seconds between eliminations
  chances: 1,          // Classic: how many innocent villagers an officer may shoot before they are out
  roles: 'choose',     // online: 'choose' (pick a seat) | 'random' (drawn at the start)
  custom: null,        // Map Workshop: the changes made to the picked map (see customMap.js)
  customId: null,
  aimMode: 'tap',      // aiming: 'tap' (right-click toggles the scope) | 'hold' (hold right-click)
  camFollow: true,     // third person: camera swings behind the character as you walk
  view: 'tps',         // 'tps' (free cursor, click to shoot) | 'fps' (crosshair + pistol)
  map: 'forest',       // 'forest' | 'office' | 'dungeon'
  variant: 1,          // which version of the map: 1 (the original) or 2 (another layout)
  role: 'thief',       // 'thief' | 'police' | 'random'
  thieves: 1,
  police: 1,
  npcs: 40,
  loot: 5,
  minutes: 6,
  alerts: true,        // police get a ping when something is stolen
  instant: false,      // spotted stealing = instant game over for the thief (off by default: the police get an alert and have to catch them)
  flash: 2,            // flashbangs each thief can throw (blinds the police for a few seconds)
  swap: 1,             // times each thief can switch to another villager's look
}

export const bus = { sim: null, room: null, capture: null }       // lets the minimap read the live simulation; `room` is the multiplayer room; `capture` grabs a screenshot

export const useStore = create((set, get) => ({
  activeMap: 'forest',
  screen: 'loading',                    // loading | title | lobby | mp (create / join room) | room (multiplayer lobby) | playing | result
  loadProgress: 0,
  session: 0,
  match: null,                          // multiplayer round: { seed, seats, host, me, round } (null while playing solo)
  settings: { ...DEFAULT_SETTINGS },
  hud: null,
  toasts: [],
  result: null,
  paused: false,
  muted: false,
  showHelp: false,
  showAbout: false,
  showControls: false,                  // the Controls panel (keys, touch layout)
  swap: null,
  puzzle: null,                         // Sanity Mode: the task puzzle on screen { loot, name }
  setPuzzle: (puzzle) => set({ puzzle }),

  setLoad: (p) => set({ loadProgress: p }),
  go: (screen) => set({ screen, paused: false }),
  setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
  start: () => set((s) => ({ match: null, screen: 'playing', session: s.session + 1, result: null, hud: null, toasts: [], paused: false })),
  // the host pressed Start in a multiplayer room: every player builds the same world from the same seed
  beginMatch: (m, meId) => set((s) => ({
    match: { seed: m.seed, seats: m.seats, host: m.host === meId, me: meId, round: m.round },
    settings: { ...s.settings, ...m.settings },
    screen: 'playing', session: s.session + 1, result: null, hud: null, toasts: [], paused: false,
  })),
  setHud: (hud) => set({ hud }),
  setResult: (result) => set({ result, screen: 'result' }),
  setPaused: (paused) => set({ paused }),
  setMuted: (muted) => set({ muted }),
  setHelp: (showHelp) => set({ showHelp }),
  setAbout: (showAbout) => set({ showAbout }),
  setShowControls: (showControls) => set({ showControls }),
  thunder: 0,                           // bumps every time a thunder flash should play (Sanity Mode: ghost time starts / ends)
  bumpThunder: () => set((s) => ({ thunder: s.thunder + 1 })),
  announce: null,                       // the big banner for everybody: { id, title, sub, tone, icon }
  setAnnounce: (a) => { set({ announce: a }); setTimeout(() => set((s) => (s.announce && s.announce.id === a.id ? { announce: null } : {})), 4200) },
  setSwap: (swap) => { set({ swap }); setTimeout(() => set((s) => (s.swap && s.swap.id === swap.id ? { swap: null } : {})), 2600) },
  pushToast: (t) => {
    set((s) => ({ toasts: [...s.toasts.slice(-3), t] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 4200)
  },
}))
