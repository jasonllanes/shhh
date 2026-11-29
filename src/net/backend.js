// The two places a room can live.
//
//  · SupabaseBackend – the real thing. The room registry is a handful of RPC calls (REST, not Realtime), and each room has ONE
//    Realtime Broadcast channel that only carries the join handshake + WebRTC signalling (and a throttled fallback relay).
//    No Presence and no database-change subscriptions, so it costs almost no Realtime Messages.
//  · LocalBackend – rooms in this browser's localStorage + BroadcastChannel. Used when .env has no Supabase values or with ?mp=local,
//    so the whole multiplayer flow can be tried (and tested) in two tabs without a server.
//
// Both expose the same small interface:  createRoom · getRoom · updateRoom · closeRoom · closeBeacon · channel
import { SUPABASE_URL, SUPABASE_KEY, supabaseConfigured, forceLocal } from './config.js'

export const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

export class NetError extends Error {
  constructor(message, code) { super(message); this.code = code }
}

// turn a Supabase / network error into something a player can act on
function friendly(error) {
  const text = `${error?.code || ''} ${error?.message || error || ''}`
  if (/PGRST202|PGRST205|42883|42P01|schema cache|could not find the function/i.test(text)) {
    return new NetError('Online rooms are not set up in Supabase yet. Run supabase/schema.sql once in the Supabase SQL Editor, then try again.', 'schema')
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(text)) return new NetError("Can't reach Supabase. Check your internet connection.", 'offline')
  return new NetError(error?.message || String(error), error?.code)
}

// ------------------------------------------------------------------ Supabase --
let clientPromise = null
export function supabaseClient() {
  if (!supabaseConfigured) return Promise.resolve(null)
  clientPromise ||= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 10 } },
    }))
    .catch((err) => { console.warn('[shhh] could not load Supabase:', err?.message || err); return null })
  return clientPromise
}

class SupabaseBackend {
  kind = 'supabase'
  label = 'Rooms on Supabase'

  async rpc(fn, args) {
    const sb = await supabaseClient()
    if (!sb) throw new NetError("Can't load the online service.", 'offline')
    let res
    try { res = await sb.rpc(fn, args) } catch (e) { throw friendly(e) }
    if (res.error) throw friendly(res.error)
    return res.data
  }

  createRoom({ hostId, hostName, settings, capacity }) {
    return this.rpc('shhh_create_room', { p_host_id: hostId, p_host_name: hostName, p_settings: settings, p_capacity: capacity })
  }
  getRoom(code) { return this.rpc('shhh_get_room', { p_code: code }) }
  async updateRoom(code, secret, patch = {}) {
    return this.rpc('shhh_update_room', {
      p_code: code, p_secret: secret, p_settings: patch.settings ?? null, p_status: patch.status ?? null,
      p_members: patch.members ?? null, p_capacity: patch.capacity ?? null,
    })
  }
  closeRoom(code, secret) { return this.rpc('shhh_close_room', { p_code: code, p_secret: secret }) }
  // the page is closing: a request that survives it
  closeBeacon(code, secret) {
    try {
      fetch(`${SUPABASE_URL}/rest/v1/rpc/shhh_close_room`, {
        method: 'POST', keepalive: true,
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_code: code, p_secret: secret }),
      }).catch(() => {})
    } catch { /* nothing more can be done */ }
  }

  async channel(code, onMessage) {
    const sb = await supabaseClient()
    if (!sb) throw new NetError("Can't load the online service.", 'offline')
    const ch = sb.channel(`shhh-${code}`, { config: { broadcast: { self: false, ack: false } } })
    ch.on('broadcast', { event: 'm' }, ({ payload }) => onMessage(payload))
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new NetError("Couldn't open the room channel (timed out). Check your connection.", 'offline')), 12000)
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve() }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); reject(new NetError("Couldn't open the room channel.", 'offline')) }
      })
    })
    return {
      send: (payload) => { try { const p = ch.send({ type: 'broadcast', event: 'm', payload }); p?.catch?.(() => {}) } catch { /* best effort */ } },
      close: () => { try { sb.removeChannel(ch) } catch { /* ignore */ } },
    }
  }
}

// --------------------------------------------------------------------- local --
const LS_KEY = 'shhh-local-rooms'
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const readRooms = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') } catch { return {} } }
const writeRooms = (o) => { try { localStorage.setItem(LS_KEY, JSON.stringify(o)) } catch { /* private mode */ } }

class LocalBackend {
  kind = 'local'
  label = 'Local test mode · this browser only'

  async createRoom({ hostId, hostName, settings, capacity }) {
    const rooms = readRooms()
    for (const [c, r] of Object.entries(rooms)) if (Date.now() - r.updated > 30 * 60000) delete rooms[c]
    let code
    do { code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('') } while (rooms[code])
    const secret = Math.random().toString(36).slice(2)
    rooms[code] = { code, host_id: hostId, host_name: hostName, settings, status: 'lobby', members: 1, capacity, secret, updated: Date.now() }
    writeRooms(rooms)
    return { code, secret }
  }
  async getRoom(code) {
    const r = readRooms()[normCode(code)]
    if (!r || Date.now() - r.updated > 5 * 60000) return null
    const { secret, updated, ...pub } = r
    return pub
  }
  async updateRoom(code, secret, patch = {}) {
    const rooms = readRooms(), r = rooms[normCode(code)]
    if (!r || r.secret !== secret) return false
    for (const k of ['settings', 'status', 'members', 'capacity']) if (patch[k] != null) r[k] = patch[k]
    r.updated = Date.now(); writeRooms(rooms)
    return true
  }
  async closeRoom(code, secret) {
    const rooms = readRooms(), r = rooms[normCode(code)]
    if (!r || r.secret !== secret) return false
    delete rooms[normCode(code)]; writeRooms(rooms)
    return true
  }
  closeBeacon(code, secret) { this.closeRoom(code, secret) }

  async channel(code, onMessage) {
    const bc = new BroadcastChannel(`shhh-local-${code}`)
    bc.onmessage = (e) => onMessage(e.data)
    return { send: (payload) => { try { bc.postMessage(payload) } catch { /* ignore */ } }, close: () => bc.close() }
  }
}

let backend = null
export function getBackend() {
  backend ||= forceLocal || !supabaseConfigured ? new LocalBackend() : new SupabaseBackend()
  return backend
}
