// Sound.
//  · UI + game-event sounds are the little MP3s in public/audio/ui (compressed from Assets/Sound/UI by tools/convert_audio.py).
//  · Music is two songs in public/audio/music: "blossom" (menus, the village/forest) and "regrowth" (the office, the dungeon).
//    Tracks crossfade when the place changes, and each one fades back into itself before it ends, so it loops without a gap.
//  · Gunshots, doors and anything whose file is missing fall back to small synthesized tones, so nothing is ever silent by accident.
// Browsers only allow sound after the first click/key press, so everything is created lazily from unlockAudio().
import { weapon } from './weapon.js'
const BASE = import.meta.env.BASE_URL
let ctx = null, master = null, musicBus = null, musicLP = null, darkOn = false
export const audio = { muted: false }

const SFX_VOL = 0.5
const MUSIC_VOL = 0.3

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain(); master.gain.value = audio.muted ? 0 : SFX_VOL; master.connect(ctx.destination)
    musicBus = ctx.createGain(); musicBus.gain.value = audio.muted ? 0 : 1
    musicLP = ctx.createBiquadFilter(); musicLP.type = 'lowpass'; musicLP.frequency.value = 22000     // closes in ghost time (see setDark)
    musicBus.connect(musicLP); musicLP.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}
export function unlockAudio() { if (ensure()) loadSounds() }
export function setMuted(m) {
  audio.muted = m
  if (master) master.gain.value = m ? 0 : SFX_VOL
  if (musicBus) musicBus.gain.value = m ? 0 : 1
}

// ------------------------------------------------------------- sound files ---
// keep in step with UI in tools/convert_audio.py
const FILES = ['select_1', 'select_2', 'select_3', 'select_4', 'pop_1', 'pop_2', 'pop_3', 'pop_4', 'click_double_on', 'click_double_on_2', 'cancel',
  'toggle_on', 'toggle_off', 'synth_process_complete', 'synth_warning', 'synth_shut_down', 'synth_confirmation', 'synth_error', 'sci_fi_disallow', 'sci_fi_confirm']
const bufs = {}
let loading = false
function loadSounds() {
  if (loading || !ctx) return
  loading = true
  const c = ctx
  for (const n of FILES) {
    fetch(`${BASE}audio/ui/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((b) => c.decodeAudioData(b)).then((buf) => { bufs[n] = buf }).catch(() => {})
  }
}
// plays one of `names` (random pick); false when it is not loaded (yet), so the caller can use its synthesized fallback
function play(names, { v = 0.6, rate = 1, jitter = 0.04 } = {}) {
  const c = ensure(); if (!c) return true
  const list = Array.isArray(names) ? names : [names]
  const buf = bufs[list[Math.floor(Math.random() * list.length)]]
  if (!buf) return false
  if (audio.muted) return true
  const s = c.createBufferSource(), g = c.createGain()
  s.buffer = buf; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter)
  g.gain.value = v
  s.connect(g); g.connect(master); s.start()
  return true
}

// -------------------------------------------------- synthesized fall-backs ---
function tone({ f = 440, f2, t = 0.15, type = 'sine', v = 0.3, delay = 0, attack = 0.005 }) {
  const c = ensure(); if (!c || audio.muted) return
  const o = c.createOscillator(), g = c.createGain()
  const t0 = c.currentTime + delay
  o.type = type; o.frequency.setValueAtTime(f, t0)
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + t)
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t)
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + t + 0.05)
}
function noise({ t = 0.2, v = 0.4, lp = 3000, delay = 0 }) {
  const c = ensure(); if (!c || audio.muted) return
  const len = Math.floor(c.sampleRate * t), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2)
  const s = c.createBufferSource(); s.buffer = buf
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp
  const g = c.createGain(); g.gain.value = v
  s.connect(f); f.connect(g); g.connect(master); s.start(c.currentTime + delay)
}

const fx = (names, opts, fallback) => () => { if (!play(names, opts)) fallback?.() }

export const sfx = {
  click: fx(['select_1', 'select_2', 'select_3', 'select_4'], { v: 0.55 }, () => tone({ f: 620, f2: 880, t: 0.09, type: 'triangle', v: 0.25 })),
  hover: fx('pop_3', { v: 0.1, jitter: 0.12 }, () => tone({ f: 900, t: 0.04, type: 'sine', v: 0.08 })),
  pop: fx(['pop_1', 'pop_2', 'pop_3', 'pop_4'], { v: 0.5 }, () => tone({ f: 300, f2: 700, t: 0.12, type: 'sine', v: 0.3 })),
  confirm: fx('click_double_on_2', { v: 0.6 }, () => tone({ f: 620, f2: 1100, t: 0.14, type: 'triangle', v: 0.28 })),
  back: fx('cancel', { v: 0.6 }, () => tone({ f: 700, f2: 420, t: 0.1, type: 'triangle', v: 0.22 })),
  toggle: (on) => { if (!play(on ? 'toggle_on' : 'toggle_off', { v: 0.55 })) tone({ f: on ? 700 : 480, f2: on ? 900 : 360, t: 0.08, type: 'triangle', v: 0.22 }) },
  tick: () => { tone({ f: 1100, t: 0.04, type: 'square', v: 0.05 }) },
  steal: fx('synth_process_complete', { v: 0.5, jitter: 0 }, () => { [660, 880, 1175, 1568].forEach((f, i) => tone({ f, t: 0.18, type: 'triangle', v: 0.25, delay: i * 0.07 })) }),
  thunder: () => { noise({ t: 0.22, v: 0.9, lp: 7000 }); noise({ t: 1.9, v: 0.9, lp: 420, delay: 0.12 }); tone({ f: 70, f2: 28, t: 1.4, type: 'sawtooth', v: 0.25, delay: 0.1 }); noise({ t: 0.18, v: 0.6, lp: 5000, delay: 0.45 }) },
  flash: () => { tone({ f: 2400, t: 0.5, type: 'sine', v: 0.1 }); tone({ f: 180, t: 0.25, type: 'square', v: 0.16 }); tone({ f: 3100, t: 1.2, type: 'sine', v: 0.04, delay: 0.1 }) },
  alert: fx('synth_warning', { v: 0.42, jitter: 0 }, () => { tone({ f: 520, t: 0.18, type: 'sawtooth', v: 0.14 }); tone({ f: 390, t: 0.28, type: 'sawtooth', v: 0.14, delay: 0.16 }) }),
  shot: () => {
    if (weapon.kind === 'bow') { noise({ t: 0.12, v: 0.22, lp: 6000 }); tone({ f: 620, f2: 140, t: 0.16, type: 'triangle', v: 0.3 }); tone({ f: 240, f2: 90, t: 0.1, type: 'sine', v: 0.25, delay: 0.02 }); return }       // a bowstring
    noise({ t: 0.35, v: 0.8, lp: 2400 }); tone({ f: 160, f2: 40, t: 0.25, type: 'square', v: 0.35 })
  },
  busted: fx('synth_shut_down', { v: 0.5, jitter: 0 }, () => { [523, 440, 349, 262].forEach((f, i) => tone({ f, t: 0.28, type: 'triangle', v: 0.3, delay: i * 0.14 })) }),
  win: fx('synth_confirmation', { v: 0.55, jitter: 0 }, () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ f, t: 0.35, type: 'triangle', v: 0.28, delay: i * 0.11 })) }),
  lose: fx('synth_error', { v: 0.5, jitter: 0 }, () => { [392, 349, 311, 233].forEach((f, i) => tone({ f, t: 0.45, type: 'sine', v: 0.3, delay: i * 0.2 })) }),
  gasp: fx('sci_fi_disallow', { v: 0.32, jitter: 0 }, () => tone({ f: 500, f2: 900, t: 0.2, type: 'sine', v: 0.12 })),
  beep: fx('click_double_on', { v: 0.5, jitter: 0 }, () => tone({ f: 880, t: 0.1, type: 'square', v: 0.12 })),
  go: fx('sci_fi_confirm', { v: 0.55, jitter: 0 }, () => tone({ f: 784, t: 0.4, type: 'triangle', v: 0.3 })),
  door: () => { tone({ f: 180, f2: 120, t: 0.28, type: 'sawtooth', v: 0.1 }); noise({ t: 0.18, v: 0.12, lp: 900 }) },
}

// ------------------------------------------------------------------ music ---
const TRACKS = { blossom: 'audio/music/blossom.mp3', regrowth: 'audio/music/regrowth.mp3', devil: 'audio/music/devil.mp3' }
const XFADE = 3.5                                   // seconds: between tracks, and where a song folds back into itself
let want = 'blossom', cur = null, musicOn = false, musicTimer = 0, fallbackTimer = 0

function open(id) {
  const c = ensure(); if (!c) return null
  const el = new Audio(`${BASE}${TRACKS[id]}`)
  el.preload = 'auto'
  el.preservesPitch = false; el.playbackRate = darkOn ? 0.82 : 1
  let src
  try { src = c.createMediaElementSource(el) } catch { return null }
  const g = c.createGain(); g.gain.value = 0
  src.connect(g); g.connect(musicBus)
  const t = { id, el, src, g, ending: false }
  el.addEventListener('error', () => { if (cur === t) fallbackMusic() })       // no file: the old synthesized music box instead
  return t
}
function fade(t, to, secs) {
  const now = ctx.currentTime
  t.g.gain.cancelScheduledValues(now); t.g.gain.setValueAtTime(t.g.gain.value, now); t.g.gain.linearRampToValueAtTime(to, now + secs)
}
function begin(id, secs) {
  const t = open(id); if (!t) return null
  t.el.play().catch(() => {})
  fade(t, MUSIC_VOL, secs)
  return t
}
function retire(t, secs) {
  if (!t) return
  fade(t, 0, secs)
  setTimeout(() => { try { t.el.pause(); t.src.disconnect(); t.g.disconnect() } catch { /* already gone */ } }, secs * 1000 + 250)
}

// which song should be playing now ('blossom' | 'regrowth' | 'devil'); changes crossfade
export function setMusicTrack(id) { want = TRACKS[id] ? id : 'blossom'; syncTrack() }
function syncTrack() {
  const id = want
  if (!musicOn || !ctx || !cur || cur.id === id) return
  const old = cur
  cur = begin(id, 1.8)
  retire(old, 1.8)
}
// Sanity Mode's ghost time: the music slows, drops and gets muffled; back to normal afterwards
export function setDark(on) {
  darkOn = on
  if (musicLP) { const t = ctx.currentTime; musicLP.frequency.cancelScheduledValues(t); musicLP.frequency.setValueAtTime(musicLP.frequency.value, t); musicLP.frequency.linearRampToValueAtTime(on ? 650 : 22000, t + 2) }
  if (cur) cur.el.playbackRate = on ? 0.82 : 1
  syncTrack()
}
export function startMusic() {
  if (musicOn) return
  if (!ensure()) return
  musicOn = true
  cur = begin(want, 2.5)
  clearInterval(musicTimer)
  musicTimer = setInterval(() => {
    const t = cur
    if (!t || t.ending || !isFinite(t.el.duration) || !t.el.duration) return
    if (t.el.currentTime > t.el.duration - XFADE) { t.ending = true; cur = begin(t.id, XFADE); retire(t, XFADE) }
  }, 400)
}
// what the music is doing right now (handy in the console / for tests)
export const musicInfo = () => ({ ctx: ctx?.state || 'none', want, track: cur?.id || null, time: cur ? +cur.el.currentTime.toFixed(2) : 0, paused: cur ? cur.el.paused : null, gain: cur ? +cur.g.gain.value.toFixed(3) : 0, sounds: Object.keys(bufs).length })
export function stopMusic() {
  musicOn = false; clearInterval(musicTimer); clearInterval(fallbackTimer)
  if (cur) retire(cur, 0.5)
  cur = null
}

// the original gentle pentatonic music box, only used if the song files cannot be loaded
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16]
function fallbackMusic() {
  if (fallbackTimer) return
  let step = 0
  const base = 261.63, prog = [0, -3, -5, -2]
  fallbackTimer = setInterval(() => {
    if (!musicOn || audio.muted) return
    const root = base * Math.pow(2, prog[Math.floor(step / 8) % 4] / 12)
    if (step % 2 === 0 || Math.random() < 0.3) tone({ f: root * Math.pow(2, SCALE[Math.floor(Math.random() * SCALE.length)] / 12), t: 0.9, type: 'sine', v: 0.05 })
    if (step % 8 === 0) { tone({ f: root / 2, t: 2.2, type: 'triangle', v: 0.06 }); tone({ f: (root / 2) * 1.5, t: 2.2, type: 'sine', v: 0.03 }) }
    step++
  }, 380)
}

if (typeof window !== 'undefined' && (import.meta.env.DEV || location.search.includes('debug'))) window.__sfx = { musicInfo, setMusicTrack, setMuted, unlockAudio, startMusic, sfx }
